/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  Wallet,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { PersonAudit } from '../types/expense.ts';

/**
 * Props for the PersonAuditLedger component.
 */
export interface PersonAuditLedgerProps {
  balances: Record<string, PersonAudit>;
}

/**
 * Searchable per-person audit ledger displaying upfront payments, fair share consumed,
 * net creditor/debtor status, and expandable line-item breakdown drawers.
 *
 * @param props PersonAuditLedgerProps
 * @returns Semantic section containing an accessible HTML5 ledger table
 */
export const PersonAuditLedger: React.FC<PersonAuditLedgerProps> = ({ balances }) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [expandedPerson, setExpandedPerson] = useState<string | null>(null);

  // Debounce member search to minimize redundant filtering renders
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 150);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filteredMembers = useMemo(() => {
    const list = Object.values(balances);
    if (!debouncedQuery) return list;
    return list.filter((p) => p.name.toLowerCase().includes(debouncedQuery));
  }, [balances, debouncedQuery]);

  const toggleExpand = useCallback((name: string): void => {
    setExpandedPerson((prev) => (prev === name ? null : name));
  }, []);

  return (
    <section
      role="region"
      aria-label="Member Balances and Shares"
      className="glass-card rounded-3xl p-5 sm:p-6"
    >
      {/* Header and search */}
      <div className="flex flex-col space-y-3 sm:flex-row sm:items-center sm:justify-between sm:space-y-0 gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-[#39313c]">
            Member Balances &amp; Breakdown
          </h2>
          <p className="text-xs font-medium text-[#564b57]">
            Individual spend, fair share consumed, and net balance
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64 shrink-0">
          <Search
            className="absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#564b57]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search member name..."
            aria-label="Search member balances"
            className="w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef] py-2 pl-9 pr-3 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition"
          />
        </div>
      </div>

      {/* Semantic Audit Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[560px]">
          <caption className="sr-only">
            Detailed breakdown of group member expenses, fair shares, and net balances
          </caption>
          <thead>
            <tr className="border-b border-[#e3dcd4] bg-[#f7f4ef] text-[11px] font-bold uppercase tracking-wider text-[#564b57]">
              <th scope="col" className="py-3 pl-3.5 pr-2">
                Member
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Paid Upfront
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Fair Share
              </th>
              <th scope="col" className="px-3 py-3 text-right">
                Net Status
              </th>
              <th scope="col" className="py-3 pl-2 pr-3.5 text-right">
                Breakdown
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e3dcd4]">
            {filteredMembers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-xs font-medium text-[#564b57]">
                  No members found matching &quot;{debouncedQuery}&quot;.
                </td>
              </tr>
            ) : (
              filteredMembers.map((person) => {
                const isExpanded = expandedPerson === person.name;
                const isCreditor = person.netBalance > 0.005;
                const isDebtor = person.netBalance < -0.005;

                return (
                  <React.Fragment key={person.name}>
                    <tr
                      className={`transition-colors hover:bg-[#f7f4ef]/60 ${
                        isExpanded ? 'bg-[#f7f4ef]/80' : ''
                      }`}
                    >
                      <td className="py-3 pl-3.5 pr-2 font-bold text-[#39313c]">
                        <div className="flex items-center space-x-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3dcd4] font-bold text-[#39313c] shadow-xs">
                            {person.name.slice(0, 2).toUpperCase()}
                          </div>
                          <span className="truncate">{person.name}</span>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-extrabold text-[#39313c] tabular-nums">
                        ₹{person.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      <td className="px-3 py-3 text-right font-medium text-[#564b57] tabular-nums">
                        ₹{person.totalConsumed.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>

                      <td className="px-3 py-3 text-right">
                        {isCreditor ? (
                          <span className="inline-flex items-center space-x-1 rounded-xl bg-[#492564]/10 border border-[#492564]/20 px-2.5 py-1 text-xs font-bold text-[#492564] shadow-xs">
                            <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
                            <span className="tabular-nums">
                              Receives ₹{person.netBalance.toFixed(2)}
                            </span>
                          </span>
                        ) : isDebtor ? (
                          <span className="inline-flex items-center space-x-1 rounded-xl bg-rose-50 border border-rose-200/80 px-2.5 py-1 text-xs font-bold text-rose-800 shadow-xs">
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            <span className="tabular-nums">
                              Owes ₹{Math.abs(person.netBalance).toFixed(2)}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-xl bg-[#e3dcd4] px-2.5 py-1 text-xs font-semibold text-[#564b57]">
                            Settled
                          </span>
                        )}
                      </td>

                      <td className="py-3 pl-2 pr-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpand(person.name)}
                          aria-expanded={isExpanded}
                          aria-label={`Toggle itemized breakdown for ${person.name}`}
                          className="btn-secondary inline-flex items-center space-x-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                        >
                          <span>{isExpanded ? 'Hide' : 'View'}</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#f7f4ef]/50">
                        <td colSpan={5} className="p-4 sm:p-5">
                          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div className="rounded-2xl border border-[#cfc6ca]/70 bg-white p-4 shadow-xs">
                              <div className="flex items-center space-x-1.5 text-xs font-bold text-[#39313c]">
                                <Wallet className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                                <span>
                                  Paid Upfront by {person.name} ({person.expensesPaid.length})
                                </span>
                              </div>
                              {person.expensesPaid.length === 0 ? (
                                <p className="mt-2.5 text-[11px] font-medium text-[#564b57]">
                                  No bills paid upfront.
                                </p>
                              ) : (
                                <ul className="mt-2.5 divide-y divide-[#e3dcd4]">
                                  {person.expensesPaid.map((item) => (
                                    <li
                                      key={item.id}
                                      className="flex items-center justify-between py-2 text-[11px]"
                                    >
                                      <span className="text-[#39313c] font-medium truncate max-w-[200px]">
                                        {item.description}
                                      </span>
                                      <span className="font-extrabold text-[#39313c] tabular-nums shrink-0 ml-2">
                                        ₹{item.amount.toFixed(2)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div className="rounded-2xl border border-[#cfc6ca]/70 bg-white p-4 shadow-xs">
                              <div className="flex items-center space-x-1.5 text-xs font-bold text-[#39313c]">
                                <Receipt className="h-4 w-4 text-[#492564]" aria-hidden="true" />
                                <span>Share of Expenses ({person.expensesShared.length})</span>
                              </div>
                              {person.expensesShared.length === 0 ? (
                                <p className="mt-2.5 text-[11px] font-medium text-[#564b57]">
                                  No items consumed.
                                </p>
                              ) : (
                                <ul className="mt-2.5 divide-y divide-[#e3dcd4]">
                                  {person.expensesShared.map(({ expense, shareAmount }, i) => (
                                    <li
                                      key={`${expense.id}-${i}`}
                                      className="flex items-center justify-between py-2 text-[11px]"
                                    >
                                      <div className="min-w-0 pr-2">
                                        <span className="text-[#39313c] font-medium truncate block max-w-[180px]">
                                          {expense.description}
                                        </span>
                                        {expense.appliedRules && expense.appliedRules.length > 0 && (
                                          <span className="text-[10px] font-semibold text-[#492564] block truncate">
                                            ({expense.appliedRules[0]})
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-extrabold text-[#39313c] tabular-nums shrink-0">
                                        ₹{shareAmount.toFixed(2)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
