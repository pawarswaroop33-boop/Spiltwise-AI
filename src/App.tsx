/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { SettlementDashboard } from './components/SettlementDashboard.tsx';
import { NewTripModal, NewEventTripData } from './components/NewTripModal.tsx';
import { SAMPLE_SCENARIOS, SampleScenario } from './data/sampleScenarios.ts';
import { runAutonomousPipeline } from './services/expenseParserAgent.ts';
import { simplifySettlementGraph } from './utils/settlementGraph.ts';
import {
  ExpenseItem,
  ParsedExpenseGroup,
  SettlementResult,
} from './types/expense.ts';

export default function App() {
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>('goa-trip');
  const [rawInput, setRawInput] = useState<string>(SAMPLE_SCENARIOS[0].rawText);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activeTab, setActiveTabState] = useState<'distribution' | 'manage' | 'input'>('distribution');
  const [historyStack, setHistoryStack] = useState<('distribution' | 'manage' | 'input')[]>(['distribution']);

  const [isNewTripModalOpen, setIsNewTripModalOpen] = useState(false);

  const [parsedGroup, setParsedGroup] = useState<ParsedExpenseGroup | null>(null);
  const [settlementResult, setSettlementResult] = useState<SettlementResult | null>(null);
  const [participantUPIs, setParticipantUPIs] = useState<Record<string, string>>({});

  const hasMountedRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Navigate to tab with history stack tracking & browser history pushState
  const navigateToTab = useCallback((tab: 'distribution' | 'manage' | 'input') => {
    setActiveTabState((current) => {
      if (current !== tab) {
        setHistoryStack((prev) => [...prev, tab]);
        try {
          window.history.pushState({ tab, modal: false }, '', `#${tab}`);
        } catch (_e) {
          // Ignore if sandboxed
        }
      }
      return tab;
    });
  }, []);

  // Back navigation function (for in-app button, browser back, or swipe right)
  const handleGoBack = useCallback(() => {
    if (isNewTripModalOpen) {
      setIsNewTripModalOpen(false);
      return;
    }

    if (historyStack.length > 1) {
      setHistoryStack((prev) => {
        const next = [...prev];
        next.pop(); // remove current tab
        const target = next[next.length - 1];
        setActiveTabState(target);
        try {
          window.history.replaceState({ tab: target, modal: false }, '', `#${target}`);
        } catch (_e) {
          // Ignore
        }
        return next;
      });
    }
  }, [isNewTripModalOpen, historyStack.length]);

  // Browser back button / popstate listener
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      if (isNewTripModalOpen) {
        setIsNewTripModalOpen(false);
        return;
      }
      if (e.state && e.state.tab) {
        setActiveTabState(e.state.tab);
      } else {
        handleGoBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleGoBack, isNewTripModalOpen]);

  // Pipeline executor
  const executePipeline = useCallback(async (inputText: string) => {
    if (!inputText.trim()) return;

    setIsProcessing(true);
    try {
      const result = await runAutonomousPipeline(inputText);
      setParsedGroup(result.parsedGroup);
      setSettlementResult(result.settlementResult);
      setParticipantUPIs(result.participantUPIs);
    } catch (err) {
      console.error('[SplitFair] Settlement calculation error:', err);
    } finally {
      setIsProcessing(false);
    }
  }, []);

  // Initial auto-run on first load
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      executePipeline(SAMPLE_SCENARIOS[0].rawText);
    }
  }, [executePipeline]);

  // Scenario selection handler
  const handleSelectScenario = (scenario: SampleScenario) => {
    setActiveScenarioId(scenario.id);
    setRawInput(scenario.rawText);
    executePipeline(scenario.rawText);
    navigateToTab('distribution');
  };

  // Re-run pipeline when clicking Run
  const handleRunPipeline = () => {
    executePipeline(rawInput);
    navigateToTab('distribution');
  };

  // Create new custom event / trip handler
  const handleCreateNewTrip = (data: NewEventTripData) => {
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
    setParticipantUPIs({});

    const initialSettlement = simplifySettlementGraph([], data.members, {});
    setSettlementResult(initialSettlement);

    if (data.initialNotes && data.initialNotes.trim()) {
      setRawInput(data.initialNotes);
      executePipeline(data.initialNotes);
      navigateToTab('distribution');
    } else {
      setRawInput('');
      navigateToTab('manage'); // Direct user to add expenses immediately
    }
  };

  // Live item tuning handler
  const handleUpdateExpenses = (updatedExpenses: ExpenseItem[]) => {
    if (!parsedGroup) return;

    const newGroup: ParsedExpenseGroup = {
      ...parsedGroup,
      expenses: updatedExpenses,
    };
    setParsedGroup(newGroup);

    // Recompute Minimum-Cash-Flow graph settlement
    const newSettlement = simplifySettlementGraph(
      updatedExpenses,
      parsedGroup.participants,
      participantUPIs
    );
    setSettlementResult(newSettlement);
  };

  // Touch Swipe Gesture Navigation (Swipe left to next tab, swipe right to previous page)
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const diffX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const diffY = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    // Only handle horizontal swipes if deltaX is prominent and greater than vertical scroll
    if (Math.abs(diffX) > 65 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
      if (diffX < 0) {
        // Swiped Left -> Move to next tab
        if (activeTab === 'distribution') navigateToTab('manage');
        else if (activeTab === 'manage') navigateToTab('input');
      } else {
        // Swiped Right -> Move back / previous tab
        if (activeTab === 'input') navigateToTab('manage');
        else if (activeTab === 'manage') navigateToTab('distribution');
        else if (historyStack.length > 1) handleGoBack();
      }
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative min-h-screen text-[#39313c] selection:bg-[#492564] selection:text-white"
    >
      {/* Soft Ambient Lilac Gradient Backdrop & Flowing Wavy Accents */}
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

      {/* Top Navigation with New event/trip button and back navigation */}
      <Navbar
        onOpenNewTripModal={() => setIsNewTripModalOpen(true)}
        canGoBack={historyStack.length > 1}
        onGoBack={handleGoBack}
        isProcessing={isProcessing}
        activeTab={activeTab}
        setActiveTab={navigateToTab}
        hasExpenses={Boolean(parsedGroup && parsedGroup.participants.length > 0)}
      />

      {/* Main Content Area */}
      <main id="main-content" role="main" className="pb-16">
        <SettlementDashboard
          rawInput={rawInput}
          setRawInput={setRawInput}
          isProcessing={isProcessing}
          onRunPipeline={handleRunPipeline}
          parsedGroup={parsedGroup}
          settlementResult={settlementResult}
          participantUPIs={participantUPIs}
          onUpdateExpenses={handleUpdateExpenses}
          onSelectScenario={handleSelectScenario}
          activeScenarioId={activeScenarioId}
          activeTab={activeTab}
          setActiveTab={navigateToTab}
        />
      </main>

      {/* New Event / Trip Creation Modal */}
      <NewTripModal
        isOpen={isNewTripModalOpen}
        onClose={() => setIsNewTripModalOpen(false)}
        onCreateTrip={handleCreateNewTrip}
      />

      {/* Footer */}
      <footer
        role="contentinfo"
        className="border-t border-[#cfc6ca]/35 bg-white/50 backdrop-blur-md py-6 text-center text-xs text-[#675c68]"
      >
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-bold text-[#39313c]">
            SplitFair • Minimal Cash Flow & Expense Distribution
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#675c68]">
            Balanced calculations with paise precision • Swipe left/right to switch tabs
          </p>
        </div>
      </footer>
    </div>
  );
}
