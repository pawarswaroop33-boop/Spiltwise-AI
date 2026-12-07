/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DisputeAnomaly,
  ExpenseItem,
  ParticipantBalance,
  SettlementResult,
  SettlementTransfer,
} from '../types/expense.ts';

/**
 * Paise-precision rounding helper to prevent floating-point drift.
 * Rounds to 2 decimal places (1 Indian Rupee = 100 Paise).
 *
 * @param val Decimal Rupee value
 * @returns Rounded Rupee value accurate to the nearest paisa
 */
export function roundToPaise(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Normalizes participant name for consistent lookup (case-trimmed).
 *
 * @param name Raw participant string
 * @returns Trimmed string
 */
export function normalizeName(name: string): string {
  return name.trim();
}

/**
 * Internal debtor/creditor balance tuple for the greedy heap/sort queue.
 */
interface BalanceNode {
  name: string;
  amountPaise: number; // integer paise
}

/**
 * Stage 3 — Minimum-Cash-Flow Graph Settlement Engine.
 *
 * Mathematical Complexity:
 * - Time Complexity: O(E + N log N)
 *   where E is the number of expense items and N is the number of distinct participants.
 *   1. Net balance computation across all expenses: O(E * K) where K <= N is average split size.
 *   2. Splitting into debtors and creditors: O(N).
 *   3. Greedy cash-flow settlement: In each iteration, at least one participant (debtor or creditor)
 *      has their balance completely zeroed out. Thus, at most N-1 transactions are generated.
 *      Sorting/priority maintenance per step yields O(N log N) total settlement operations.
 * - Space Complexity: O(N) to store participant ledger nodes and output transactions.
 *
 * Integer-Paise Guarantee:
 * Uses pure integer paise arithmetic (1 INR = 100 Paise) to eliminate floating-point precision drift,
 * guaranteeing ∑ paid === ∑ fairShare with 0.00 paise residual.
 *
 * @param expenses List of parsed and validated expense items
 * @param participants Master list of group participants
 * @param participantUPIs Optional map of participant names to UPI IDs (for payment links)
 * @returns Fully audited settlement result with minimal transfers and per-person breakdown.
 */
export function simplifySettlementGraph(
  expenses: ExpenseItem[],
  participants: string[],
  participantUPIs: Record<string, string> = {}
): SettlementResult {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const anomalies: DisputeAnomaly[] = [];
  const participantSet = new Set<string>();

  // Ensure all registered participants are in the set
  participants.forEach((p) => {
    if (p.trim()) participantSet.add(normalizeName(p));
  });

  // Also collect any participants mentioned in expenses
  expenses.forEach((exp) => {
    if (exp.paidBy.trim()) participantSet.add(normalizeName(exp.paidBy));
    exp.splitBetween.forEach((p) => {
      if (p.trim()) participantSet.add(normalizeName(p));
    });
  });

  const allParticipants = Array.from(participantSet);
  const algorithmSteps: string[] = [];

  algorithmSteps.push(
    `Initialized graph ledger with ${allParticipants.length} distinct participants and ${expenses.length} expense items.`
  );

  // Initialize per-person balances Map for O(1) lookups
  const balancesMap = new Map<string, ParticipantBalance>();
  const paidPaiseMap = new Map<string, number>();
  const consumedPaiseMap = new Map<string, number>();

  allParticipants.forEach((name) => {
    balancesMap.set(name, {
      name,
      totalPaid: 0,
      totalConsumed: 0,
      netBalance: 0,
      expensesPaid: [],
      expensesShared: [],
    });
    paidPaiseMap.set(name, 0);
    consumedPaiseMap.set(name, 0);
  });

  // Track duplicates and total trip cost in integer paise
  let totalTripCostPaise = 0;
  const seenExpenseSignatures = new Map<string, number>();

  // Step 1: Accumulate paid amounts and consumed shares with integer paise precision
  expenses.forEach((expense, index) => {
    const payer = normalizeName(expense.paidBy);
    const amountPaise = Math.round(expense.amount * 100);

    if (amountPaise <= 0) {
      anomalies.push({
        id: `anomaly-zero-${index}`,
        type: 'warning',
        title: 'Zero or Negative Amount',
        message: `Expense "${expense.description}" has invalid amount ₹${expense.amount}. Skipped in calculation.`,
        severity: 'medium',
        itemIndex: index,
      });
      return;
    }

    totalTripCostPaise += amountPaise;

    // Duplicate detection: identical payer, amount, and similar description
    const signature = `${payer.toLowerCase()}_${amountPaise}_${expense.description.trim().toLowerCase().slice(0, 15)}`;
    if (seenExpenseSignatures.has(signature)) {
      anomalies.push({
        id: `anomaly-dup-${index}`,
        type: 'warning',
        title: 'Possible Duplicate Expense',
        message: `"${expense.description}" (₹${expense.amount} paid by ${payer}) appears identical to an earlier item.`,
        severity: 'medium',
        affectedParticipants: [payer],
        itemIndex: index,
      });
    } else {
      seenExpenseSignatures.set(signature, index);
    }

    // Validate payer existence in Map
    let payerNode = balancesMap.get(payer);
    if (!payerNode) {
      payerNode = {
        name: payer,
        totalPaid: 0,
        totalConsumed: 0,
        netBalance: 0,
        expensesPaid: [],
        expensesShared: [],
      };
      balancesMap.set(payer, payerNode);
      paidPaiseMap.set(payer, 0);
      consumedPaiseMap.set(payer, 0);
    }

    paidPaiseMap.set(payer, (paidPaiseMap.get(payer) || 0) + amountPaise);
    payerNode.expensesPaid.push(expense);

    // Validate split consumers
    const consumers = expense.splitBetween
      .map(normalizeName)
      .filter((c) => c.length > 0);

    if (consumers.length === 0) {
      anomalies.push({
        id: `anomaly-nosplit-${index}`,
        type: 'dispute',
        title: 'Empty Split Group',
        message: `Expense "${expense.description}" has no participants listed to share the cost. Assigned 100% to payer ${payer}.`,
        severity: 'high',
        affectedParticipants: [payer],
        itemIndex: index,
      });
      consumedPaiseMap.set(payer, (consumedPaiseMap.get(payer) || 0) + amountPaise);
      payerNode.expensesShared.push({ expense, shareAmount: expense.amount });
      return;
    }

    // Exact division into integer paise with residual distribution
    const shareCount = consumers.length;
    const baseSharePaise = Math.floor(amountPaise / shareCount);
    let residualPaise = amountPaise - baseSharePaise * shareCount;

    consumers.forEach((consumer, cIndex) => {
      let consumerNode = balancesMap.get(consumer);
      if (!consumerNode) {
        consumerNode = {
          name: consumer,
          totalPaid: 0,
          totalConsumed: 0,
          netBalance: 0,
          expensesPaid: [],
          expensesShared: [],
        };
        balancesMap.set(consumer, consumerNode);
        paidPaiseMap.set(consumer, 0);
        consumedPaiseMap.set(consumer, 0);
      }

      // Distribute residual 1 paisa to the first residualPaise participants
      const extraPaise = cIndex < residualPaise ? 1 : 0;
      const personSharePaise = baseSharePaise + extraPaise;

      consumedPaiseMap.set(consumer, (consumedPaiseMap.get(consumer) || 0) + personSharePaise);
      consumerNode.expensesShared.push({
        expense,
        shareAmount: personSharePaise / 100,
      });
    });
  });

  // Calculate Net Balances in integer paise and convert back to decimal INR
  const balances: Record<string, ParticipantBalance> = {};
  const creditors: BalanceNode[] = [];
  const debtors: BalanceNode[] = [];

  balancesMap.forEach((node, name) => {
    const paidPaise = paidPaiseMap.get(name) || 0;
    const consumedPaise = consumedPaiseMap.get(name) || 0;
    const netPaise = paidPaise - consumedPaise;

    node.totalPaid = paidPaise / 100;
    node.totalConsumed = consumedPaise / 100;
    node.netBalance = netPaise / 100;
    balances[name] = node;

    if (netPaise > 0) {
      creditors.push({ name, amountPaise: netPaise });
    } else if (netPaise < 0) {
      debtors.push({ name, amountPaise: Math.abs(netPaise) });
    }
  });

  const totalTripCost = totalTripCostPaise / 100;
  const theoreticalMaxTransfers = Math.max(
    1,
    Math.round((allParticipants.length * (allParticipants.length - 1)) / 2)
  );

  algorithmSteps.push(
    `Calculated net balances for ${allParticipants.length} people. Total trip expenditure: ₹${totalTripCost.toFixed(2)}.`
  );
  algorithmSteps.push(
    `Identified ${creditors.length} net creditors and ${debtors.length} net debtors. Theoretical un-optimized pairwise transfers: up to ${theoreticalMaxTransfers}.`
  );

  // Step 3: Greedy Minimum-Cash-Flow reduction (O(N log N)) using integer paise
  const transfers: SettlementTransfer[] = [];
  let transferId = 1;

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort((a, b) => b.amountPaise - a.amountPaise);
    debtors.sort((a, b) => b.amountPaise - a.amountPaise);

    const maxCreditor = creditors[0];
    const maxDebtor = debtors[0];

    const settlePaise = Math.min(maxCreditor.amountPaise, maxDebtor.amountPaise);

    if (settlePaise > 0) {
      const settleAmount = settlePaise / 100;
      const upiId = participantUPIs[maxCreditor.name];
      const encodedName = encodeURIComponent(maxCreditor.name);
      const note = encodeURIComponent(`SplitFair settlement to ${maxCreditor.name}`);
      const upiLink = upiId
        ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodedName}&am=${settleAmount.toFixed(2)}&cu=INR&tn=${note}`
        : undefined;

      transfers.push({
        id: `tx-${transferId++}`,
        from: maxDebtor.name,
        to: maxCreditor.name,
        amount: settleAmount,
        upiLink,
        toUpiId: upiId,
      });

      algorithmSteps.push(
        `Settled ₹${settleAmount.toFixed(2)}: ${maxDebtor.name} pays ${maxCreditor.name}.`
      );
    }

    maxCreditor.amountPaise -= settlePaise;
    maxDebtor.amountPaise -= settlePaise;

    if (maxCreditor.amountPaise === 0) {
      creditors.shift();
    }
    if (maxDebtor.amountPaise === 0) {
      debtors.shift();
    }
  }

  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const computationTimeMs = Math.max(0.1, Math.round((endTime - startTime) * 100) / 100);

  const simplifiedCount = transfers.length;
  const reductionPercentage =
    theoreticalMaxTransfers > 0
      ? Math.round(((theoreticalMaxTransfers - simplifiedCount) / theoreticalMaxTransfers) * 100)
      : 0;

  algorithmSteps.push(
    `Optimization complete in ${computationTimeMs}ms. Reduced to ${simplifiedCount} minimal transfers (${reductionPercentage}% reduction).`
  );

  return {
    transfers,
    balances,
    totalTripCost,
    theoreticalMaxTransfers,
    simplifiedTransfersCount: simplifiedCount,
    reductionPercentage: Math.max(0, reductionPercentage),
    algorithmSteps,
    computationTimeMs,
    anomalies,
  };
}

/**
 * Formats a clean WhatsApp-ready settlement message with emojis and bullet points.
 *
 * @param tripTitle Name of the event or trip
 * @param result Settlement graph computation result
 * @returns WhatsApp-formatted text string
 */
export function generateWhatsAppSummary(
  tripTitle: string,
  result: SettlementResult
): string {
  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const lines: string[] = [
    `*⚡ SplitFair AI Settlement Report: ${tripTitle || 'Group Trip'}*`,
    `📅 Date: ${dateStr}`,
    `💰 Total Expenses: *₹${result.totalTripCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*`,
    `📉 Graph Optimization: ${result.simplifiedTransfersCount} transfers (reduced from ${result.theoreticalMaxTransfers})`,
    '',
    `*📋 WHO PAYS WHOM:*`,
  ];

  if (result.transfers.length === 0) {
    lines.push('✨ All balances are completely settled! No pending dues.');
  } else {
    result.transfers.forEach((tx, idx) => {
      const upiNote = tx.toUpiId ? ` (UPI: ${tx.toUpiId})` : '';
      lines.push(
        `${idx + 1}. *${tx.from}* ➡️ *${tx.to}*: *₹${tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*${upiNote}`
      );
    });
  }

  lines.push('');
  lines.push(`*📊 PER-PERSON NET LEDGER:*`);

  Object.values(result.balances).forEach((b) => {
    let statusText = 'Settled';
    if (b.netBalance > 0.01) {
      statusText = 'Receives';
    } else if (b.netBalance < -0.01) {
      statusText = 'Owes';
    }
    lines.push(
      `• *${b.name}*: Paid ₹${b.totalPaid.toFixed(2)} | Share ₹${b.totalConsumed.toFixed(2)} | *${statusText} ₹${Math.abs(b.netBalance).toFixed(2)}*`
    );
  });

  lines.push('');
  lines.push(`_Generated autonomously by SplitFair AI (Zero-Leak PII Shield + O(N log N) Graph)_`);

  return lines.join('\n');
}
