/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  simplifySettlementGraph,
  roundToPaise,
  generateWhatsAppSummary,
} from '../src/utils/settlementGraph.ts';
import { ExpenseItem } from '../src/types/expense.ts';

describe('Stage 3: Minimum-Cash-Flow Graph Settlement Engine', () => {
  it('should correctly settle a 2-person split', () => {
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'Dinner',
        amount: 100,
        paidBy: 'Arjun',
        splitBetween: ['Arjun', 'Priya'],
        category: 'Food',
      },
    ];

    const result = simplifySettlementGraph(expenses, ['Arjun', 'Priya']);

    expect(result.totalTripCost).toBe(100);
    expect(result.simplifiedTransfersCount).toBe(1);
    expect(result.transfers[0].from).toBe('Priya');
    expect(result.transfers[0].to).toBe('Arjun');
    expect(result.transfers[0].amount).toBe(50);
    expect(result.balances['Arjun'].netBalance).toBe(50);
    expect(result.balances['Priya'].netBalance).toBe(-50);
  });

  it('should eliminate cyclic debts (A->B, B->C, C->A resolves to 0 transfers)', () => {
    // A pays 100 solely for B
    // B pays 100 solely for C
    // C pays 100 solely for A
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'A pays for B',
        amount: 100,
        paidBy: 'Alice',
        splitBetween: ['Bob'],
        category: 'Other',
      },
      {
        id: '2',
        description: 'B pays for C',
        amount: 100,
        paidBy: 'Bob',
        splitBetween: ['Charlie'],
        category: 'Other',
      },
      {
        id: '3',
        description: 'C pays for A',
        amount: 100,
        paidBy: 'Charlie',
        splitBetween: ['Alice'],
        category: 'Other',
      },
    ];

    const result = simplifySettlementGraph(expenses, ['Alice', 'Bob', 'Charlie']);

    expect(result.totalTripCost).toBe(300);
    expect(result.balances['Alice'].netBalance).toBe(0);
    expect(result.balances['Bob'].netBalance).toBe(0);
    expect(result.balances['Charlie'].netBalance).toBe(0);
    expect(result.simplifiedTransfersCount).toBe(0);
    expect(result.transfers).toHaveLength(0);
  });

  it('should guarantee paise-precision zero-leak residual distribution (₹100 split 3 ways)', () => {
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'Snacks',
        amount: 100,
        paidBy: 'Rohan',
        splitBetween: ['Rohan', 'Ananya', 'Divya'],
        category: 'Food',
      },
    ];

    const result = simplifySettlementGraph(expenses, ['Rohan', 'Ananya', 'Divya']);

    // Sum of shares must equal exactly 100.00
    const totalConsumed =
      result.balances['Rohan'].totalConsumed +
      result.balances['Ananya'].totalConsumed +
      result.balances['Divya'].totalConsumed;

    expect(roundToPaise(totalConsumed)).toBe(100.0);

    // Sum of net balances must be 0
    const sumNet =
      result.balances['Rohan'].netBalance +
      result.balances['Ananya'].netBalance +
      result.balances['Divya'].netBalance;

    expect(Math.abs(sumNet)).toBeLessThanOrEqual(0.01);
    expect(result.simplifiedTransfersCount).toBe(2);
  });

  it('should reduce complex 5-person debts to at most N-1 (<=4) transactions', () => {
    const participants = ['Arjun', 'Priya', 'Rahul', 'Sneha', 'Vikram'];
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'Villa Stay',
        amount: 15000,
        paidBy: 'Arjun',
        splitBetween: participants,
        category: 'Stay',
      },
      {
        id: '2',
        description: 'Beach Shack',
        amount: 4000,
        paidBy: 'Priya',
        splitBetween: ['Arjun', 'Priya', 'Sneha', 'Vikram'], // Rahul absent
        category: 'Food',
      },
      {
        id: '3',
        description: 'Scooty Hire',
        amount: 3000,
        paidBy: 'Vikram',
        splitBetween: participants,
        category: 'Travel',
      },
      {
        id: '4',
        description: 'Drinks',
        amount: 2500,
        paidBy: 'Sneha',
        splitBetween: ['Arjun', 'Rahul', 'Sneha', 'Vikram'],
        category: 'Entertainment',
      },
      {
        id: '5',
        description: 'VIP Entry',
        amount: 5000,
        paidBy: 'Rahul',
        splitBetween: ['Rahul', 'Vikram', 'Arjun'],
        category: 'Entertainment',
      },
    ];

    const result = simplifySettlementGraph(expenses, participants);

    // Theoretical maximum pairwise is 5*4/2 = 10
    expect(result.simplifiedTransfersCount).toBeLessThanOrEqual(participants.length - 1);
    expect(result.reductionPercentage).toBeGreaterThanOrEqual(50);

    // Verify all balances are zeroed out by transfers
    const simulation: Record<string, number> = {};
    participants.forEach((p) => {
      simulation[p] = result.balances[p].netBalance;
    });

    result.transfers.forEach((tx) => {
      simulation[tx.from] = roundToPaise(simulation[tx.from] + tx.amount);
      simulation[tx.to] = roundToPaise(simulation[tx.to] - tx.amount);
    });

    Object.values(simulation).forEach((bal) => {
      expect(Math.abs(bal)).toBeLessThanOrEqual(0.02);
    });
  });

  it('should flag anomalies for duplicate expenses and zero amounts', () => {
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'Uber cab to airport',
        amount: 800,
        paidBy: 'Aman',
        splitBetween: ['Aman', 'Tanvi'],
        category: 'Travel',
      },
      {
        id: '2',
        description: 'Uber cab to airport',
        amount: 800,
        paidBy: 'Aman',
        splitBetween: ['Aman', 'Tanvi'],
        category: 'Travel',
      },
      {
        id: '3',
        description: 'Free coupons',
        amount: 0,
        paidBy: 'Aman',
        splitBetween: ['Aman', 'Tanvi'],
        category: 'Other',
      },
    ];

    const result = simplifySettlementGraph(expenses, ['Aman', 'Tanvi']);

    expect(result.anomalies.length).toBeGreaterThanOrEqual(2);
    expect(result.anomalies.some((a) => a.title.includes('Duplicate'))).toBe(true);
    expect(result.anomalies.some((a) => a.title.includes('Zero'))).toBe(true);
  });

  it('should generate a formatted WhatsApp summary text', () => {
    const expenses: ExpenseItem[] = [
      {
        id: '1',
        description: 'Lunch',
        amount: 600,
        paidBy: 'Rohan',
        splitBetween: ['Rohan', 'Kabir'],
        category: 'Food',
      },
    ];

    const result = simplifySettlementGraph(expenses, ['Rohan', 'Kabir'], {
      Rohan: 'rohan@okhdfcbank',
    });

    const summary = generateWhatsAppSummary('Pune Flat', result);

    expect(summary).toContain('SplitFair AI Settlement Report: Pune Flat');
    expect(summary).toContain('Kabir');
    expect(summary).toContain('Rohan');
    expect(summary).toContain('₹300.00');
    expect(summary).toContain('rohan@okhdfcbank');
  });
});
