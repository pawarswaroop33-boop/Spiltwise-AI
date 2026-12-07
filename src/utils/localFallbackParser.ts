/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DisputeAnomaly,
  ExpenseCategory,
  ExpenseItem,
  ParsedExpenseGroup,
} from '../types/expense.ts';

const CATEGORY_KEYWORDS: ReadonlyArray<readonly [ExpenseCategory, ReadonlyArray<string>]> = [
  [
    'Entertainment',
    ['water sports', 'scuba', 'club', 'movie', 'entry', 'ticket', 'party', 'games', 'bowling'],
  ],
  ['Stay', ['hotel', 'airbnb', 'resort', 'stay', 'rent', 'room']],
  [
    'Travel',
    ['cab', 'uber', 'ola', 'scooty', 'petrol', 'fuel', 'flight', 'train', 'bus', 'metro', 'auto', 'toll'],
  ],
  [
    'Food',
    [
      'food', 'dinner', 'lunch', 'breakfast', 'pizza', 'burger', 'paneer',
      'biryani', 'shack', 'drinks', 'beer', 'cafe', 'snack', 'chai', 'coffee',
    ],
  ],
  ['Groceries', ['grocery', 'groceries', 'milk', 'vegetables', 'supermarket', 'ration']],
  [
    'Utilities',
    ['wifi', 'electricity', 'water bill', 'water charge', 'gas', 'maid', 'cook', 'maintenance', 'bill'],
  ],
];

const KNOWN_NAMES = new Set<string>([
  'arjun', 'priya', 'rahul', 'sneha', 'vikram', 'rohan', 'ananya',
  'kabir', 'divya', 'aman', 'tanvi', 'kunal', 'riya', 'aditya',
  'pooja', 'varun', 'neha', 'karan', 'shreya', 'amit', 'deepa',
  'siddharth', 'meera', 'gaurav', 'rishi', 'tarun', 'mohit', 'shubham',
  'alice', 'bob', 'charlie',
]);

const TITLE_HINTS = ['trip', 'flat', 'bills', 'expense', 'outing', 'tour'] as const;

// Bounded linear-time line patterns (prevent ReDoS)
const PATTERN_PAID_FOR =
  /^([A-Za-z]{1,40})\s+(?:has\s+)?paid\s+(?:INR|Rs\.?|₹)?\s*([\d,]{1,12}(?:\.\d{1,2})?)\s+(?:for|towards|on)\s+([^(]{1,120})(?:\(([^)]{0,120})\))?/i;
const PATTERN_PAID_BY =
  /^([^\n]{1,120}?)\s+(?:INR|Rs\.?|₹)?\s*([\d,]{1,12}(?:\.\d{1,2})?)\s+paid\s+by\s+([A-Za-z]{1,40})(?:\(([^)]{0,120})\))?/i;
const PATTERN_COLON =
  /^([A-Za-z]{1,40})\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]{1,12}(?:\.\d{1,2})?)\s+(?:for\s+)?([^(]{1,120})(?:\(([^)]{0,120})\))?/i;
const PATTERN_DASHED =
  /^([A-Za-z\s]{1,60})\s*[-:]\s*(?:INR|Rs\.?|₹)?\s*([\d,]{1,12}(?:\.\d{1,2})?)\s*[-:]\s*([A-Za-z]{1,40})(?:\(([^)]{0,120})\))?/i;
const AMOUNT_SEARCH_PATTERN = /(?:INR|Rs\.?|₹)?\s*([\d,]{1,12}(?:\.\d{1,2})?)/g;

interface ExtractedLineFields {
  payer: string;
  amount: number;
  description: string;
  ruleText: string;
}

/**
 * Categorizes an expense based on a deterministic keyword lookup table.
 *
 * @param description Expense item description
 * @returns Matching ExpenseCategory
 */
function inferCategory(description: string): ExpenseCategory {
  const lower = description.toLowerCase();
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return category;
    }
  }
  return 'Other';
}

/**
 * Capitalizes a participant name consistently.
 *
 * @param raw Raw name token
 * @returns Capitalized name string
 */
function capitalizeName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

/**
 * Extracts a clean group title from the opening line of raw expense notes.
 *
 * @param text Raw expense text
 * @returns Human-friendly trip or group title
 */
function extractTitle(text: string): string {
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (!firstLine) return 'Group Expenses';

  const lower = firstLine.toLowerCase();
  const hasHint = TITLE_HINTS.some((hint) => lower.includes(hint)) || firstLine.endsWith(':');
  if (firstLine.length < 60 && !/\b\d{3,6}\b/.test(firstLine) && hasHint) {
    return firstLine.replace(/[:*#\-]/g, '').trim();
  }

  return 'Group Settlement';
}

/**
 * Strips WhatsApp timestamps and leading list bullets from a single line.
 *
 * @param line Raw line string
 * @returns Normalized line text
 */
function cleanLinePrefix(line: string): string {
  return line
    .trim()
    .replace(/^[-*•\d+.)\]]{1,12}\s*/, '')
    .replace(
      /^\[?\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\]?\s*[:-]?\s*/,
      ''
    )
    .replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp][Mm])?\]\s*[:-]?\s*/, '')
    .replace(/^[-*•\d+.)\]]{1,12}\s*/, '')
    .trim();
}

