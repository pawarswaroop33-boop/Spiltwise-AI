/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DisputeAnomaly,
  ExpenseCategory,
  ExpenseItem,
  ParsedExpenseGroup,
  PiiRedactionResult,
  PipelineTrace,
  SettlementResult,
} from '../types/expense.ts';
import {
  correlateParticipantUPIs,
  restorePII,
  sanitizePII,
} from '../utils/piiSanitizer.ts';
import { parseExpensesLocally } from '../utils/localFallbackParser.ts';
import { simplifySettlementGraph } from '../utils/settlementGraph.ts';

/**
 * Complete result produced by the 4-stage autonomous SplitFair pipeline.
 */
export interface PipelineExecutionResult {
  piiResult: PiiRedactionResult;
  parsedGroup: ParsedExpenseGroup;
  settlementResult: SettlementResult;
  participantUPIs: Record<string, string>;
  traceSteps: PipelineTrace[];
  totalLatencyMs: number;
  arithmeticVerified: boolean;
}

/**
 * Optional configuration overrides for pipeline execution (used in tests and timeouts).
 */
export interface PipelineOptions {
  timeoutMs?: number;
  endpoint?: string;
}

/**
 * Callback invoked as each pipeline stage transitions state.
 */
export type TraceUpdateCallback = (steps: PipelineTrace[]) => void;

const VALID_CATEGORIES: ReadonlySet<ExpenseCategory> = new Set([
  'Food',
  'Stay',
  'Travel',
  'Groceries',
  'Utilities',
  'Entertainment',
  'Other',
]);

/**
 * Runtime type guard & sanitizer validating an untrusted raw expense item from the API.
 * Returns null if the item is malformed or contains non-positive/NaN monetary amounts.
 *
 * @param rawItem Unknown JSON object returned by the server endpoint
 * @param index Item index for deterministic fallback ID generation
 * @param fallbackParticipants Default group participants when splitBetween is omitted
 * @returns Validated ExpenseItem or null if invalid
 */
export function validateExpenseItem(
  rawItem: unknown,
  index: number,
  fallbackParticipants: string[]
): ExpenseItem | null {
  if (!rawItem || typeof rawItem !== 'object') return null;

  const item = rawItem as Record<string, unknown>;
  const amountVal =
    typeof item.amount === 'number'
      ? item.amount
      : parseFloat(String(item.amount ?? 'NaN'));

  if (!Number.isFinite(amountVal) || amountVal <= 0) {
    return null;
  }

  const paidBy = typeof item.paidBy === 'string' ? item.paidBy.trim() : '';
  if (!paidBy) {
    return null;
  }

  const description =
    typeof item.description === 'string' && item.description.trim().length > 0
      ? item.description.trim()
      : `Expense ${index + 1}`;

  const rawCategory = typeof item.category === 'string' ? item.category : 'Other';
  const category: ExpenseCategory = VALID_CATEGORIES.has(rawCategory as ExpenseCategory)
    ? (rawCategory as ExpenseCategory)
    : 'Other';

  const rawSplit = Array.isArray(item.splitBetween)
    ? item.splitBetween
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        .map((entry) => entry.trim())
    : [];

  const splitBetween = rawSplit.length > 0 ? rawSplit : [...fallbackParticipants];

  return {
    id:
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim()
        : `exp-${index + 1}`,
    description,
    amount: Math.round(amountVal * 100) / 100,
    paidBy,
    splitBetween,
    category,
    notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
    appliedRules: Array.isArray(item.appliedRules)
      ? item.appliedRules.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
      : undefined,
  };
}

/**
 * Runtime validator for structured API payloads returned from POST /api/parse-expenses.
 *
 * @param payload Unknown parsed JSON payload
 * @param sanitizedText Sanitized input notes for metadata preservation
 * @param fallbackLatencyMs Measured client-side latency fallback
 * @returns Validated ParsedExpenseGroup or null if payload violates schema
 */
