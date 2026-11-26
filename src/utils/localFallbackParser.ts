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

/**
 * Categorizes an expense based on keywords in its description.
 */
function inferCategory(description: string): ExpenseCategory {
  const d = description.toLowerCase();

  // Entertainment checked first to avoid conflicts with 'water' in water sports
  if (
    d.includes('water sports') ||
    d.includes('scuba') ||
    d.includes('club') ||
    d.includes('movie') ||
    d.includes('entry') ||
    d.includes('ticket') ||
    d.includes('party') ||
    d.includes('games') ||
    d.includes('bowling')
  ) {
    return 'Entertainment';
  }

  if (
    d.includes('hotel') ||
    d.includes('airbnb') ||
    d.includes('resort') ||
    d.includes('stay') ||
    d.includes('rent') ||
    d.includes('room')
  ) {
    return 'Stay';
  }

  if (
    d.includes('cab') ||
    d.includes('uber') ||
    d.includes('ola') ||
    d.includes('scooty') ||
    d.includes('petrol') ||
    d.includes('fuel') ||
    d.includes('flight') ||
    d.includes('train') ||
    d.includes('bus') ||
    d.includes('metro') ||
    d.includes('auto') ||
    d.includes('toll')
  ) {
    return 'Travel';
  }

  if (
    d.includes('food') ||
    d.includes('dinner') ||
    d.includes('lunch') ||
    d.includes('breakfast') ||
    d.includes('pizza') ||
    d.includes('burger') ||
    d.includes('paneer') ||
    d.includes('biryani') ||
    d.includes('shack') ||
    d.includes('drinks') ||
    d.includes('beer') ||
    d.includes('cafe') ||
    d.includes('snack') ||
    d.includes('chai') ||
    d.includes('coffee')
  ) {
    return 'Food';
  }

  if (
    d.includes('grocery') ||
    d.includes('groceries') ||
    d.includes('milk') ||
    d.includes('vegetables') ||
    d.includes('supermarket') ||
    d.includes('ration')
  ) {
    return 'Groceries';
  }

  if (
    d.includes('wifi') ||
    d.includes('electricity') ||
    d.includes('water bill') ||
    d.includes('water charge') ||
    d.includes('gas') ||
    d.includes('maid') ||
    d.includes('cook') ||
    d.includes('maintenance') ||
    d.includes('bill')
  ) {
    return 'Utilities';
  }

  return 'Other';
}

/**
 * Extracts a clean title from the first lines of text.
 */
function extractTitle(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return 'Group Expenses';

  const firstLine = lines[0];
  if (
    firstLine.length < 60 &&
    !firstLine.match(/\b\d{3,6}\b/) &&
    (firstLine.toLowerCase().includes('trip') ||
      firstLine.toLowerCase().includes('flat') ||
      firstLine.toLowerCase().includes('bills') ||
      firstLine.toLowerCase().includes('expense') ||
      firstLine.toLowerCase().includes('outing') ||
      firstLine.toLowerCase().includes('tour') ||
      firstLine.endsWith(':'))
  ) {
    return firstLine.replace(/[:*#\-]/g, '').trim();
  }

  return 'Group Settlement';
}

/**
 * Cleans WhatsApp or timestamp prefixes and bullet list markers from a line.
 */
function cleanLinePrefix(line: string): string {
  let cleaned = line.trim();

  // Strip leading list bullets, hyphens, or numbers
  cleaned = cleaned.replace(/^[-*•\d+.)\]]+\s*/, '');

  // Strip WhatsApp message headers with date and time: [12/04/24, 8:30 PM] or 12/04/24 20:30 -
  cleaned = cleaned.replace(/^\[?\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\]?\s*[:-]?\s*/, '');

  // Strip time-only brackets like [8:30 PM]
  cleaned = cleaned.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp][Mm])?\]\s*[:-]?\s*/, '');

  // Strip again in case of nested markers
  cleaned = cleaned.replace(/^[-*•\d+.)\]]+\s*/, '');

  return cleaned.trim();
}

/**
 * Helper to split comma, ampersand, or 'and' separated names.
 */
