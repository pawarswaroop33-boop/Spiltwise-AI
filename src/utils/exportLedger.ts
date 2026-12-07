/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ParsedExpenseGroup, SettlementResult } from '../types/expense.ts';

/**
 * Neutralizes spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`)
 * and wraps fields in RFC-4180 CSV double quotes.
 *
 * @param raw Raw cell value
 * @returns Escaped CSV-safe string
 */
export function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Generates a URL-safe filename slug from a group title.
 *
 * @param title Event or trip title
 * @returns Lowercase hyphenated slug
 */
export function slugifyGroupTitle(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug || 'group-expenses';
}

/**
 * Builds an audited CSV ledger string containing all itemized expenses and optimal transfers.
 *
 * @param parsedGroup Active expense group
 * @param settlementResult Computed O(N log N) settlement result
 * @returns Complete CSV document text
 */
export function buildCsvReport(
  parsedGroup: ParsedExpenseGroup,
  settlementResult: SettlementResult
): string {
  const rows: string[] = ['Description,Category,Amount (INR),Paid By,Split Between'];

  for (const expense of parsedGroup.expenses) {
    rows.push(
      `${escapeCsvCell(expense.description)},${escapeCsvCell(expense.category)},${expense.amount.toFixed(2)},${escapeCsvCell(expense.paidBy)},${escapeCsvCell(expense.splitBetween.join(', '))}`
    );
  }

  rows.push('');
  rows.push('Settlement Transfer,From,To,Amount (INR),UPI Link');

  for (const tx of settlementResult.transfers) {
    rows.push(
      `${escapeCsvCell(`${tx.from} to ${tx.to}`)},${escapeCsvCell(tx.from)},${escapeCsvCell(tx.to)},${tx.amount.toFixed(2)},${escapeCsvCell(tx.upiLink || '')}`
    );
  }

  return rows.join('\n');
}

/**
 * Builds a structured JSON audit snapshot for the active group settlement.
 *
 * @param parsedGroup Active expense group
 * @param settlementResult Computed O(N log N) settlement result
 * @returns Pretty-printed JSON string
 */
export function buildJsonReport(
  parsedGroup: ParsedExpenseGroup,
  settlementResult: SettlementResult
): string {
  const payload = {
    title: parsedGroup.title,
    currency: parsedGroup.currency,
    totalCost: settlementResult.totalTripCost,
    participants: parsedGroup.participants,
    expenses: parsedGroup.expenses,
    transfers: settlementResult.transfers,
    balances: settlementResult.balances,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Triggers a memory-safe browser download using Blob URLs and revokes the object URL promptly.
 *
 * @param content File payload string
 * @param mimeType MIME content type
 * @param filename Suggested download filename
 */
export function downloadBlobFile(content: string, mimeType: string, filename: string): void {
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
