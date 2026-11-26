/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { parseExpensesLocally } from '../src/utils/localFallbackParser.ts';
import { SAMPLE_SCENARIOS } from '../src/data/sampleScenarios.ts';

describe('Stage 2: Autonomous Expense & Rule Agent (Fallback & Verification)', () => {
  it('should parse the Goa Weekend Trip benchmark scenario without errors', () => {
    const goa = SAMPLE_SCENARIOS.find((s) => s.id === 'goa-trip')!;
    const parsed = parseExpensesLocally(goa.rawText);

    expect(parsed.expenses.length).toBeGreaterThanOrEqual(5);
    expect(parsed.participants).toContain('Arjun');
    expect(parsed.participants).toContain('Priya');
    expect(parsed.participants).toContain('Rahul');
    expect(parsed.participants).toContain('Sneha');
    expect(parsed.participants).toContain('Vikram');

    // Airbnb item check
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

  it('should respect conditional explicit inclusions ("only veg people: Priya, Sneha")', () => {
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

    const stay = parsed.expenses.find((e) => e.amount === 5000);
    const travel = parsed.expenses.find((e) => e.amount === 850);
    const food = parsed.expenses.find((e) => e.amount === 450);
    const utility = parsed.expenses.find((e) => e.amount === 1200);
    const ent = parsed.expenses.find((e) => e.amount === 1800);

    expect(stay?.category).toBe('Stay');
    expect(travel?.category).toBe('Travel');
    expect(food?.category).toBe('Food');
    expect(utility?.category).toBe('Utilities');
    expect(ent?.category).toBe('Entertainment');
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
});
