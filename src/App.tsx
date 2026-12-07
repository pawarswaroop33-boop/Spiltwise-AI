/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Header, WorkspaceTab } from './components/Header.tsx';
import { ExpenseInputPanel } from './components/ExpenseInputPanel.tsx';
import { TransferDistributionCard } from './components/TransferDistributionCard.tsx';
import { ExpenseManagerTable } from './components/ExpenseManagerTable.tsx';
import { PersonAuditLedger } from './components/PersonAuditLedger.tsx';
import { NewTripModal, NewEventTripData } from './components/NewTripModal.tsx';
import { SAMPLE_SCENARIOS, SampleScenario } from './data/sampleScenarios.ts';
import { runAutonomousPipeline } from './services/expenseAgent.ts';
import { simplifySettlementGraph } from './utils/settlementGraph.ts';
import {
  ExpenseItem,
  ParsedExpenseGroup,
  PiiRedactionResult,
  SettlementResult,
} from './types/expense.ts';

/**
 * Triggers a memory-safe file download using Blob URLs and immediately revokes the object URL.
 *
 * @param content File payload string
 * @param mimeType MIME content type
 * @param filename Suggested download filename
 */
function downloadBlobFile(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

/**
 * Main interactive SplitFair AI workspace coordinating expense ingestion,
 * real-time O(N log N) settlement distribution, swipe/history navigation, and exports.
 *
 * @returns Rendered application shell
 */
function SplitFairWorkspace(): React.ReactElement {
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>('goa-trip');
  const [rawInput, setRawInput] = useState<string>(SAMPLE_SCENARIOS[0].rawText);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>('distribution');
  const [historyStack, setHistoryStack] = useState<WorkspaceTab[]>(['distribution']);
  const [isNewTripModalOpen, setIsNewTripModalOpen] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [piiResult, setPiiResult] = useState<PiiRedactionResult | null>(null);
  const [parsedGroup, setParsedGroup] = useState<ParsedExpenseGroup | null>(null);
  const [settlementResult, setSettlementResult] = useState<SettlementResult | null>(null);
  const [participantUPIs, setParticipantUPIs] = useState<Record<string, string>>({});

  const hasMountedRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up export notification timeout on unmount
  useEffect(() => {
    return () => {
      if (exportTimerRef.current) {
        clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  /**
   * Navigates to a workspace tab while pushing state onto both local and browser history.
   */
  const navigateToTab = useCallback((tab: WorkspaceTab): void => {
    setActiveTabState((current) => {
      if (current !== tab) {
        setHistoryStack((prev) => [...prev, tab]);
        try {
          window.history.pushState({ tab, modal: false }, '', `#${tab}`);
        } catch (_e) {
          // Ignore when running inside a restricted history sandbox
        }
      }
      return tab;
    });
  }, []);

  /**
   * Navigates back to the previous tab or closes an open modal.
   */
  const handleGoBack = useCallback((): void => {
    if (isNewTripModalOpen) {
      setIsNewTripModalOpen(false);
      return;
    }

    if (historyStack.length > 1) {
      setHistoryStack((prev) => {
        const next = [...prev];
        next.pop();
        const target = next[next.length - 1];
        setActiveTabState(target);
        try {
          window.history.replaceState({ tab: target, modal: false }, '', `#${target}`);
        } catch (_e) {
          // Ignore when sandboxed
        }
        return next;
      });
    }
  }, [isNewTripModalOpen, historyStack.length]);

  // Listen for browser back/forward navigation events
  useEffect(() => {
    const handlePopState = (e: PopStateEvent): void => {
      if (isNewTripModalOpen) {
        setIsNewTripModalOpen(false);
        return;
      }
      const state = e.state as { tab?: WorkspaceTab } | null;
      if (state && state.tab) {
        setActiveTabState(state.tab);
      } else {
        handleGoBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleGoBack, isNewTripModalOpen]);

  /**
   * Executes the 4-stage autonomous expense parsing and settlement pipeline.
   */
  const executePipeline = useCallback(async (inputText: string): Promise<void> => {
    if (!inputText.trim()) return;

    setIsProcessing(true);
    try {
      const result = await runAutonomousPipeline(inputText);
      setPiiResult(result.piiResult);
      setParsedGroup(result.parsedGroup);
      setSettlementResult(result.settlementResult);
      setParticipantUPIs(result.participantUPIs);
    } finally {
      setIsProcessing(false);
    }
  }, []);

  // Auto-run initial benchmark scenario once on mount
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      void executePipeline(SAMPLE_SCENARIOS[0].rawText);
    }
  }, [executePipeline]);

  const handleSelectScenario = useCallback(
    (scenario: SampleScenario): void => {
      setActiveScenarioId(scenario.id);
      setRawInput(scenario.rawText);
      void executePipeline(scenario.rawText);
      navigateToTab('distribution');
    },
    [executePipeline, navigateToTab]
  );

  const handleRunPipeline = useCallback((): void => {
    void executePipeline(rawInput);
    navigateToTab('distribution');
  }, [executePipeline, rawInput, navigateToTab]);

  const handleCreateNewTrip = useCallback(
    (data: NewEventTripData): void => {
      setActiveScenarioId(null);
      const newGroup: ParsedExpenseGroup = {
        title: data.title,
        currency: 'INR',
        participants: data.members,
        expenses: [],
        anomalies: [],
        engineMode: 'local_fallback',
        parsedAt: new Date().toISOString(),
        parsingLatencyMs: 1,
      };

      setParsedGroup(newGroup);
      setPiiResult(null);
      setParticipantUPIs({});

      const initialSettlement = simplifySettlementGraph([], data.members, {});
      setSettlementResult(initialSettlement);

      if (data.initialNotes && data.initialNotes.trim()) {
        setRawInput(data.initialNotes);
        void executePipeline(data.initialNotes);
        navigateToTab('distribution');
      } else {
        setRawInput('');
        navigateToTab('manage');
      }
    },
    [executePipeline, navigateToTab]
  );

  const handleUpdateExpenses = useCallback(
    (updatedExpenses: ExpenseItem[]): void => {
      if (!parsedGroup) return;

      const newGroup: ParsedExpenseGroup = {
        ...parsedGroup,
        expenses: updatedExpenses,
      };
      setParsedGroup(newGroup);

      const newSettlement = simplifySettlementGraph(
        updatedExpenses,
        parsedGroup.participants,
        participantUPIs
      );
      setSettlementResult(newSettlement);
    },
    [parsedGroup, participantUPIs]
  );

  const showExportToast = useCallback((message: string): void => {
    setExportNotice(message);
    if (exportTimerRef.current) {
      clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = setTimeout(() => setExportNotice(null), 2500);
  }, []);

  const handleExportCSV = useCallback((): void => {
    if (!settlementResult || !parsedGroup) return;

    const escapeCsv = (val: string): string => `"${val.replace(/"/g, '""')}"`;
    const rows: string[] = ['Description,Category,Amount (INR),Paid By,Split Between'];

    parsedGroup.expenses.forEach((e) => {
      rows.push(
        `${escapeCsv(e.description)},${escapeCsv(e.category)},${e.amount.toFixed(2)},${escapeCsv(e.paidBy)},${escapeCsv(e.splitBetween.join(', '))}`
      );
    });

    rows.push('');
    rows.push('Settlement Transfer,From,To,Amount (INR),UPI Link');
    settlementResult.transfers.forEach((tx) => {
      rows.push(
        `${escapeCsv(`${tx.from} to ${tx.to}`)},${escapeCsv(tx.from)},${escapeCsv(tx.to)},${tx.amount.toFixed(2)},${escapeCsv(tx.upiLink || '')}`
      );
    });

    const slug = parsedGroup.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlobFile(rows.join('\n'), 'text/csv;charset=utf-8;', `splitfair-${slug}-audit.csv`);
    showExportToast('CSV report exported');
  }, [parsedGroup, settlementResult, showExportToast]);

  const handleExportJSON = useCallback((): void => {
    if (!settlementResult || !parsedGroup) return;

    const payload = {
      title: parsedGroup.title,
      currency: parsedGroup.currency,
      totalCost: settlementResult.totalTripCost,
      participants: parsedGroup.participants,
      expenses: parsedGroup.expenses,
      transfers: settlementResult.transfers,
      balances: settlementResult.balances,
    };

    const slug = parsedGroup.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlobFile(
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8;',
      `splitfair-${slug}.json`
    );
    showExportToast('JSON report exported');
  }, [parsedGroup, settlementResult, showExportToast]);

  // Touch swipe navigation across tabs
  const handleTouchStart = useCallback((e: React.TouchEvent): void => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent): void => {
      if (!touchStartRef.current) return;
      const diffX = e.changedTouches[0].clientX - touchStartRef.current.x;
      const diffY = e.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;

      if (Math.abs(diffX) > 65 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
        if (diffX < 0) {
          if (activeTab === 'distribution') navigateToTab('manage');
          else if (activeTab === 'manage') navigateToTab('input');
        } else {
          if (activeTab === 'input') navigateToTab('manage');
          else if (activeTab === 'manage') navigateToTab('distribution');
          else if (historyStack.length > 1) handleGoBack();
        }
      }
    },
    [activeTab, handleGoBack, historyStack.length, navigateToTab]
  );

  const hasActiveParticipants = useMemo(
    () => Boolean(parsedGroup && parsedGroup.participants.length > 0),
    [parsedGroup]
  );

  const memberSummaryLine = useMemo(() => {
    if (!parsedGroup) return '';
    return `${parsedGroup.participants.length} members: ${parsedGroup.participants.join(', ')}`;
  }, [parsedGroup]);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative min-h-screen text-[#39313c] selection:bg-[#492564] selection:text-white"
    >
      {/* WCAG 2.1 AA Skip to Main Content Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#492564] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Soft Ambient Lilac Gradient Backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10" aria-hidden="true">
        <div className="absolute -top-32 -left-32 h-[30rem] w-[30rem] rounded-full bg-[#ede5f4]/80 blur-3xl opacity-75" />
        <div className="absolute top-1/4 -right-24 h-[32rem] w-[32rem] rounded-full bg-[#f3ecf8]/70 blur-3xl opacity-70" />
        <div className="absolute -bottom-24 left-1/3 h-[34rem] w-[34rem] rounded-full bg-[#ebe1f2]/75 blur-3xl opacity-60" />

        <svg className="absolute inset-0 h-full w-full opacity-25" xmlns="http://www.w3.org/2000/svg">
          <path
            d="M-80,140 C220,320 450,-80 850,220 C1250,520 1450,120 1900,320"
            fill="none"
            stroke="#b8abb4"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <path
            d="M-80,280 C320,60 620,460 1050,240 C1450,40 1680,360 2100,180"
            fill="none"
            stroke="#492564"
            strokeWidth="1"
            opacity="0.3"
          />
        </svg>
      </div>

      {/* Semantic Header & Navigation Landmark */}
      <Header
        onOpenNewTripModal={() => setIsNewTripModalOpen(true)}
        canGoBack={historyStack.length > 1}
        onGoBack={handleGoBack}
        isProcessing={isProcessing}
        activeTab={activeTab}
        setActiveTab={navigateToTab}
        hasExpenses={hasActiveParticipants}
      />

      {/* Semantic Main Content Landmark */}
      <main id="main-content" role="main" className="pb-16">
        <div className="relative mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
          {/* Group Overview & Sample Trips Switcher */}
          <section aria-label="Trip Overview" className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="flex flex-col space-y-4 lg:flex-row lg:items-center lg:justify-between lg:space-y-0 gap-4">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#675c68]">
                  Current Group
                </span>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#39313c] truncate">
                  {parsedGroup ? parsedGroup.title : 'Group Expenses'}
                </h1>
                {memberSummaryLine && (
                  <p className="mt-1 text-xs font-medium text-[#675c68] truncate">
                    {memberSummaryLine}
                  </p>
                )}
              </div>

              {/* Sample Trip Switcher with Spring Pill */}
              <div
                role="group"
                aria-label="Sample trip scenarios"
                className="flex flex-wrap items-center gap-1.5 shrink-0 bg-[#f0eaf5]/70 p-1.5 rounded-2xl border border-[#cfc6ca]/40 backdrop-blur-md"
              >
                <span className="text-xs font-semibold text-[#675c68] px-2 hidden sm:inline">
                  Sample trips:
                </span>
                {SAMPLE_SCENARIOS.map((sc) => {
                  const isSelected = activeScenarioId === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSelectScenario(sc)}
                      disabled={isProcessing}
                      aria-pressed={isSelected}
                      className="relative rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                    >
                      {isSelected && (
                        <motion.div
                          layoutId="scenarioIndicator"
                          className="absolute inset-0 rounded-xl bg-[#492564] shadow-[0_3px_10px_rgba(73,37,100,0.3)]"
                          transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                        />
                      )}
                      <span
                        className={`relative z-10 transition-colors duration-200 ${
                          isSelected ? 'text-white' : 'text-[#39313c] hover:text-[#492564]'
                        }`}
                      >
                        {sc.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Key Summary Metrics */}
            {settlementResult && (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-[#cfc6ca]/30 pt-5">
                <div className="glass-panel rounded-2xl p-4 shadow-xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#675c68]">
                    Total Group Spend
                  </span>
                  <div className="mt-1 text-2xl font-black text-[#39313c] tabular-nums">
                    ₹{settlementResult.totalTripCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <span className="text-[11px] font-medium text-[#675c68]">
                    Across {parsedGroup?.expenses.length || 0} line items
                  </span>
                </div>

                <div className="glass-panel rounded-2xl p-4 shadow-xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#675c68]">
                    Group Members
                  </span>
                  <div className="mt-1 text-2xl font-black text-[#39313c] tabular-nums">
                    {parsedGroup?.participants.length || 0}
                  </div>
                  <span className="text-[11px] font-medium text-[#675c68]">
                    Sharing expenses
                  </span>
                </div>

                <div className="rounded-2xl bg-[#492564]/12 border border-[#492564]/20 p-4 shadow-xs backdrop-blur-md">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#492564]">
                    Direct Transfers Needed
                  </span>
                  <div className="mt-1 text-2xl font-black text-[#492564] tabular-nums">
                    {settlementResult.simplifiedTransfersCount}
                  </div>
                  <span className="text-[11px] font-bold text-[#492564]">
                    Optimal cash flow distribution
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Accessible Export Notification Toast */}
          {exportNotice && (
            <div
              role="status"
              aria-live="polite"
              className="fixed bottom-5 right-5 z-50 rounded-2xl bg-[#39313c] px-4.5 py-3 text-xs font-bold text-white shadow-[0_8px_24px_rgba(57,49,60,0.3)]"
            >
              <span>{exportNotice}</span>
            </div>
          )}

          {/* Smooth Animated Tab Switcher */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'distribution' && settlementResult && (
                <div className="space-y-6">
                  <TransferDistributionCard
                    tripTitle={parsedGroup?.title || 'Group Expenses'}
                    result={settlementResult}
                    participantUPIs={participantUPIs}
                  />

                  <PersonAuditLedger balances={settlementResult.balances} />

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="btn-secondary inline-flex items-center space-x-2 rounded-xl px-4 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="btn-secondary inline-flex items-center space-x-2 rounded-xl px-4 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                    >
                      <Download className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                      <span>Export JSON</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'manage' && parsedGroup && (
                <ExpenseManagerTable
                  expenses={parsedGroup.expenses}
                  allParticipants={parsedGroup.participants}
                  onUpdateExpenses={handleUpdateExpenses}
                  onSplitBills={() => navigateToTab('distribution')}
                />
              )}

              {activeTab === 'input' && (
                <ExpenseInputPanel
                  rawInput={rawInput}
                  setRawInput={setRawInput}
                  isProcessing={isProcessing}
                  onRunPipeline={handleRunPipeline}
                  piiResult={piiResult}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* New Event / Trip Creation Modal */}
      <NewTripModal
        isOpen={isNewTripModalOpen}
        onClose={() => setIsNewTripModalOpen(false)}
        onCreateTrip={handleCreateNewTrip}
      />

      {/* Semantic Footer Landmark */}
      <footer
        role="contentinfo"
        className="border-t border-[#cfc6ca]/35 bg-white/50 backdrop-blur-md py-6 text-center text-xs text-[#675c68]"
      >
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-bold text-[#39313c]">
            SplitFair • Minimal Cash Flow &amp; Expense Distribution
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#675c68]">
            Balanced calculations with paise precision • Swipe left/right to switch tabs
          </p>
        </div>
      </footer>
    </div>
  );
}

/**
 * Root App component wrapped in an accessible ErrorBoundary.
 *
 * @returns Root React element
 */
export default function App(): React.ReactElement {
  return (
    <ErrorBoundary>
      <SplitFairWorkspace />
    </ErrorBoundary>
  );
}
