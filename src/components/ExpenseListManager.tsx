/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Plus, Trash2, Check, Scale, ArrowRight, Sparkles } from 'lucide-react';
import { ExpenseCategory, ExpenseItem } from '../types/expense.ts';

interface ExpenseListManagerProps {
  expenses: ExpenseItem[];
  allParticipants: string[];
  onUpdateExpenses: (updatedExpenses: ExpenseItem[]) => void;
  onSplitBills?: () => void;
}

const CATEGORIES: ExpenseCategory[] = [
  'Food',
  'Stay',
  'Travel',
  'Groceries',
  'Utilities',
  'Entertainment',
  'Other',
];

export const ExpenseListManager: React.FC<ExpenseListManagerProps> = ({
  expenses,
  allParticipants,
  onUpdateExpenses,
  onSplitBills,
}) => {
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState(allParticipants[0] || '');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [selectedSplit, setSelectedSplit] = useState<string[]>([...allParticipants]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!desc.trim() || isNaN(num) || num <= 0) return;

    const newItem: ExpenseItem = {
      id: `exp-${Date.now()}`,
      description: desc.trim(),
      amount: Math.round(num * 100) / 100,
      paidBy: payer.trim() || allParticipants[0] || 'Unknown',
      splitBetween: selectedSplit.length > 0 ? [...selectedSplit] : [...allParticipants],
      category,
    };

    onUpdateExpenses([newItem, ...expenses]);
    setDesc('');
    setAmount('');
  };

  const handleDelete = (id: string) => {
    onUpdateExpenses(expenses.filter((e) => e.id !== id));
  };

  const handleToggleSplit = (itemId: string, member: string) => {
    const updated = expenses.map((item) => {
      if (item.id !== itemId) return item;
      const exists = item.splitBetween.includes(member);
      const newSplit = exists
        ? item.splitBetween.filter((m) => m !== member)
        : [...item.splitBetween, member];
      return { ...item, splitBetween: newSplit.length > 0 ? newSplit : [item.paidBy] };
    });
    onUpdateExpenses(updated);
  };

  const total = expenses.reduce((sum, item) => sum + item.amount, 0);

  return (
    <section role="region" aria-label="Manage Group Expenses" className="space-y-4">
      {/* Add New Expense Card */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <div>
          <h3 className="text-base font-extrabold text-[#39313c]">
            Add New Expense
          </h3>
          <p className="text-xs font-medium text-[#675c68]">
            Add a bill item to automatically recompute everyone’s balance and cash flow
          </p>
        </div>

        <form onSubmit={handleAdd} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-5">
              <label htmlFor="exp-desc" className="sr-only">Description</label>
              <input
                id="exp-desc"
                type="text"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Description (e.g. Beach Shack Dinner, Uber XL)"
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3.5 py-2.5 text-xs text-[#39313c] placeholder:text-[#675c68] focus:border-[#492564] focus:bg-white focus:outline-none transition"
                required
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-2">
              <label htmlFor="exp-amt" className="sr-only">Amount</label>
              <input
                id="exp-amt"
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3.5 py-2.5 text-xs text-[#39313c] placeholder:text-[#675c68] focus:border-[#492564] focus:bg-white focus:outline-none transition tabular-nums"
                required
              />
            </div>

            <div className="sm:col-span-1 lg:col-span-3">
              <label htmlFor="exp-payer" className="sr-only">Paid By</label>
              <select
                id="exp-payer"
                value={payer}
                onChange={(e) => setPayer(e.target.value)}
                className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] px-3 py-2.5 text-xs font-medium text-[#39313c] focus:border-[#492564] focus:outline-none transition"
              >
                {allParticipants.map((p) => (
                  <option key={p} value={p}>
                    Paid by {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-2 flex items-center">
              <button
                type="submit"
                className="btn-plum inline-flex w-full items-center justify-center space-x-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Add Bill</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Expenses List */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-[#e3dcd4] pb-3.5 gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#39313c]">
              All Group Bills ({expenses.length})
            </h3>
          </div>
          <span className="shrink-0 text-sm font-extrabold text-[#492564] tabular-nums">
            Total: ₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>

        {expenses.length === 0 ? (
          <div className="py-10 text-center text-xs font-medium text-[#675c68]">
            No expenses recorded yet. Use the form above or paste notes to add bills.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[#e3dcd4]">
            {expenses.map((item) => (
              <div key={item.id} className="py-3.5 flex flex-col space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center space-x-2">
                    <span className="truncate font-bold text-xs text-[#39313c]">
                      {item.description}
                    </span>
                    <span className="shrink-0 rounded-lg bg-[#e3dcd4]/80 px-2 py-0.5 text-[10px] font-bold text-[#39313c]">
                      {item.category}
                    </span>
                    <span className="hidden sm:inline shrink-0 text-xs text-[#675c68]">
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
                      className="btn-secondary rounded-xl p-1.5 text-[#675c68] hover:text-rose-600 hover:border-rose-200"
                      aria-label={`Delete ${item.description}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Mobile visible payer text */}
                <div className="sm:hidden text-[11px] text-[#675c68]">
                  Paid by <strong className="text-[#39313c]">{item.paidBy}</strong>
                </div>

                {/* Split between member tags */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-bold uppercase text-[#675c68] mr-0.5">
                    Split with:
                  </span>
                  {allParticipants.map((member) => {
                    const isIncluded = item.splitBetween.includes(member);
                    return (
                      <button
                        key={member}
                        type="button"
                        onClick={() => handleToggleSplit(item.id, member)}
                        className={`btn-chip inline-flex items-center space-x-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                          isIncluded
                            ? 'bg-[#492564]/10 text-[#492564] border-[#492564]/30 shadow-xs'
                            : 'bg-[#e3dcd4]/40 text-[#675c68] line-through border-[#cfc6ca]/50'
                        }`}
                      >
                        {isIncluded && <Check className="h-3 w-3 text-[#492564]" aria-hidden="true" />}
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
            <p className="text-xs font-medium text-[#675c68] mt-1">
              Click &quot;Split Bill&quot; to calculate optimal bilateral transfers and view the distribution for all respected members.
            </p>
          </div>

          <div className="shrink-0 flex items-center">
            <button
              type="button"
              onClick={onSplitBills}
              className="btn-plum inline-flex w-full sm:w-auto items-center justify-center space-x-2 rounded-2xl px-6 py-3 text-xs font-extrabold shadow-[0_4px_14px_rgba(73,37,100,0.35)]"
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