function splitNames(raw: string): string[] {
  return raw
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Stage 2 Deterministic Fallback Parser:
 * Autonomously parses expenses, payers, INR amounts, and conditional rules
 * using robust regex pattern matching without external API dependencies.
 */
export function parseExpensesLocally(rawText: string): ParsedExpenseGroup {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const title = extractTitle(rawText);
  const anomalies: DisputeAnomaly[] = [];
  const discoveredParticipants = new Set<string>();
  const expenseItems: ExpenseItem[] = [];

  const lines = rawText.split(/\r?\n/);

  const KNOWN_NAMES = [
    'arjun', 'priya', 'rahul', 'sneha', 'vikram', 'rohan', 'ananya',
    'kabir', 'divya', 'aman', 'tanvi', 'kunal', 'riya', 'aditya',
    'pooja', 'varun', 'neha', 'karan', 'shreya', 'amit', 'deepa',
    'siddharth', 'meera', 'gaurav', 'rishi', 'tarun', 'mohit', 'shubham',
    'alice', 'bob', 'charlie'
  ];

  // Pattern 1: "<Person> paid <Amount> for <Item> (<rule>)"
  const p1 = /^([A-Za-z]+)\s+(?:has\s+)?paid\s+(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:for|towards|on)\s+([^(]+)(?:\((.*)\))?/i;

  // Pattern 2: "<Item> <Amount> paid by <Person> (<rule>)"
  const p2 = /^(.+?)\s+(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)\s+paid\s+by\s+([A-Za-z]+)(?:\((.*)\))?/i;

  // Pattern 3: "<Person>: <Amount> for <Item> (<rule>)"
  const p3 = /^([A-Za-z]+)\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)\s+(?:for\s+)?([^(]+)(?:\((.*)\))?/i;

  // Pattern 4: "<Item> - <Amount> - <Person> (<rule>)"
  const p4 = /^([A-Za-z\s]+)\s*[-:]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)\s*[-:]\s*([A-Za-z]+)(?:\((.*)\))?/i;

  // Pattern 5: Generic amount search
  const amountPattern = /(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/g;

  // First pass: collect participant names
  lines.forEach((line) => {
    const cleaned = cleanLinePrefix(line);
    const words = cleaned.split(/[\s,()\-:]+/);
    words.forEach((w) => {
      const low = w.toLowerCase();
      if (KNOWN_NAMES.includes(low)) {
        const cap = low.charAt(0).toUpperCase() + low.slice(1);
        discoveredParticipants.add(cap);
      }
    });
  });

  // Second pass: parse each line into an expense item
  let itemCounter = 1;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const cleaned = cleanLinePrefix(rawLine);

    if (
      cleaned.length < 4 ||
      cleaned.startsWith('//') ||
      cleaned.toLowerCase().startsWith('total:') ||
      cleaned.toLowerCase().includes('settlement report')
    ) {
      continue;
    }

    let payer = '';
    let amount = 0;
    let description = '';
    let ruleText = '';

    const m1 = cleaned.match(p1);
    const m2 = cleaned.match(p2);
    const m3 = cleaned.match(p3);
    const m4 = cleaned.match(p4);

    if (m1) {
      payer = m1[1].trim();
      amount = parseFloat(m1[2].replace(/,/g, ''));
      description = m1[3].trim();
      ruleText = m1[4] ? m1[4].trim() : '';
    } else if (m2) {
      description = m2[1].trim();
      amount = parseFloat(m2[2].replace(/,/g, ''));
      payer = m2[3].trim();
      ruleText = m2[4] ? m2[4].trim() : '';
    } else if (m3) {
      payer = m3[1].trim();
      amount = parseFloat(m3[2].replace(/,/g, ''));
      description = m3[3].trim();
      ruleText = m3[4] ? m3[4].trim() : '';
    } else if (m4) {
      description = m4[1].trim();
      amount = parseFloat(m4[2].replace(/,/g, ''));
      payer = m4[3].trim();
      ruleText = m4[4] ? m4[4].trim() : '';
    } else {
      const matches = Array.from(cleaned.matchAll(amountPattern));
      for (const m of matches) {
        const valStr = m[1].replace(/,/g, '');
        const numVal = parseFloat(valStr);
        if (numVal >= 10 && numVal <= 1000000 && numVal !== 2024 && numVal !== 2025 && numVal !== 2026) {
          const paidByMatch =
            cleaned.match(/paid\s+by\s+([A-Za-z]+)/i) ||
            cleaned.match(/([A-Za-z]+)\s+paid/i);
          if (paidByMatch) {
            payer = paidByMatch[1].trim();
            amount = numVal;
            description = cleaned
              .replace(m[0], '')
              .replace(/paid\s+by\s+[A-Za-z]+/i, '')
              .replace(/[A-Za-z]+\s+paid/i, '')
              .replace(/[()\-:]/g, ' ')
              .trim();
            if (!description) description = 'Group expense';
            break;
          }
        }
      }
    }

    if (payer && amount > 0) {
      const normPayer = payer.charAt(0).toUpperCase() + payer.slice(1).toLowerCase();
      discoveredParticipants.add(normPayer);

      const appliedRules: string[] = [];
      let splitBetween: string[] = [];

      const ruleLower = (ruleText || cleaned).toLowerCase();

      // Rule: Exclusions (e.g., "Rahul was absent", "excluding Sneha", "without Kabir")
      const excludeMatch =
        ruleLower.match(/(?:except|excluding|without|absent|skipped|left early)[:\s]+([A-Za-z,\s&]+)/i) ||
        ruleLower.match(/([A-Za-z]+)\s+(?:was\s+absent|skipped|didn't attend|did not have)/i);

      // Rule: Explicit inclusion (e.g., "veg only: Priya, Sneha", "only Kabir and Divya")
      const explicitMatch = ruleLower.match(/(?:only|veg only|shared by|split only|between)[:\s]+([A-Za-z,\s&]+)/i);

      if (explicitMatch) {
        const rawNames = splitNames(explicitMatch[1]);
        const namesInRule = rawNames
          .map((n) => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase())
          .filter((n) => n.length > 1);

        if (namesInRule.length > 0) {
          splitBetween = namesInRule;
          namesInRule.forEach((n) => discoveredParticipants.add(n));
          appliedRules.push(`Custom split: shared only between ${namesInRule.join(', ')}`);
        }
      } else if (excludeMatch) {
        const rawNames = splitNames(excludeMatch[1]);
        const excludedNames = rawNames
          .map((n) => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase())
          .filter((n) => n.length > 1);

        if (excludedNames.length > 0) {
          excludedNames.forEach((n) => discoveredParticipants.add(n));
          appliedRules.push(`Excluded: ${excludedNames.join(', ')}`);
        }
      }

      expenseItems.push({
        id: `exp-${itemCounter++}`,
        description: description.replace(/\s+/g, ' ').trim() || 'Trip expense',
        amount: Math.round(amount * 100) / 100,
        paidBy: normPayer,
        splitBetween,
        category: inferCategory(description),
        notes: ruleText || undefined,
        appliedRules: appliedRules.length > 0 ? appliedRules : undefined,
      });
    }
  }

  const allParticipantsList = Array.from(discoveredParticipants);

  // Post-process: assign default splitBetween or apply exclusion filters
  expenseItems.forEach((item) => {
    if (item.appliedRules && item.appliedRules.some((r) => r.startsWith('Excluded:'))) {
      const rule = item.appliedRules.find((r) => r.startsWith('Excluded:'));
      const excludedStr = rule ? rule.replace('Excluded: ', '') : '';
      const excludedSet = new Set(
        splitNames(excludedStr).map((s) => s.toLowerCase())
      );
      item.splitBetween = allParticipantsList.filter(
        (p) => !excludedSet.has(p.toLowerCase())
      );
    } else if (item.splitBetween.length === 0) {
      item.splitBetween = [...allParticipantsList];
    }
  });

  if (expenseItems.length === 0) {
    anomalies.push({
      id: 'anomaly-no-items',
      type: 'warning',
      title: 'No Structured Expenses Detected',
      message: 'Could not extract structured expenses. Please ensure lines state who paid and the amount.',
      severity: 'high',
    });
  }

  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const parsingLatencyMs = Math.max(1, Math.round(endTime - startTime));

  return {
    title,
    currency: 'INR',
    participants: allParticipantsList,
    expenses: expenseItems,
    anomalies,
    rawNotes: rawText,
    parsedAt: new Date().toISOString(),
    engineMode: 'local_fallback',
    parsingLatencyMs,
  };
}
