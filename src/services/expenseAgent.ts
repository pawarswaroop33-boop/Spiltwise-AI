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
 * Parses and validates a strictly positive monetary amount.
 *
 * @param raw Unknown amount field
 * @returns Rounded positive INR number or null
 */
function parsePositiveAmount(raw: unknown): number | null {
  const val = typeof raw === 'number' ? raw : parseFloat(String(raw ?? 'NaN'));
  if (!Number.isFinite(val) || val <= 0) return null;
  return Math.round(val * 100) / 100;
}

/**
 * Filters an unknown value into an array of trimmed non-empty strings.
 *
 * @param raw Unknown array value
 * @returns Clean string array
 */
function sanitizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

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
  const amount = parsePositiveAmount(item.amount);
  const paidBy = typeof item.paidBy === 'string' ? item.paidBy.trim() : '';
  if (amount === null || !paidBy) return null;

  const rawCategory = typeof item.category === 'string' ? item.category : 'Other';
  const category = VALID_CATEGORIES.has(rawCategory as ExpenseCategory)
    ? (rawCategory as ExpenseCategory)
    : 'Other';
  const rawSplit = sanitizeStringList(item.splitBetween);
  const appliedRules = sanitizeStringList(item.appliedRules);

  return {
    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `exp-${index + 1}`,
    description:
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim()
        : `Expense ${index + 1}`,
    amount,
    paidBy,
    splitBetween: rawSplit.length > 0 ? rawSplit : [...fallbackParticipants],
    category,
    notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
    appliedRules: appliedRules.length > 0 ? appliedRules : undefined,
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
  if (data.fallbackRequired === true || data.success !== true) return null;

  const participants = sanitizeStringList(data.participants);
  const rawExpenses = Array.isArray(data.expenses) ? data.expenses : [];
  const expenses = rawExpenses
    .map((item, idx) => validateExpenseItem(item, idx, participants))
    .filter((item): item is ExpenseItem => item !== null);

  if (expenses.length === 0) return null;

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
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Group Expenses',
    currency: 'INR',
    participants,
    expenses,
    anomalies,
    rawNotes: sanitizedText,
    parsedAt: typeof data.parsedAt === 'string' ? data.parsedAt : new Date().toISOString(),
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
    totalPaidPaise += Math.round(audit.totalPaid * 100);
    totalConsumedPaise += Math.round(audit.totalConsumed * 100);
    netSumPaise += Math.round(audit.netBalance * 100);
  }

  return totalPaidPaise === totalConsumedPaise && netSumPaise === 0;
}

/**
 * Creates the initial 4-stage execution trace list.
 *
 * @returns Array of 4 PipelineTrace entries
 */
function createInitialTrace(): PipelineTrace[] {
  return [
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
}

/**
 * Measures elapsed milliseconds since a monotonic start timestamp.
 *
 * @param start Start timestamp
 * @returns Rounded latency >= 1ms
 */
function elapsedMs(start: number): number {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return Math.max(1, Math.round(now - start));
}

/**
 * Attempts server-side AI extraction with AbortController timeout, falling back locally on error.
 *
 * @param sanitizedText PII-masked expense text
 * @param endpoint API endpoint URL
 * @param timeoutMs Timeout threshold in milliseconds
 * @returns Validated ParsedExpenseGroup
 */
async function resolveParsedExpenses(
  sanitizedText: string,
  endpoint: string,
  timeoutMs: number
): Promise<ParsedExpenseGroup> {
  const stageStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText: sanitizedText }),
      signal: controller.signal,
    });

    if (response.ok) {
      const jsonPayload: unknown = await response.json();
      const validated = validateParsedPayload(jsonPayload, sanitizedText, elapsedMs(stageStart));
      if (validated) return validated;
    }
  } catch (_err) {
    // Fall through to deterministic local fallback
  } finally {
    clearTimeout(timeoutId);
  }

  return { ...parseExpensesLocally(sanitizedText), engineMode: 'local_fallback' };
}

/**
 * Updates a trace entry and invokes the optional trace progress callback.
 */
function updateTrace(
  traceSteps: PipelineTrace[],
  idx: number,
  status: PipelineTrace['status'],
  latencyMs: number,
  details: string,
  callback?: TraceUpdateCallback
): void {
  traceSteps[idx].status = status;
  traceSteps[idx].latencyMs = latencyMs;
  traceSteps[idx].details = details;
  if (callback) callback([...traceSteps]);
}

/**
 * Autonomous 4-stage SplitFair client orchestrator:
 * 1. Local Zero-Leak PII Firewall & XSS Sanitizer (browser memory only)
 * 2. Server-side Gemini Expense & Rule Agent with AbortController timeout & local fallback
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
  const pipelineStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const traceSteps = createInitialTrace();

  // Stage 1: Local Zero-Leak PII Firewall
  const piiStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const piiResult = sanitizePII(rawInput);
  updateTrace(
    traceSteps,
    0,
    'completed',
    elapsedMs(piiStart),
    `Masked ${piiResult.totalDetected} sensitive entities locally.`,
    onTraceUpdate
  );

  // Stage 2: Autonomous Expense & Rule Parsing
  updateTrace(traceSteps, 1, 'in_progress', 0, 'Extracting structured bills and rules...', onTraceUpdate);
  const s2Start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const parsedGroup = await resolveParsedExpenses(
    piiResult.sanitizedText,
    options.endpoint ?? '/api/parse-expenses',
    options.timeoutMs ?? 10000
  );
  updateTrace(
    traceSteps,
    1,
    'completed',
    elapsedMs(s2Start),
    `Extracted ${parsedGroup.expenses.length} expenses across ${parsedGroup.participants.length} members.`,
    onTraceUpdate
  );

  // Stage 3: Integer-Paise O(N log N) Graph Settlement
  const participantUPIs = correlateParticipantUPIs(rawInput, parsedGroup.participants, piiResult.tokenMap);
  const s3Start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const settlementResult = simplifySettlementGraph(parsedGroup.expenses, parsedGroup.participants, participantUPIs);
  updateTrace(
    traceSteps,
    2,
    'completed',
    elapsedMs(s3Start),
    `Reduced ${settlementResult.theoreticalMaxTransfers} transfers to ${settlementResult.simplifiedTransfersCount} optimal transfers.`,
    onTraceUpdate
  );

  // Stage 4: Self-Verification & Local Token Rehydration
  const s4Start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  settlementResult.anomalies = [...parsedGroup.anomalies, ...settlementResult.anomalies];
  settlementResult.transfers.forEach((tx) => {
    tx.from = restorePII(tx.from, piiResult.tokenMap);
    tx.to = restorePII(tx.to, piiResult.tokenMap);
  });
  const arithmeticVerified = verifySettlementInvariant(settlementResult);
  updateTrace(
    traceSteps,
    3,
    'completed',
    elapsedMs(s4Start),
    arithmeticVerified ? 'Verified ∑ paid === ∑ fairShare with 0.00 paise residual.' : 'Completed balance audit.',
    onTraceUpdate
  );

  return {
    piiResult,
    parsedGroup,
    settlementResult,
    participantUPIs,
    traceSteps,
    totalLatencyMs: elapsedMs(pipelineStart),
    arithmeticVerified,
  };
}