export function validateParsedPayload(
  payload: unknown,
  sanitizedText: string,
  fallbackLatencyMs: number
): ParsedExpenseGroup | null {
  if (!payload || typeof payload !== 'object') return null;

  const data = payload as Record<string, unknown>;
  if (data.fallbackRequired === true || data.success !== true) {
    return null;
  }

  const participants = Array.isArray(data.participants)
    ? data.participants
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim())
    : [];

  const rawExpenses = Array.isArray(data.expenses) ? data.expenses : [];
  const expenses: ExpenseItem[] = [];

  rawExpenses.forEach((rawItem, idx) => {
    const validated = validateExpenseItem(rawItem, idx, participants);
    if (validated) {
      expenses.push(validated);
    }
  });

  if (expenses.length === 0) {
    return null;
  }

  const anomalies: DisputeAnomaly[] = Array.isArray(data.anomalies)
    ? data.anomalies.filter(
        (a): a is DisputeAnomaly =>
          Boolean(a) &&
          typeof a === 'object' &&
          typeof (a as Record<string, unknown>).title === 'string' &&
          typeof (a as Record<string, unknown>).message === 'string'
      )
    : [];

  return {
    title:
      typeof data.title === 'string' && data.title.trim().length > 0
        ? data.title.trim()
        : 'Group Expenses',
    currency: 'INR',
    participants,
    expenses,
    anomalies,
    rawNotes: sanitizedText,
    parsedAt:
      typeof data.parsedAt === 'string' ? data.parsedAt : new Date().toISOString(),
    engineMode: 'gemini',
    parsingLatencyMs:
      typeof data.parsingLatencyMs === 'number' && Number.isFinite(data.parsingLatencyMs)
        ? data.parsingLatencyMs
        : fallbackLatencyMs,
  };
}

/**
 * Self-verifies the core accounting invariant in integer paise:
 *   ∑ totalPaid === ∑ totalConsumed (fairShare)  AND  ∑ netBalance === 0
 *
 * @param result Computed SettlementResult from Stage 3 graph engine
 * @returns True if all accounts reconcile with zero paise drift
 */
export function verifySettlementInvariant(result: SettlementResult): boolean {
  let totalPaidPaise = 0;
  let totalConsumedPaise = 0;
  let netSumPaise = 0;

  for (const audit of Object.values(result.balances)) {
    const paid = Math.round(audit.totalPaid * 100);
    const consumed = Math.round(audit.totalConsumed * 100);
    const net = Math.round(audit.netBalance * 100);
    totalPaidPaise += paid;
    totalConsumedPaise += consumed;
    netSumPaise += net;
  }

  return totalPaidPaise === totalConsumedPaise && netSumPaise === 0;
}

/**
 * Autonomous 4-stage SplitFair client orchestrator:
 * 1. Local Zero-Leak PII Firewall & XSS Sanitizer (browser memory only)
 * 2. Server-side Gemini Expense & Rule Agent with AbortController timeout & runtime schema validation,
 *    automatically falling back to the deterministic local parser on timeout, offline, or invalid output
 * 3. Integer-paise O(N log N) Minimum-Cash-Flow Graph Settlement Engine
 * 4. Arithmetic Self-Verification (∑ paid === ∑ fairShare) & local PII token rehydration
 *
 * @param rawInput Raw group notes, WhatsApp chats, or itemized bills
 * @param onTraceUpdate Optional listener invoked after each stage transition
 * @param options Optional timeout and endpoint overrides
 * @returns Complete audited pipeline execution result
 */
