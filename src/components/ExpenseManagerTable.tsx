/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Check, Scale, ArrowRight, Sparkles, Search } from 'lucide-react';
import { ExpenseCategory, ExpenseItem } from '../types/expense.ts';
import { stripHtmlTags } from '../utils/piiSanitizer.ts';

/**
 * Props for the ExpenseManagerTable component.
 */
export interface ExpenseManagerTableProps {
  expenses: ExpenseItem[];
  allParticipants: string[];
  onUpdateExpenses: (updatedExpenses: ExpenseItem[]) => void;
  onSplitBills?: () => void;
}

const CATEGORIES: ReadonlyArray<ExpenseCategory> = [
  'Food',
  'Stay',
  'Travel',
  'Groceries',
  'Utilities',
  'Entertainment',
  'Other',
];

/**
 * Interactive expense management table with inline Add New Expense form,
 * debounced bill search, per-member split toggle chips, and one-click "Split Bill" CTA.
 *
 * @param props ExpenseManagerTableProps
 * @returns Semantic section managing group expense items
 */
export const ExpenseManagerTable: React.FC<ExpenseManagerTableProps> = ({
  expenses,
  allParticipants,
  onUpdateExpenses,
  onSplitBills,
}) => {
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState(allParticipants[0] || '');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [formError, setFormError] = useState('');

  // Keep selected payer synchronized when active group changes
  useEffect(() => {
    if (allParticipants.length > 0 && !allParticipants.includes(payer)) {
      setPayer(allParticipants[0]);
    }
  }, [allParticipants, payer]);

  // Debounce search filter (200ms) with clean timer disposal
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleAdd = useCallback(
    (e: React.FormEvent): void => {
      e.preventDefault();
      const cleanedDesc = stripHtmlTags(desc).trim().slice(0, 120);
      const num = parseFloat(amount);

      if (!cleanedDesc) {
        setFormError('Please enter a valid bill description.');
        return;
      }
      if (!Number.isFinite(num) || num <= 0 || num > 10_000_000) {
        setFormError('Please enter an amount between ₹0.01 and ₹1,00,00,000.');
        return;
      }

      const newItem: ExpenseItem = {
        id: `exp-${Date.now()}`,
        description: cleanedDesc,
        amount: Math.round(num * 100) / 100,
        paidBy: payer.trim() || allParticipants[0] || 'Unknown',
        splitBetween: [...allParticipants],
        category,
      };

      onUpdateExpenses([newItem, ...expenses]);
      setDesc('');
      setAmount('');
      setFormError('');
    },
    [amount, desc, payer, allParticipants, category, expenses, onUpdateExpenses]
  );

  const handleDelete = useCallback(
    (id: string): void => {
      onUpdateExpenses(expenses.filter((item) => item.id !== id));
    },
    [expenses, onUpdateExpenses]
  );

  const handleToggleSplit = useCallback(
    (itemId: string, member: string): void => {
      const updated = expenses.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.splitBetween.includes(member);
        const newSplit = exists
          ? item.splitBetween.filter((m) => m !== member)
          : [...item.splitBetween, member];
        return { ...item, splitBetween: newSplit.length > 0 ? newSplit : [item.paidBy] };
      });
      onUpdateExpenses(updated);
    },
    [expenses, onUpdateExpenses]
  );

  const filteredExpenses = useMemo(() => {
    if (!debouncedQuery) return expenses;
    return expenses.filter(
      (item) =>
        item.description.toLowerCase().includes(debouncedQuery) ||
        item.paidBy.toLowerCase().includes(debouncedQuery) ||
        item.category.toLowerCase().includes(debouncedQuery)
    );
  }, [expenses, debouncedQuery]);

  const totalPaise = useMemo(
    () => expenses.reduce((sum, item) => sum + Math.round(item.amount * 100), 0),
    [expenses]
  );

  return (
    <section role="region" aria-label="Manage Group Expenses" className="space-y-4">
      {/* Add New Expense Card */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <div>
          <h2 className="text-base font-extrabold text-[#39313c]">
            Add New Expense
          </h2>
          <p className="text-xs font-medium text-[#564b57]">
            Add a bill item to automatically recompute everyone’s balance and cash flow
          </p>
        </div>

        <form noValidate onSubmit={handleAdd} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="exp-desc" className="sr-only">
                Expense description
              </label>
              <input
                id="exp-desc"
                type="text"
                maxLength={120}
                value={desc}
                onChange={(e) => {
                  setDesc(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Description (e.g. Beach Shack Dinner, Uber XL)"
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3.5 py-2.5 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition"
                required
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="exp-amt" className="sr-only">
                Amount in INR
              </label>
              <input
                id="exp-amt"
                type="number"
                step="0.01"
                min="0.01"
                max="10000000"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Amount (₹)"
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3.5 py-2.5 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition tabular-nums"
                required
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="exp-category" className="sr-only">
                Expense category
              </label>
              <select
                id="exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3 py-2.5 text-xs font-medium text-[#39313c] focus:border-[#492564] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="exp-payer" className="sr-only">
                Paid by member
              </label>
              <select
                id="exp-payer"
                value={payer}
                onChange={(e) => setPayer(e.target.value)}
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3 py-2.5 text-xs font-medium text-[#39313c] focus:border-[#492564] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition"
              >
                {allParticipants.map((p) => (
                  <option key={p} value={p}>
                    Paid by {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1 lg:col-span-2 flex items-center">
              <button
                type="submit"
                className="btn-plum inline-flex w-full items-center justify-center space-x-1.5 rounded-xl px-4 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Add Bill</span>
              </button>
            </div>
          </div>
          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              {formError}
            </p>
          )}
        </form>
      </div>

      {/* Expenses List with Debounced Search */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#e3dcd4] pb-3.5">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#39313c]">
              All Group Bills ({expenses.length})
            </h3>
            <span className="text-xs font-extrabold text-[#492564] tabular-nums">
              Total: ₹{(totalPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search
              className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#564b57]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search bills, payer, category..."
              aria-label="Search group bills"
              className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] py-2 pl-9 pr-3 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition"
            />
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-10 text-center text-xs font-medium text-[#564b57]">
            {expenses.length === 0
              ? 'No expenses recorded yet. Use the form above or paste notes to add bills.'
              : `No bills found matching "${debouncedQuery}".`}
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[#e3dcd4]">
            {filteredExpenses.map((item) => (
              <div key={item.id} className="py-3.5 flex flex-col space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center space-x-2">
                    <span className="truncate font-bold text-xs text-[#39313c]">
                      {item.description}
                    </span>
                    <span className="shrink-0 rounded-lg bg-[#e3dcd4]/80 px-2 py-0.5 text-[10px] font-bold text-[#39313c]">
                      {item.category}
                    </span>
                    <span className="hidden sm:inline shrink-0 text-xs text-[#564b57]">
                      • Paid by <strong className="text-[#39313c]">{item.paidBy}</strong>
                    </span>
                  </div>

                  <div className="shrink-0 flex items-center space-x-3">
                    <span className="font-extrabold text-sm text-[#39313c] tabular-nums">
                      ₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="btn-secondary rounded-xl p-1.5 text-[#564b57] hover:text-rose-600 hover:border-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                      aria-label={`Delete ${item.description}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Mobile visible payer text */}
                <div className="sm:hidden text-[11px] text-[#564b57]">
                  Paid by <strong className="text-[#39313c]">{item.paidBy}</strong>
                </div>

                {/* Split between member toggle chips */}
                <div
                  role="group"
                  aria-label={`Members splitting ${item.description}`}
                  className="flex flex-wrap items-center gap-1.5 pt-0.5"
                >
                  <span className="text-[10px] font-bold uppercase text-[#564b57] mr-0.5">
                    Split with:
                  </span>
                  {allParticipants.map((member) => {
                    const isIncluded = item.splitBetween.includes(member);
                    return (
                      <button
                        key={member}
                        type="button"
                        aria-pressed={isIncluded}
                        onClick={() => handleToggleSplit(item.id, member)}
                        className={`btn-chip inline-flex items-center space-x-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] ${
                          isIncluded
                            ? 'bg-[#492564]/10 text-[#492564] border-[#492564]/30 shadow-xs'
                            : 'bg-[#e3dcd4]/40 text-[#564b57] line-through border-[#cfc6ca]/50'
                        }`}
                      >
                        {isIncluded && (
                          <Check className="h-3 w-3 text-[#492564]" aria-hidden="true" />
                        )}
                        <span>{member}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Split Bill Action Option Below Group Bills */}
      {expenses.length > 0 && onSplitBills && (
        <div className="glass-card rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-[#cfc6ca]/80 shadow-[0_4px_16px_rgba(73,37,100,0.08)]">
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <Scale className="h-5 w-5 text-[#492564]" aria-hidden="true" />
              <h4 className="text-base font-extrabold text-[#39313c]">
                Ready to Settle?
              </h4>
            </div>
            <p className="text-xs font-medium text-[#564b57] mt-1">
              Click &quot;Split Bill&quot; to calculate optimal bilateral transfers and view the distribution for all respected members.
            </p>
          </div>

          <div className="shrink-0 flex items-center">
            <button
              type="button"
              onClick={onSplitBills}
              className="btn-plum inline-flex w-full sm:w-auto items-center justify-center space-x-2 rounded-2xl px-6 py-3 text-xs font-extrabold shadow-[0_4px_14px_rgba(73,37,100,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Split Bill</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
