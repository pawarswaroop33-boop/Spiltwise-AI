/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Header } from './components/Header.tsx';
import { ExpenseInputPanel } from './components/ExpenseInputPanel.tsx';
import { TransferDistributionCard } from './components/TransferDistributionCard.tsx';
import { ExpenseManagerTable } from './components/ExpenseManagerTable.tsx';
import { PersonAuditLedger } from './components/PersonAuditLedger.tsx';
import { SAMPLE_SCENARIOS } from './data/sampleScenarios.ts';
import { useExpenseWorkspace } from './hooks/useExpenseWorkspace.ts';

const NewTripModal = lazy(() =>
  import('./components/NewTripModal.tsx').then((mod) => ({ default: mod.NewTripModal }))
);

/**
 * Main interactive SplitFair AI workspace coordinating expense ingestion,
 * real-time O(N log N) settlement distribution, swipe/history navigation, and exports.
 *
 * @returns Rendered application shell
 */
function SplitFairWorkspace(): React.ReactElement {
  const {
    activeScenarioId,
    rawInput,
    setRawInput,
    isProcessing,
    activeTab,
    canGoBack,
    isNewTripModalOpen,
    setIsNewTripModalOpen,
    exportNotice,
    piiResult,
    parsedGroup,
    settlementResult,
    participantUPIs,
    hasActiveParticipants,
    memberSummaryLine,
    navigateToTab,
    handleGoBack,
    handleSelectScenario,
    handleRunPipeline,
    handleCreateNewTrip,
    handleUpdateExpenses,
    handleExportCSV,
    handleExportJSON,
    handleTouchStart,
    handleTouchEnd,
  } = useExpenseWorkspace();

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
        canGoBack={canGoBack}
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
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#564b57]">
                  Current Group
                </span>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#39313c] truncate">
                  {parsedGroup ? parsedGroup.title : 'Group Expenses'}
                </h1>
                {memberSummaryLine && (
                  <p className="mt-1 text-xs font-medium text-[#564b57] truncate">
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
                <span className="text-xs font-semibold text-[#564b57] px-2 hidden sm:inline">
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
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#564b57]">
                    Total Group Spend
                  </span>
                  <div className="mt-1 text-2xl font-black text-[#39313c] tabular-nums">
                    ₹{settlementResult.totalTripCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <span className="text-[11px] font-medium text-[#564b57]">
                    Across {parsedGroup?.expenses.length || 0} line items
                  </span>
                </div>

                <div className="glass-panel rounded-2xl p-4 shadow-xs">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#564b57]">
                    Group Members
                  </span>
                  <div className="mt-1 text-2xl font-black text-[#39313c] tabular-nums">
                    {parsedGroup?.participants.length || 0}
                  </div>
                  <span className="text-[11px] font-medium text-[#564b57]">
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

      {/* New Event / Trip Creation Modal (lazy-loaded on demand) */}
      <Suspense fallback={null}>
        {isNewTripModalOpen && (
          <NewTripModal
            isOpen={isNewTripModalOpen}
            onClose={() => setIsNewTripModalOpen(false)}
            onCreateTrip={handleCreateNewTrip}
          />
        )}
      </Suspense>

      {/* Semantic Footer Landmark */}
      <footer
        role="contentinfo"
        className="border-t border-[#cfc6ca]/35 bg-white/50 backdrop-blur-md py-6 text-center text-xs text-[#564b57]"
      >
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-bold text-[#39313c]">
            SplitFair • Minimal Cash Flow &amp; Expense Distribution
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#564b57]">
            Balanced calculations with paise precision • Swipe left/right to switch tabs
          </p>
        </div>
      </footer>
    </div>
  );
}

/**
 * Root App component wrapped in an accessible ErrorBoundary and MotionConfig reduced-motion boundary.
 *
 * @returns Root React element
 */
export default function App(): React.ReactElement {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <SplitFairWorkspace />
      </MotionConfig>
    </ErrorBoundary>
  );
}
