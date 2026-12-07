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
 * Normalizes participant name for consistent lookup.
 *
 * @param name Raw participant string
 * @returns Trimmed string
 */
export function normalizeName(name: string): string {
  return name.trim();
}

interface BalanceNode {
  name: string;
  amountPaise: number;
}

interface LedgerAccumulator {
  balancesMap: Map<string, ParticipantBalance>;
  paidPaiseMap: Map<string, number>;
  consumedPaiseMap: Map<string, number>;
  seenSignatures: Map<string, number>;
  anomalies: DisputeAnomaly[];
  totalTripCostPaise: number;
}

/**
 * Collects distinct normalized participant names from master roster and expense items.
 *
 * @param expenses Expense item list
 * @param participants Master participant roster
 * @returns Deduplicated array of participant names
 */
function collectAllParticipants(
  expenses: ExpenseItem[],
  participants: string[]
): string[] {
  const set = new Set<string>();
  for (const p of participants) {
    if (p.trim()) set.add(normalizeName(p));
  }
  for (const exp of expenses) {
    if (exp.paidBy.trim()) set.add(normalizeName(exp.paidBy));
    for (const member of exp.splitBetween) {
      if (member.trim()) set.add(normalizeName(member));
    }
  }
  return Array.from(set);
}

/**
 * Ensures a participant entry exists in all ledger maps.
 *
 * @param name Normalized participant name
 * @param ledger Mutable ledger accumulator
 * @returns ParticipantBalance record
 */
function ensureParticipant(
  name: string,
  ledger: LedgerAccumulator
): ParticipantBalance {
  const existing = ledger.balancesMap.get(name);
  if (existing) return existing;

  const node: ParticipantBalance = {
    name,
    totalPaid: 0,
    totalConsumed: 0,
    netBalance: 0,
    expensesPaid: [],
    expensesShared: [],
  };
  ledger.balancesMap.set(name, node);
  ledger.paidPaiseMap.set(name, 0);
  ledger.consumedPaiseMap.set(name, 0);
  return node;
}

/**
 * Initializes Map-based integer-paise ledger structures for O(1) lookups.
 *
 * @param allParticipants Deduplicated participant names
 * @returns Initialized LedgerAccumulator
 */
function initializeLedger(allParticipants: string[]): LedgerAccumulator {
  const ledger: LedgerAccumulator = {
    balancesMap: new Map<string, ParticipantBalance>(),
    paidPaiseMap: new Map<string, number>(),
    consumedPaiseMap: new Map<string, number>(),
    seenSignatures: new Map<string, number>(),
    anomalies: [],
    totalTripCostPaise: 0,
  };

  for (const name of allParticipants) {
    ensureParticipant(name, ledger);
  }
  return ledger;
}

/**
 * Checks and flags potential duplicate expense items by signature.
 *
 * @param expense Expense item
 * @param payer Normalized payer name
 * @param amountPaise Integer paise amount
 * @param index Item index
 * @param ledger Mutable ledger accumulator
 */
function checkDuplicateExpense(
  expense: ExpenseItem,
  payer: string,
  amountPaise: number,
  index: number,
  ledger: LedgerAccumulator
): void {
  const sig = `${payer.toLowerCase()}_${amountPaise}_${expense.description.trim().toLowerCase().slice(0, 15)}`;
  if (ledger.seenSignatures.has(sig)) {
    ledger.anomalies.push({
      id: `anomaly-dup-${index}`,
      type: 'warning',
      title: 'Possible Duplicate Expense',
      message: `"${expense.description}" (₹${expense.amount} paid by ${payer}) appears identical to an earlier item.`,
      severity: 'medium',
      affectedParticipants: [payer],
      itemIndex: index,
    });
  } else {
    ledger.seenSignatures.set(sig, index);
  }
}

/**
 * Splits an integer-paise amount equally across consumers, distributing residual paise deterministically.
 *
 * @param consumers Non-empty consumer names
 * @param amountPaise Total item cost in integer paise
 * @param expense Source expense item
 * @param ledger Mutable ledger accumulator
 */