/**
 * Splits comma-, ampersand-, or 'and'-separated participant names.
 *
 * @param raw Raw names list substring
 * @returns Trimmed non-empty names
 */
function splitNames(raw: string): string[] {
  return raw
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Collects recognized participant names appearing anywhere in the input lines.
 *
 * @param lines Split input lines
 * @returns Set of capitalized participant names
 */
function collectKnownParticipants(lines: string[]): Set<string> {
  const discovered = new Set<string>();
  for (const line of lines) {
    const words = cleanLinePrefix(line).split(/[\s,()\-:]+/);
    for (const word of words) {
      const low = word.toLowerCase();
      if (KNOWN_NAMES.has(low)) {
        discovered.add(capitalizeName(low));
      }
    }
  }
  return discovered;
}

/**
 * Checks whether a line should be skipped as non-expense metadata.
 *
 * @param cleaned Cleaned line string
 * @returns True if line is blank, comment, or summary header
 */
function isSkippableLine(cleaned: string): boolean {
  const lower = cleaned.toLowerCase();
  return (
    cleaned.length < 4 ||
    cleaned.startsWith('//') ||
    lower.startsWith('total:') ||
    lower.includes('settlement report')
  );
}

/**
 * Attempts structured regex extraction across supported expense line formats.
 *
 * @param cleaned Normalized line text
 * @returns Extracted fields or null if no structured pattern matched
 */
function matchStructuredLine(cleaned: string): ExtractedLineFields | null {
  const m1 = cleaned.match(PATTERN_PAID_FOR);
  if (m1) {
    return {
      payer: m1[1].trim(),
      amount: parseFloat(m1[2].replace(/,/g, '')),
      description: m1[3].trim(),
      ruleText: m1[4]?.trim() || '',
    };
  }

  const m2 = cleaned.match(PATTERN_PAID_BY);
  if (m2) {
    return {
      description: m2[1].trim(),
      amount: parseFloat(m2[2].replace(/,/g, '')),
      payer: m2[3].trim(),
      ruleText: m2[4]?.trim() || '',
    };
  }

  const m3 = cleaned.match(PATTERN_COLON);
  if (m3) {
    return {
      payer: m3[1].trim(),
      amount: parseFloat(m3[2].replace(/,/g, '')),
      description: m3[3].trim(),
      ruleText: m3[4]?.trim() || '',
    };
  }

  const m4 = cleaned.match(PATTERN_DASHED);
  if (m4) {
    return {
      description: m4[1].trim(),
      amount: parseFloat(m4[2].replace(/,/g, '')),
      payer: m4[3].trim(),
      ruleText: m4[4]?.trim() || '',
    };
  }

  return null;
}

/**
 * Fallback generic amount + payer extraction for free-form chat lines.
 *
 * @param cleaned Normalized line text
 * @returns Extracted fields or null
 */
function matchGenericLine(cleaned: string): ExtractedLineFields | null {
  const paidByMatch =
    cleaned.match(/paid\s+by\s+([A-Za-z]{1,40})/i) ||
    cleaned.match(/([A-Za-z]{1,40})\s+paid/i);
  if (!paidByMatch) return null;

  for (const match of cleaned.matchAll(AMOUNT_SEARCH_PATTERN)) {
    const numVal = parseFloat(match[1].replace(/,/g, ''));
    const isYear = numVal === 2024 || numVal === 2025 || numVal === 2026;
    if (numVal >= 10 && numVal <= 1_000_000 && !isYear) {
      const description = cleaned
        .replace(match[0], '')
        .replace(/paid\s+by\s+[A-Za-z]{1,40}/i, '')
        .replace(/[A-Za-z]{1,40}\s+paid/i, '')
        .replace(/[()\-:]/g, ' ')
        .trim();

      return {
        payer: paidByMatch[1].trim(),
        amount: numVal,
        description: description || 'Group expense',
        ruleText: '',
      };
    }
  }

  return null;
}

/**
 * Parses conditional inclusion ("veg only: ...") or exclusion ("Rahul was absent") rules.
 *
 * @param ruleSource Rule text or full cleaned line
 * @param discovered Mutable set of all known participants
 * @returns Split targets and applied rule descriptions
 */
function parseConditionalRules(
  ruleSource: string,
  discovered: Set<string>
): { splitBetween: string[]; appliedRules: string[] } {
  const lower = ruleSource.toLowerCase();
  const explicitMatch = lower.match(/(?:only|veg only|shared by|split only|between)[:\s]+([A-Za-z,\s&]{1,120})/i);

  if (explicitMatch) {
    const names = splitNames(explicitMatch[1]).map(capitalizeName).filter((n) => n.length > 1);
    if (names.length > 0) {
      names.forEach((n) => discovered.add(n));
      return { splitBetween: names, appliedRules: [`Custom split: shared only between ${names.join(', ')}`] };
    }
  }

  const excludeMatch =
    lower.match(/(?:except|excluding|without|absent|skipped|left early)[:\s]+([A-Za-z,\s&]{1,120})/i) ||
    lower.match(/([A-Za-z]{1,40})\s+(?:was\s+absent|skipped|didn't attend|did not have)/i);

  if (excludeMatch) {
    const excluded = splitNames(excludeMatch[1]).map(capitalizeName).filter((n) => n.length > 1);
    if (excluded.length > 0) {
      excluded.forEach((n) => discovered.add(n));
      return { splitBetween: [], appliedRules: [`Excluded: ${excluded.join(', ')}`] };
    }
  }

  return { splitBetween: [], appliedRules: [] };
}

/**
 * Converts extracted line fields into a normalized ExpenseItem.
 *
 * @param fields Extracted line fields
 * @param cleaned Full cleaned line
 * @param itemNumber Sequential item number
 * @param discovered Mutable participant registry
 * @returns Normalized ExpenseItem
 */
function buildExpenseItem(
  fields: ExtractedLineFields,
  cleaned: string,
  itemNumber: number,
  discovered: Set<string>
): ExpenseItem {
  const normPayer = capitalizeName(fields.payer);
  discovered.add(normPayer);

  const { splitBetween, appliedRules } = parseConditionalRules(
    fields.ruleText || cleaned,
    discovered
  );

  return {
    id: `exp-${itemNumber}`,
    description: fields.description.replace(/\s+/g, ' ').trim() || 'Trip expense',
    amount: Math.round(fields.amount * 100) / 100,
    paidBy: normPayer,
    splitBetween,
    category: inferCategory(fields.description),
    notes: fields.ruleText || undefined,
    appliedRules: appliedRules.length > 0 ? appliedRules : undefined,
  };
}

/**
 * Resolves default group splits and exclusion rules once all participants are known.
 *
 * @param items Parsed expense items
 * @param allParticipants Complete list of group participants
 */
function resolveFinalSplits(items: ExpenseItem[], allParticipants: string[]): void {
  for (const item of items) {
    const exclusionRule = item.appliedRules?.find((r) => r.startsWith('Excluded:'));
    if (exclusionRule) {
      const excludedNames = splitNames(exclusionRule.replace('Excluded: ', ''));
      const excludedSet = new Set(excludedNames.map((name) => name.toLowerCase()));
      item.splitBetween = allParticipants.filter((p) => !excludedSet.has(p.toLowerCase()));
    } else if (item.splitBetween.length === 0) {
      item.splitBetween = [...allParticipants];
    }
  }
}

/**
 * Stage 2 Deterministic Fallback Parser:
 * Autonomously parses expenses, payers, INR amounts, and conditional rules
 * using bounded linear-time pattern matching without external API dependencies.
 *
 * @param rawText Group notes, chats, or bill dumps
 * @returns Structured ParsedExpenseGroup ready for Stage 3 graph settlement
 */
export function parseExpensesLocally(rawText: string): ParsedExpenseGroup {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const lines = rawText.split(/\r?\n/);
  const discovered = collectKnownParticipants(lines);
  const expenses: ExpenseItem[] = [];
  const anomalies: DisputeAnomaly[] = [];

  for (const rawLine of lines) {
    const cleaned = cleanLinePrefix(rawLine);
    if (isSkippableLine(cleaned)) continue;

    const extracted = matchStructuredLine(cleaned) ?? matchGenericLine(cleaned);
    if (extracted && extracted.payer && extracted.amount > 0) {
      expenses.push(buildExpenseItem(extracted, cleaned, expenses.length + 1, discovered));
    }
  }

  const participants = Array.from(discovered);
  resolveFinalSplits(expenses, participants);

  if (expenses.length === 0) {
    anomalies.push({
      id: 'anomaly-no-items',
      type: 'warning',
      title: 'No Structured Expenses Detected',
      message: 'Could not extract structured expenses. Please ensure lines state who paid and the amount.',
      severity: 'high',
    });
  }

  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    title: extractTitle(rawText),
    currency: 'INR',
    participants,
    expenses,
    anomalies,
    rawNotes: rawText,
    parsedAt: new Date().toISOString(),
    engineMode: 'local_fallback',
    parsingLatencyMs: Math.max(1, Math.round(endTime - startTime)),
  };
}
