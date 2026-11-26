/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Play,
  RotateCcw,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ExpenseItem,
  ParsedExpenseGroup,
  SettlementResult,
} from '../types/expense.ts';
import { SAMPLE_SCENARIOS, SampleScenario } from '../data/sampleScenarios.ts';
import { MinimalTransfersView } from './MinimalTransfersView.tsx';
import { ItemizedAuditTable } from './ItemizedAuditTable.tsx';
import { ExpenseListManager } from './ExpenseListManager.tsx';

interface SettlementDashboardProps {
  rawInput: string;
  setRawInput: (val: string) => void;
  isProcessing: boolean;
  onRunPipeline: () => void;
  parsedGroup: ParsedExpenseGroup | null;
  settlementResult: SettlementResult | null;
  participantUPIs: Record<string, string>;
  onUpdateExpenses: (updatedExpenses: ExpenseItem[]) => void;
  onSelectScenario: (scenario: SampleScenario) => void;
  activeScenarioId: string | null;
  activeTab: 'distribution' | 'manage' | 'input';
  setActiveTab: (tab: 'distribution' | 'manage' | 'input') => void;
}

export const SettlementDashboard: React.FC<SettlementDashboardProps> = ({
  rawInput,
  setRawInput,
  isProcessing,
  onRunPipeline,
  parsedGroup,
  settlementResult,
  participantUPIs,
  onUpdateExpenses,
  onSelectScenario,
  activeScenarioId,
  activeTab,
  setActiveTab,
}) => {
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const handleExportCSV = () => {
    if (!settlementResult || !parsedGroup) return;

    const rows: string[] = ['Description,Category,Amount (INR),Paid By,Split Between'];
    parsedGroup.expenses.forEach((e) => {
      const splitStr = `"${e.splitBetween.join(', ')}"`;
      rows.push(`"${e.description}","${e.category}",${e.amount},"${e.paidBy}",${splitStr}`);
    });

    rows.push('');
    rows.push('Settlement Transfer,From,To,Amount (INR),UPI Link');
    settlementResult.transfers.forEach((tx) => {
      rows.push(`"${tx.from} to ${tx.to}","${tx.from}","${tx.to}",${tx.amount},"${tx.upiLink || ''}"`);
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute('download', `splitfair-${parsedGroup.title.toLowerCase().replace(/\s+/g, '-')}-audit.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setExportNotice('CSV report exported');
    setTimeout(() => setExportNotice(null), 2500);
  };

  const handleExportJSON = () => {
    if (!settlementResult || !parsedGroup) return;

    const dataDump = {
      title: parsedGroup.title,
      currency: parsedGroup.currency,
      totalCost: settlementResult.totalTripCost,
      participants: parsedGroup.participants,
      expenses: parsedGroup.expenses,
      transfers: settlementResult.transfers,
      balances: settlementResult.balances,
    };

    const jsonStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(dataDump, null, 2));
    const link = document.createElement('a');
    link.setAttribute('href', jsonStr);
    link.setAttribute('download', `splitfair-${parsedGroup.title.toLowerCase().replace(/\s+/g, '-')}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setExportNotice('JSON report exported');
    setTimeout(() => setExportNotice(null), 2500);
  };

  return (
    <div className="relative mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Top Header Card with Translucent Glass Styling */}
      <section
        aria-label="Trip Overview"
        className="glass-card rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-col space-y-4 lg:flex-row lg:items-center lg:justify-between lg:space-y-0 gap-4">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#675c68]">
              Current Group
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#39313c] truncate">
              {parsedGroup ? parsedGroup.title : 'Group Expenses'}
            </h1>
            {parsedGroup && (
              <p className="mt-1 text-xs font-medium text-[#675c68] truncate">
                {parsedGroup.participants.length} members: {parsedGroup.participants.join(', ')}
              </p>
            )}
          </div>

          {/* Quick Scenario Pills with Animated Sliding Indicator */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 bg-[#f0eaf5]/70 p-1.5 rounded-2xl border border-[#cfc6ca]/40 backdrop-blur-md">
            <span className="text-xs font-semibold text-[#675c68] px-2 hidden sm:inline">
              Sample trips:
            </span>
            {SAMPLE_SCENARIOS.map((sc) => {
              const isSelected = activeScenarioId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSelectScenario(sc)}
                  disabled={isProcessing}
                  aria-pressed={isSelected}
                  className="relative rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors duration-200 whitespace-nowrap"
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

        {/* 3 Key Stats Banner with Translucent Panels */}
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

      {/* Export notification toast */}
      {exportNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-2xl bg-[#39313c] px-4.5 py-3 text-xs font-bold text-white shadow-[0_8px_24px_rgba(57,49,60,0.3)] animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <span>{exportNotice}</span>
        </div>
      )}

      {/* Animated Tab Switch Transition */}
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
              {/* Who Pays Whom */}
              <MinimalTransfersView
                tripTitle={parsedGroup?.title || 'Group Expenses'}
                result={settlementResult}
                participantUPIs={participantUPIs}
              />

              {/* Member Balances & Breakdown */}
              <ItemizedAuditTable balances={settlementResult.balances} />

              {/* Quick export actions */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="btn-secondary inline-flex items-center space-x-2 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  <FileSpreadsheet className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJSON}
                  className="btn-secondary inline-flex items-center space-x-2 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  <Download className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'manage' && parsedGroup && (
            <ExpenseListManager
              expenses={parsedGroup.expenses}
              allParticipants={parsedGroup.participants}
              onUpdateExpenses={onUpdateExpenses}
              onSplitBills={() => setActiveTab('distribution')}
            />
          )}

          {activeTab === 'input' && (
            <section
              aria-label="Paste Group Notes or Bills"
              className="glass-card rounded-3xl p-5 sm:p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-extrabold text-[#39313c]">
                  Paste or Type Group Notes & Bills
                </h2>
                <p className="text-xs font-medium text-[#675c68]">
                  Paste messy WhatsApp chats, trip notes, or bill descriptions. SplitFair will automatically extract participants, items, and rules.
                </p>
              </div>

              <textarea
                rows={7}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="e.g.&#10;Arjun paid 4500 for Airbnb stay (split all 5)&#10;Priya paid 3200 for Baga dinner (Rahul was absent)&#10;Vikram paid 650 for uber cab&#10;Sneha paid 1800 for drinks"
                aria-label="Raw bills and notes input"
                className="w-full font-mono text-xs leading-relaxed rounded-2xl border border-[#cfc6ca]/60 bg-white/60 backdrop-blur-md p-4 text-[#39313c] placeholder:text-[#675c68] focus:border-[#492564] focus:bg-white focus:outline-none transition shadow-inner"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRawInput('')}
                  disabled={isProcessing || !rawInput}
                  className="btn-secondary rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-40"
                >
                  Clear Text
                </button>

                <button
                  type="button"
                  onClick={onRunPipeline}
                  disabled={isProcessing || !rawInput.trim()}
                  className="btn-plum inline-flex items-center space-x-2 rounded-xl px-6 py-2.5 text-xs font-bold disabled:opacity-50"
                >
                  {isProcessing ? (
                    <>
                      <RotateCcw className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Processing Bills...</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-white" aria-hidden="true" />
                      <span>Process & Distribute</span>
                    </>
                  )}
                </button>
              </div>
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