function distributeSharePaise(
  consumers: string[],
  amountPaise: number,
  expense: ExpenseItem,
  ledger: LedgerAccumulator
): void {
  const baseSharePaise = Math.floor(amountPaise / consumers.length);
  const residualPaise = amountPaise - baseSharePaise * consumers.length;

  consumers.forEach((consumer, idx) => {
    const consumerNode = ensureParticipant(consumer, ledger);
    const personSharePaise = baseSharePaise + (idx < residualPaise ? 1 : 0);
    const current = ledger.consumedPaiseMap.get(consumer) ?? 0;

    ledger.consumedPaiseMap.set(consumer, current + personSharePaise);
    consumerNode.expensesShared.push({
      expense,
      shareAmount: personSharePaise / 100,
    });
  });
}

/**
 * Accumulates a single expense item into the integer-paise ledger.
 *
 * @param expense Expense item
 * @param index Item index
 * @param ledger Mutable ledger accumulator
 */
function accumulateExpense(
  expense: ExpenseItem,
  index: number,
  ledger: LedgerAccumulator
): void {
  const payer = normalizeName(expense.paidBy);
  const amountPaise = Math.round(expense.amount * 100);

  if (amountPaise <= 0) {
    ledger.anomalies.push({
      id: `anomaly-zero-${index}`,
      type: 'warning',
      title: 'Zero or Negative Amount',
      message: `Expense "${expense.description}" has invalid amount ₹${expense.amount}. Skipped in calculation.`,
      severity: 'medium',
      itemIndex: index,
    });
    return;
  }

  ledger.totalTripCostPaise += amountPaise;
  checkDuplicateExpense(expense, payer, amountPaise, index, ledger);

  const payerNode = ensureParticipant(payer, ledger);
  ledger.paidPaiseMap.set(payer, (ledger.paidPaiseMap.get(payer) ?? 0) + amountPaise);
  payerNode.expensesPaid.push(expense);

  const consumers = expense.splitBetween.map(normalizeName).filter((c) => c.length > 0);
  if (consumers.length === 0) {
    ledger.anomalies.push({
      id: `anomaly-nosplit-${index}`,
      type: 'dispute',
      title: 'Empty Split Group',
      message: `Expense "${expense.description}" has no participants listed to share the cost. Assigned 100% to payer ${payer}.`,
      severity: 'high',
      affectedParticipants: [payer],
      itemIndex: index,
    });
    ledger.consumedPaiseMap.set(payer, (ledger.consumedPaiseMap.get(payer) ?? 0) + amountPaise);
    payerNode.expensesShared.push({ expense, shareAmount: expense.amount });
    return;
  }

  distributeSharePaise(consumers, amountPaise, expense, ledger);
}

/**
 * Finalizes per-person balances and partitions non-zero accounts into creditors and debtors.
 *
 * @param ledger Accumulated integer-paise ledger
 * @returns Record of ParticipantBalance plus creditor and debtor arrays
 */
function partitionNetBalances(ledger: LedgerAccumulator): {
  balances: Record<string, ParticipantBalance>;
  creditors: BalanceNode[];
  debtors: BalanceNode[];
} {
  const balances: Record<string, ParticipantBalance> = {};
  const creditors: BalanceNode[] = [];
  const debtors: BalanceNode[] = [];

  ledger.balancesMap.forEach((node, name) => {
    const paidPaise = ledger.paidPaiseMap.get(name) ?? 0;
    const consumedPaise = ledger.consumedPaiseMap.get(name) ?? 0;
    const netPaise = paidPaise - consumedPaise;

    node.totalPaid = paidPaise / 100;
    node.totalConsumed = consumedPaise / 100;
    node.netBalance = netPaise / 100;
    balances[name] = node;

    if (netPaise > 0) creditors.push({ name, amountPaise: netPaise });
    else if (netPaise < 0) debtors.push({ name, amountPaise: Math.abs(netPaise) });
  });

  return { balances, creditors, debtors };
}

/**
 * Creates a single bilateral SettlementTransfer with an optional safe UPI deep link.
 *
 * @param id Transfer identifier
 * @param from Debtor name
 * @param to Creditor name
 * @param settlePaise Transfer amount in integer paise
 * @param upiId Optional creditor UPI VPA
 * @returns SettlementTransfer object
 */
