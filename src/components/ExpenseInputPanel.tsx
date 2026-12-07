/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { PiiRedactionResult } from '../types/expense.ts';
import { PrivacyShieldBanner } from './PrivacyShieldBanner.tsx';

/**
 * Maximum character limit matching server-side validation.
 */
const MAX_INPUT_LENGTH = 8000;

/**
 * Props for the ExpenseInputPanel component.
 */
export interface ExpenseInputPanelProps {
  rawInput: string;
  setRawInput: (value: string) => void;
  isProcessing: boolean;
  onRunPipeline: () => void;
  piiResult: PiiRedactionResult | null;
}

/**
 * Accessible input panel for pasting group chats, itemized bills, or trip notes.
 * Enforces the 8,000-character safety cap and surfaces live local privacy masking status.
 *
 * @param props ExpenseInputPanelProps
 * @returns Semantic section with labeled textarea and pipeline trigger actions
 */
export const ExpenseInputPanel: React.FC<ExpenseInputPanelProps> = ({
  rawInput,
  setRawInput,
  isProcessing,
  onRunPipeline,
  piiResult,
}) => {
  const charCount = rawInput.length;
  const isOverLimit = charCount > MAX_INPUT_LENGTH;

  return (
    <section
      aria-label="Paste Group Notes or Bills"
      className="glass-card rounded-3xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#39313c]">
            Paste or Type Group Notes &amp; Bills
          </h2>
          <p className="text-xs font-medium text-[#564b57]">
            Paste messy WhatsApp chats, trip notes, or bill descriptions. SplitFair automatically extracts members, amounts, and split rules.
          </p>
        </div>

        <span
          aria-live="polite"
          className={`shrink-0 text-[11px] font-bold tabular-nums ${
            isOverLimit ? 'text-rose-700' : 'text-[#564b57]'
          }`}
        >
          {charCount.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()} chars
        </span>
      </div>

      <label htmlFor="raw-expense-notes" className="sr-only">
        Raw group bills and expense notes
      </label>
      <textarea
        id="raw-expense-notes"
        rows={7}
        value={rawInput}
        maxLength={MAX_INPUT_LENGTH}
        onChange={(e) => setRawInput(e.target.value)}
        placeholder="e.g.&#10;Arjun paid 4500 for Airbnb stay (split all 5)&#10;Priya paid 3200 for Baga dinner (Rahul was absent)&#10;Vikram paid 650 for uber cab&#10;Sneha paid 1800 for drinks"
        aria-describedby="expense-input-hint"
        className="w-full font-mono text-xs leading-relaxed rounded-2xl border border-[#cfc6ca]/60 bg-white/60 backdrop-blur-md p-4 text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition shadow-inner"
      />
      <p id="expense-input-hint" className="sr-only">
        Enter up to {MAX_INPUT_LENGTH} characters of group expenses. Conditional rules like exclusions and veg-only splits are supported.
      </p>

      <PrivacyShieldBanner piiResult={piiResult} />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setRawInput('')}
          disabled={isProcessing || !rawInput}
          className="btn-secondary rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
        >
          Clear Text
        </button>

        <button
          type="button"
          onClick={onRunPipeline}
          disabled={isProcessing || !rawInput.trim() || isOverLimit}
          className="btn-plum inline-flex items-center space-x-2 rounded-xl px-6 py-2.5 text-xs font-bold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
        >
          {isProcessing ? (
            <>
              <RotateCcw className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Processing Bills...</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-white" aria-hidden="true" />
              <span>Process &amp; Distribute</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};
