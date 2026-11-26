/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Plus, Trash2, X, Edit3, Check } from 'lucide-react';
import { ExpenseCategory, ExpenseItem } from '../types/expense.ts';

interface ExpenseEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  expenses: ExpenseItem[];
  allParticipants: string[];
  onSaveExpenses: (updatedExpenses: ExpenseItem[]) => void;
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

export const ExpenseEditorModal: React.FC<ExpenseEditorModalProps> = ({
  isOpen,
  onClose,
  expenses,
  allParticipants,
  onSaveExpenses,
}) => {
  const [items, setItems] = useState<ExpenseItem[]>([...expenses]);
  const [newDesc, setNewDesc] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newPayer, setNewPayer] = useState(allParticipants[0] || '');
  const [newCategory, setNewCategory] = useState<ExpenseCategory>('Food');

  if (!isOpen) return null;

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(newAmount);
    if (!newDesc.trim() || isNaN(amountNum) || amountNum <= 0) return;

    const newItem: ExpenseItem = {
      id: `manual-exp-${Date.now()}`,
      description: newDesc.trim(),
      amount: Math.round(amountNum * 100) / 100,
      paidBy: newPayer.trim() || allParticipants[0] || 'Unknown',
      splitBetween: [...allParticipants],
      category: newCategory,
    };

    setItems([...items, newItem]);
    setNewDesc('');
    setNewAmount('');
  };

  const handleDeleteItem = (id: string) => {
    setItems(items.filter((item) => item.id !== id));
  };

  const handleToggleParticipant = (itemId: string, participant: string) => {
    setItems(
      items.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.splitBetween.includes(participant);
        const updatedSplit = exists
          ? item.splitBetween.filter((p) => p !== participant)
          : [...item.splitBetween, participant];
        return { ...item, splitBetween: updatedSplit };
      })
    );
  };

  const handleSave = () => {
    onSaveExpenses(items);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center space-x-2">
            <Edit3 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <h3 id="editor-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              Edit Line Items & Split Rules ({items.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            aria-label="Close editor"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Add new expense bar */}
        <form onSubmit={handleAddItem} className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Quick Add New Expense
          </span>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="e.g. Scuba diving ticket"
              aria-label="Expense description"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-4"
              required
            />
            <input
              type="number"
              step="0.01"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              placeholder="Amount (₹)"
              aria-label="Expense amount"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-2"
              required
            />
            <select
              value={newPayer}
              onChange={(e) => setNewPayer(e.target.value)}
              aria-label="Payer name"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-3"
            >
              {allParticipants.map((p) => (
                <option key={p} value={p}>
                  Paid by {p}
                </option>
              ))}
            </select>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as ExpenseCategory)}
              aria-label="Expense category"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:col-span-2"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center space-x-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 sm:col-span-1"
              aria-label="Add expense item"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>

        {/* Existing Items List */}
        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {item.description}
                  </span>
                  <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {item.category}
                  </span>
                  <span className="ml-2 text-slate-500">
                    (Paid by <strong className="text-slate-800 dark:text-slate-200">{item.paidBy}</strong>)
                  </span>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    ₹{item.amount.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                    aria-label={`Delete ${item.description}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Participant Split Toggles */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-slate-400">Split among:</span>
                {allParticipants.map((p) => {
                  const isIncluded = item.splitBetween.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleToggleParticipant(item.id, p)}
                      aria-pressed={isIncluded}
                      className={`inline-flex items-center space-x-1 rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                        isIncluded
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-400 line-through dark:bg-slate-800'
                      }`}
                    >
                      {isIncluded && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                      <span>{p}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer actions */}
        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="text-xs text-slate-500">
            Total: ₹{items.reduce((sum, item) => sum + item.amount, 0).toFixed(2)}
          </span>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700"
            >
              Save & Recalculate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