function createTransferRecord(
  id: string,
  from: string,
  to: string,
  settlePaise: number,
  upiId?: string
): SettlementTransfer {
  const amount = settlePaise / 100;
  const note = encodeURIComponent(`SplitFair settlement to ${to}`);
  const upiLink = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(to)}&am=${amount.toFixed(2)}&cu=INR&tn=${note}`
    : undefined;

  return { id, from, to, amount, upiLink, toUpiId: upiId };
}

/**
 * Generic binary max-heap providing O(log N) push/pop operations
 * for true O(N log N) Minimum-Cash-Flow greedy matching.
 */
class BinaryMaxHeap<T> {
  private readonly items: T[] = [];
  private readonly getScore: (item: T) => number;

  constructor(initialItems: T[], getScore: (item: T) => number) {
    this.getScore = getScore;
    for (const item of initialItems) {
      this.push(item);
    }
  }

  get size(): number {
    return this.items.length;
  }

  push(item: T): void {
    this.items.push(item);
    this.siftUp(this.items.length - 1);
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last !== undefined) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.getScore(this.items[idx]) <= this.getScore(this.items[parent])) break;
      this.swap(idx, parent);
      idx = parent;
    }
  }

  private siftDown(index: number): void {
    let idx = index;
    const len = this.items.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let largest = idx;

      if (left < len && this.getScore(this.items[left]) > this.getScore(this.items[largest])) {
        largest = left;
      }
      if (right < len && this.getScore(this.items[right]) > this.getScore(this.items[largest])) {
        largest = right;
      }
      if (largest === idx) break;
      this.swap(idx, largest);
      idx = largest;
    }
  }

  private swap(a: number, b: number): void {
    const tmp = this.items[a];
    this.items[a] = this.items[b];
    this.items[b] = tmp;
  }
}

/**
 * Runs the O(N log N) greedy Minimum-Cash-Flow settlement loop over integer paise
 * using dual binary max-heaps for creditor and debtor matching.
 *
 * @param creditors Positive-balance nodes
 * @param debtors Negative-balance nodes
 * @param participantUPIs Optional UPI map
 * @param algorithmSteps Trace log accumulator
 * @returns Optimal bilateral transfers (at most N - 1)
 */
function solveGreedyTransfers(
  creditors: BalanceNode[],
  debtors: BalanceNode[],
  participantUPIs: Record<string, string>,
  algorithmSteps: string[]
): SettlementTransfer[] {
  const creditorHeap = new BinaryMaxHeap<BalanceNode>(creditors, (n) => n.amountPaise);
  const debtorHeap = new BinaryMaxHeap<BalanceNode>(debtors, (n) => n.amountPaise);
  const transfers: SettlementTransfer[] = [];
  let transferId = 1;

  while (creditorHeap.size > 0 && debtorHeap.size > 0) {
    const maxCreditor = creditorHeap.pop();
    const maxDebtor = debtorHeap.pop();
    if (!maxCreditor || !maxDebtor) break;

    const settlePaise = Math.min(maxCreditor.amountPaise, maxDebtor.amountPaise);
    if (settlePaise > 0) {
      const tx = createTransferRecord(
        `tx-${transferId++}`,
        maxDebtor.name,
        maxCreditor.name,
        settlePaise,
        participantUPIs[maxCreditor.name]
      );
      transfers.push(tx);
      algorithmSteps.push(`Settled ₹${tx.amount.toFixed(2)}: ${tx.from} pays ${tx.to}.`);
    }

    const remainingCreditor = maxCreditor.amountPaise - settlePaise;
    const remainingDebtor = maxDebtor.amountPaise - settlePaise;
    if (remainingCreditor > 0) {
      creditorHeap.push({ name: maxCreditor.name, amountPaise: remainingCreditor });
    }
    if (remainingDebtor > 0) {
      debtorHeap.push({ name: maxDebtor.name, amountPaise: remainingDebtor });
    }
  }

  return transfers;
}

/**
 * Stage 3 — Minimum-Cash-Flow Graph Settlement Engine.
 * Complexity: O(E * K + N log N) time, O(N) space, integer-paise arithmetic.
 *
 * @param expenses List of parsed and validated expense items
 * @param participants Master list of group participants
 * @param participantUPIs Optional map of participant names to UPI IDs
 * @returns Fully audited settlement result with minimal transfers and per-person breakdown
 */
export function simplifySettlementGraph(
  expenses: ExpenseItem[],
  participants: string[],
  participantUPIs: Record<string, string> = {}
): SettlementResult {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const allParticipants = collectAllParticipants(expenses, participants);
  const ledger = initializeLedger(allParticipants);

  expenses.forEach((exp, idx) => accumulateExpense(exp, idx, ledger));
  const { balances, creditors, debtors } = partitionNetBalances(ledger);

  const totalTripCost = ledger.totalTripCostPaise / 100;
  const theoreticalMaxTransfers = Math.max(
    1,
    Math.round((allParticipants.length * (allParticipants.length - 1)) / 2)
  );

  const algorithmSteps: string[] = [
    `Initialized graph ledger with ${allParticipants.length} distinct participants and ${expenses.length} expense items.`,
    `Calculated net balances for ${allParticipants.length} people. Total trip expenditure: ₹${totalTripCost.toFixed(2)}.`,
    `Identified ${creditors.length} net creditors and ${debtors.length} net debtors. Theoretical un-optimized pairwise transfers: up to ${theoreticalMaxTransfers}.`,
  ];

  const transfers = solveGreedyTransfers(creditors, debtors, participantUPIs, algorithmSteps);
  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const computationTimeMs = Math.max(0.1, Math.round((endTime - startTime) * 100) / 100);
  const reductionPercentage =
    theoreticalMaxTransfers > 0
      ? Math.round(((theoreticalMaxTransfers - transfers.length) / theoreticalMaxTransfers) * 100)
      : 0;

  algorithmSteps.push(
    `Optimization complete in ${computationTimeMs}ms. Reduced to ${transfers.length} minimal transfers (${reductionPercentage}% reduction).`
  );

  return {
    transfers,
    balances,
    totalTripCost,
    theoreticalMaxTransfers,
    simplifiedTransfersCount: transfers.length,
    reductionPercentage: Math.max(0, reductionPercentage),
    algorithmSteps,
    computationTimeMs,
    anomalies: ledger.anomalies,
  };
}

/**
 * Formats a single participant ledger line for the WhatsApp settlement report.
 *
 * @param audit Participant balance summary
 * @returns Formatted bullet line
 */
function formatLedgerLine(audit: ParticipantBalance): string {
  const statusText =
    audit.netBalance > 0.01 ? 'Receives' : audit.netBalance < -0.01 ? 'Owes' : 'Settled';
  return `• *${audit.name}*: Paid ₹${audit.totalPaid.toFixed(2)} | Share ₹${audit.totalConsumed.toFixed(2)} | *${statusText} ₹${Math.abs(audit.netBalance).toFixed(2)}*`;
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

  const transferLines =
    result.transfers.length === 0
      ? ['✨ All balances are completely settled! No pending dues.']
      : result.transfers.map((tx, idx) => {
          const upiNote = tx.toUpiId ? ` (UPI: ${tx.toUpiId})` : '';
          return `${idx + 1}. *${tx.from}* ➡️ *${tx.to}*: *₹${tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*${upiNote}`;
        });

  return [
    `*⚡ SplitFair AI Settlement Report: ${tripTitle || 'Group Trip'}*`,
    `📅 Date: ${dateStr}`,
    `💰 Total Expenses: *₹${result.totalTripCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*`,
    `📉 Graph Optimization: ${result.simplifiedTransfersCount} transfers (reduced from ${result.theoreticalMaxTransfers})`,
    '',
    `*📋 WHO PAYS WHOM:*`,
    ...transferLines,
    '',
    `*📊 PER-PERSON NET LEDGER:*`,
    ...Object.values(result.balances).map(formatLedgerLine),
    '',
    `_Generated autonomously by SplitFair AI (Zero-Leak PII Shield + O(N log N) Graph)_`,
  ].join('\n');
}
