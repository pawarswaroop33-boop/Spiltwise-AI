/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseExpensesLocally } from '../src/utils/localFallbackParser.ts';
import {
  runAutonomousPipeline,
  validateExpenseItem,
  verifySettlementInvariant,
} from '../src/services/expenseAgent.ts';
import { SAMPLE_SCENARIOS } from '../src/data/sampleScenarios.ts';

describe('Stage 2 & Integration: Autonomous Expense Agent, Schema Validation & Fallback Recovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should parse the Goa Weekend Trip benchmark scenario without errors', () => {
    const goa = SAMPLE_SCENARIOS.find((s) => s.id === 'goa-trip')!;
    const parsed = parseExpensesLocally(goa.rawText);

    expect(parsed.expenses.length).toBeGreaterThanOrEqual(5);
    expect(parsed.participants).toContain('Arjun');
    expect(parsed.participants).toContain('Priya');
    expect(parsed.participants).toContain('Rahul');
    expect(parsed.participants).toContain('Sneha');
    expect(parsed.participants).toContain('Vikram');

    const stayItem = parsed.expenses.find((e) => e.description.toLowerCase().includes('airbnb'));
    expect(stayItem).toBeDefined();
    expect(stayItem?.amount).toBe(14500);
    expect(stayItem?.paidBy).toBe('Arjun');
  });

  it('should parse the Pune Flatmates benchmark scenario correctly', () => {
    const pune = SAMPLE_SCENARIOS.find((s) => s.id === 'pune-flatmates')!;
    const parsed = parseExpensesLocally(pune.rawText);

    expect(parsed.expenses.length).toBeGreaterThanOrEqual(4);
    expect(parsed.participants).toContain('Rohan');
    expect(parsed.participants).toContain('Ananya');
    expect(parsed.participants).toContain('Kabir');
    expect(parsed.participants).toContain('Divya');

    const rentItem = parsed.expenses.find((e) => e.description.toLowerCase().includes('rent'));
    expect(rentItem?.amount).toBe(36000);
    expect(rentItem?.paidBy).toBe('Rohan');
  });

  it('should parse the College Fest Outing scenario correctly', () => {
    const fest = SAMPLE_SCENARIOS.find((s) => s.id === 'college-fest')!;
    const parsed = parseExpensesLocally(fest.rawText);

    expect(parsed.expenses.length).toBeGreaterThanOrEqual(4);
    expect(parsed.participants).toContain('Aman');
    expect(parsed.participants).toContain('Tanvi');
    expect(parsed.participants).toContain('Kunal');
    expect(parsed.participants).toContain('Riya');
  });

  it('should respect conditional exclusions ("Rahul was absent")', () => {
    const note = `
      Trip to Manali:
      Arjun paid 4000 for rafting (split all)
      Priya paid 2400 for dinner (Rahul was absent)
    `;
    const parsed = parseExpensesLocally(note);

    const dinnerItem = parsed.expenses.find((e) => e.description.toLowerCase().includes('dinner'));
    expect(dinnerItem).toBeDefined();
    expect(dinnerItem?.appliedRules).toBeDefined();
    expect(dinnerItem?.appliedRules?.[0]).toContain('Excluded');
    expect(dinnerItem?.splitBetween).not.toContain('Rahul');
  });

  it('should respect conditional explicit inclusions ("veg only: Priya, Sneha")', () => {
    const note = `
      Weekend Party:
      Priya paid 1200 for paneer tikka (veg only: Priya, Sneha)
      Rahul paid 3000 for drinks
    `;
    const parsed = parseExpensesLocally(note);

    const vegItem = parsed.expenses.find((e) => e.description.toLowerCase().includes('paneer'));
    expect(vegItem).toBeDefined();
    expect(vegItem?.splitBetween).toEqual(expect.arrayContaining(['Priya', 'Sneha']));
    expect(vegItem?.splitBetween).not.toContain('Rahul');
  });

  it('should accurately infer expense categories', () => {
    const note = `
      Aman paid 5000 for Hotel Taj stay
      Tanvi paid 850 for Uber cab
      Kunal paid 450 for Pizza dinner
      Riya paid 1200 for WiFi bill
      Aman paid 1800 for Water sports club
    `;
    const parsed = parseExpensesLocally(note);

    expect(parsed.expenses.find((e) => e.amount === 5000)?.category).toBe('Stay');
    expect(parsed.expenses.find((e) => e.amount === 850)?.category).toBe('Travel');
    expect(parsed.expenses.find((e) => e.amount === 450)?.category).toBe('Food');
    expect(parsed.expenses.find((e) => e.amount === 1200)?.category).toBe('Utilities');
    expect(parsed.expenses.find((e) => e.amount === 1800)?.category).toBe('Entertainment');
  });

  it('should safely handle messy formatting, bullet points, and currency symbols', () => {
    const messyText = `
      * 1. Arjun paid ₹4,500.00 for Resort
      - [8:30 PM] Priya: Rs. 1,200 for groceries (paid by Priya)
      • Vikram paid INR 650 for petrol
    `;
    const parsed = parseExpensesLocally(messyText);

    expect(parsed.expenses.length).toBeGreaterThanOrEqual(3);
    expect(parsed.expenses.some((e) => e.amount === 4500)).toBe(true);
    expect(parsed.expenses.some((e) => e.amount === 1200)).toBe(true);
    expect(parsed.expenses.some((e) => e.amount === 650)).toBe(true);
  });

  it('should reject malformed expense items during runtime schema validation', () => {
    expect(validateExpenseItem(null, 0, ['Arjun'])).toBeNull();
    expect(validateExpenseItem({ amount: -100, paidBy: 'Arjun' }, 0, ['Arjun'])).toBeNull();
    expect(validateExpenseItem({ amount: 'not-a-number', paidBy: 'Arjun' }, 0, ['Arjun'])).toBeNull();
    expect(validateExpenseItem({ amount: 500, paidBy: '' }, 0, ['Arjun'])).toBeNull();

    const valid = validateExpenseItem(
      { description: 'Cab', amount: 350.5, paidBy: 'Priya', category: 'Travel' },
      0,
      ['Arjun', 'Priya']
    );
    expect(valid).not.toBeNull();
    expect(valid?.splitBetween).toEqual(['Arjun', 'Priya']);
    expect(valid?.category).toBe('Travel');
  });

  it('should mask PII BEFORE network transit and use valid Gemini API response when available', async () => {
    let transmittedBody = '';

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      transmittedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          success: true,
          title: 'Mocked Goa Trip',
          currency: 'INR',
          participants: ['Arjun', 'Priya'],
          expenses: [
            {
              id: 'exp-1',
              description: 'Beach Resort',
              amount: 2000,
              paidBy: 'Arjun',
              splitBetween: ['Arjun', 'Priya'],
              category: 'Stay',
            },
          ],
          anomalies: [],
          engineMode: 'gemini',
          parsingLatencyMs: 42,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const rawWithPii =
      'Arjun (arjun.kumar@okaxis, +91 98765 43210) paid 2000 for Beach Resort split with Priya';
    const result = await runAutonomousPipeline(rawWithPii);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Guarantee zero raw PII leaked across network boundary
    expect(transmittedBody).not.toContain('arjun.kumar@okaxis');
    expect(transmittedBody).not.toContain('98765 43210');
    expect(transmittedBody).toContain('[UPI_1]');
    expect(transmittedBody).toContain('[PHONE_1]');

    // Verify local UPI correlation and arithmetic self-verification
    expect(result.parsedGroup.engineMode).toBe('gemini');
    expect(result.participantUPIs['Arjun']).toBe('arjun.kumar@okaxis');
    expect(result.arithmeticVerified).toBe(true);
    expect(verifySettlementInvariant(result.settlementResult)).toBe(true);
  });

  it('should recover autonomously via localFallbackParser on API timeout (AbortController)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal) {
          signal.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        }
      });
    });

    const note = `
      Quick Trip:
      Arjun paid 1200 for lunch
      Priya paid 600 for cab
    `;

    const result = await runAutonomousPipeline(note, undefined, { timeoutMs: 25 });

    expect(result.parsedGroup.engineMode).toBe('local_fallback');
    expect(result.parsedGroup.expenses.length).toBe(2);
    expect(result.settlementResult.totalTripCost).toBe(1800);
    expect(result.arithmeticVerified).toBe(true);
    expect(result.traceSteps).toHaveLength(4);
    expect(result.traceSteps.every((s) => s.status === 'completed')).toBe(true);
  });

  it('should recover autonomously via localFallbackParser when server returns HTTP 500', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Internal Server Error' }), { status: 500 })
    );

    const note = `
      Flat Bills:
      Rohan paid 3000 for electricity
      Kabir paid 1000 for wifi
    `;

    const result = await runAutonomousPipeline(note);

    expect(result.parsedGroup.engineMode).toBe('local_fallback');
    expect(result.settlementResult.totalTripCost).toBe(4000);
    expect(result.settlementResult.transfers).toHaveLength(1);
    expect(result.settlementResult.transfers[0].from).toBe('Kabir');
    expect(result.settlementResult.transfers[0].to).toBe('Rohan');
    expect(result.settlementResult.transfers[0].amount).toBe(1000);
    expect(result.arithmeticVerified).toBe(true);
  });
});