export async function runAutonomousPipeline(
  rawInput: string,
  onTraceUpdate?: TraceUpdateCallback,
  options: PipelineOptions = {}
): Promise<PipelineExecutionResult> {
  const timeoutMs = options.timeoutMs ?? 10000;
  const endpoint = options.endpoint ?? '/api/parse-expenses';
  const pipelineStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const traceSteps: PipelineTrace[] = [
    {
      step: 1,
      name: 'Local Zero-Leak PII Firewall',
      status: 'in_progress',
      latencyMs: 0,
      details: 'Stripping HTML payloads and masking Indian UPIs, phones, emails, and UTRs locally...',
    },
    {
      step: 2,
      name: 'Autonomous Expense & Rule Agent',
      status: 'pending',
      latencyMs: 0,
      details: 'Awaiting local PII sanitization pass...',
    },
    {
      step: 3,
      name: 'Minimum-Cash-Flow Graph Simplifier',
      status: 'pending',
      latencyMs: 0,
      details: 'Awaiting validated expense items and rules...',
    },
    {
      step: 4,
      name: 'Arithmetic Self-Verification & Rehydration',
      status: 'pending',
      latencyMs: 0,
      details: 'Awaiting integer-paise net balance computation...',
    },
  ];

  const updateTrace = (
    stepIdx: number,
    status: PipelineTrace['status'],
    latencyMs: number,
    details: string
  ): void => {
    traceSteps[stepIdx].status = status;
    traceSteps[stepIdx].latencyMs = latencyMs;
    traceSteps[stepIdx].details = details;
    if (onTraceUpdate) {
      onTraceUpdate([...traceSteps]);
    }
  };

  // Stage 1: Local Zero-Leak PII Firewall & XSS Sanitizer
  const piiStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const piiResult = sanitizePII(rawInput);
  const piiLatency = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - piiStart)
  );

  updateTrace(
    0,
    'completed',
    piiLatency,
    `Masked ${piiResult.totalDetected} sensitive entities locally (${piiResult.detectionCounts.UPI} UPIs, ${piiResult.detectionCounts.PHONE} phones, ${piiResult.detectionCounts.UTR + piiResult.detectionCounts.BANK} UTR/bank refs).`
  );

  // Stage 2: Autonomous Expense & Rule Parsing with AbortController timeout & fallback
  updateTrace(1, 'in_progress', 0, 'Extracting structured bills and conditional split rules...');
  const stage2Start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let parsedGroup: ParsedExpenseGroup | null = null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: piiResult.sanitizedText }),
      signal: controller.signal,
    });

    if (response.ok) {
      const jsonPayload: unknown = await response.json();
      const measuredLatency = Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - stage2Start)
      );
      parsedGroup = validateParsedPayload(
        jsonPayload,
        piiResult.sanitizedText,
        measuredLatency
      );
    }
  } catch (_networkOrAbortError) {
    parsedGroup = null;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!parsedGroup) {
    const localParsed = parseExpensesLocally(piiResult.sanitizedText);
    parsedGroup = {
      ...localParsed,
      engineMode: 'local_fallback',
    };
  }

  const stage2Latency = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - stage2Start)
  );

  updateTrace(
    1,
    'completed',
    stage2Latency,
    `Extracted ${parsedGroup.expenses.length} expenses across ${parsedGroup.participants.length} members (${parsedGroup.engineMode === 'gemini' ? 'Server AI Agent' : 'Local Deterministic Fallback'}).`
  );

  // Correlate participant UPI VPAs strictly in browser memory
  const participantUPIs = correlateParticipantUPIs(
    rawInput,
    parsedGroup.participants,
    piiResult.tokenMap
  );

  // Stage 3: Integer-Paise O(N log N) Minimum-Cash-Flow Graph Settlement
  updateTrace(2, 'in_progress', 0, 'Running O(N log N) integer-paise graph simplification...');
  const stage3Start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const settlementResult = simplifySettlementGraph(
    parsedGroup.expenses,
    parsedGroup.participants,
    participantUPIs
  );

  const stage3Latency = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - stage3Start)
  );

  updateTrace(
    2,
    'completed',
    stage3Latency,
    `Reduced ${settlementResult.theoreticalMaxTransfers} pairwise transfers to ${settlementResult.simplifiedTransfersCount} optimal bilateral transfers (${settlementResult.reductionPercentage}% reduction).`
  );

  // Stage 4: Arithmetic Self-Verification & Local Token Rehydration
  updateTrace(3, 'in_progress', 0, 'Verifying zero-sum paise invariant and rehydrating local tokens...');
  const stage4Start = typeof performance !== 'undefined' ? performance.now() : Date.now();

  settlementResult.anomalies = [...parsedGroup.anomalies, ...settlementResult.anomalies];

  settlementResult.transfers.forEach((tx) => {
    tx.from = restorePII(tx.from, piiResult.tokenMap);
    tx.to = restorePII(tx.to, piiResult.tokenMap);
  });

  const arithmeticVerified = verifySettlementInvariant(settlementResult);

  const stage4Latency = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - stage4Start)
  );

  updateTrace(
    3,
    'completed',
    stage4Latency,
    arithmeticVerified
      ? `Verified ∑ paid === ∑ fairShare across ${Object.keys(settlementResult.balances).length} accounts with 0.00 paise residual.`
      : 'Completed balance audit with residual adjustment flag.'
  );

  const totalLatencyMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - pipelineStart)
  );

  return {
    piiResult,
    parsedGroup,
    settlementResult,
    participantUPIs,
    traceSteps,
    totalLatencyMs,
    arithmeticVerified,
  };
}
