/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PIISanitizationResult, PIIType, RedactedToken } from '../types/expense.ts';

/**
 * Common Indian UPI handle suffixes (Virtual Payment Addresses).
 * Matches popular PSP providers: GPay (okaxis, okhdfcbank, oksbi, okicici),
 * PhonePe (ybl, ibl, axl), Paytm (paytm), BHIM (upi), and major banks.
 */
const UPI_VPA_PROVIDERS = [
  'okaxis',
  'okhdfcbank',
  'okicici',
  'oksbi',
  'ybl',
  'ibl',
  'axl',
  'upi',
  'paytm',
  'apl',
  'barodampay',
  'postbank',
  'kotak',
  'icici',
  'sbi',
  'hdfcbank',
  'federal',
  'indus',
  'idbi',
  'pnb',
  'yesbank',
  'freecharge',
  'airtel',
  'jupiteraxis',
  'fi',
];

/**
 * Regex for matching Indian UPI IDs (e.g. arjun.kumar@okaxis, priya99@ybl, user@upi).
 */
const UPI_REGEX = new RegExp(
  `\\b[a-zA-Z0-9.\\-_]{2,64}@(?:${UPI_VPA_PROVIDERS.join('|')})\\b`,
  'gi'
);

/**
 * Regex for standard Email addresses (not already matched as Indian UPI VPA).
 */
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,8}\b/g;

/**
 * Regex for 10-digit Indian phone numbers with optional +91, 91, or 0 prefixes,
 * and optional space or hyphen separators.
 * Valid Indian mobile numbers begin with digits 6, 7, 8, or 9.
 */
const PHONE_REGEX = /(?:(?:\+91|91|0)[\s\-]?)?(?:[6-9]\d{4}[\s\-]?\d{5}|[6-9]\d{9})\b/g;

/**
 * Regex for Bank Account numbers, UTR transaction references, and IFSC codes.
 * e.g., "UTR: 328491829102", "Ref# 123456789012", "IFSC: HDFC0001234", "A/C: 123456789012"
 */
const UTR_REF_REGEX = /\b(?:UTR|Ref|IMPS|Txn|Transaction\s*(?:ID|No|#))[\s:#\-]*([0-9A-Za-z]{8,22})\b/gi;
const IFSC_REGEX = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const BANK_ACC_REGEX = /\b(?:A\/C|Account|Acc|Acct)[\s:#\-]*(\d{9,18})\b/gi;

/**
 * Stage 1: Zero-Leak Local PII Firewall.
 * Deterministically detects and redacts Indian UPI IDs, phone numbers,
 * bank/UTR references, and email addresses in browser memory BEFORE network transit.
 *
 * @param input Raw text provided by user (e.g., messy WhatsApp group notes, expense dumps)
 * @returns Sanitized text with reversible tokens ([UPI_1], [PHONE_1], etc.) and audit metadata.
 */
export function sanitizePII(input: string): PIISanitizationResult {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (!input || typeof input !== 'string') {
    return {
      sanitizedText: '',
      tokens: [],
      tokenMap: {},
      detectionCounts: { UPI: 0, PHONE: 0, EMAIL: 0, UTR: 0, BANK: 0 },
      totalDetected: 0,
      redactedInMs: 0,
    };
  }

  const tokens: RedactedToken[] = [];
  const tokenMap: Record<string, string> = {};
  const detectionCounts: Record<PIIType, number> = {
    UPI: 0,
    PHONE: 0,
    EMAIL: 0,
    UTR: 0,
    BANK: 0,
  };

  let workingText = input;

  // 1. Redact UTR and Bank references first to avoid false-positive phone matches on long numbers
  workingText = workingText.replace(UTR_REF_REGEX, (fullMatch, captureGroup, offset) => {
    detectionCounts.UTR += 1;
    const token = `[UTR_${detectionCounts.UTR}]`;
    const targetValue = captureGroup || fullMatch;
    tokens.push({
      token,
      original: targetValue.trim(),
      type: 'UTR',
      position: offset,
    });
    tokenMap[token] = targetValue.trim();
    return fullMatch.replace(targetValue, token);
  });

  workingText = workingText.replace(BANK_ACC_REGEX, (fullMatch, captureGroup, offset) => {
    detectionCounts.BANK += 1;
    const token = `[BANK_${detectionCounts.BANK}]`;
    const targetValue = captureGroup || fullMatch;
    tokens.push({
      token,
      original: targetValue.trim(),
      type: 'BANK',
      position: offset,
    });
    tokenMap[token] = targetValue.trim();
    return fullMatch.replace(targetValue, token);
  });

  workingText = workingText.replace(IFSC_REGEX, (match, offset) => {
    detectionCounts.BANK += 1;
    const token = `[IFSC_${detectionCounts.BANK}]`;
    tokens.push({
      token,
      original: match,
      type: 'BANK',
      position: offset,
    });
    tokenMap[token] = match;
    return token;
  });

  // 2. Redact UPI IDs (must run before email regex to prevent UPI VPAs from being flagged as emails)
  workingText = workingText.replace(UPI_REGEX, (match, offset) => {
    // Avoid double-redacting if already a token
    if (match.startsWith('[') && match.endsWith(']')) return match;

    detectionCounts.UPI += 1;
    const token = `[UPI_${detectionCounts.UPI}]`;
    tokens.push({
      token,
      original: match.trim(),
      type: 'UPI',
      position: offset,
    });
    tokenMap[token] = match.trim();
    return token;
  });

  // 3. Redact Email addresses
  workingText = workingText.replace(EMAIL_REGEX, (match, offset) => {
    if (match.startsWith('[') && match.endsWith(']')) return match;

    detectionCounts.EMAIL += 1;
    const token = `[EMAIL_${detectionCounts.EMAIL}]`;
    tokens.push({
      token,
      original: match.trim(),
      type: 'EMAIL',
      position: offset,
    });
    tokenMap[token] = match.trim();
    return token;
  });

  // 4. Redact Phone numbers
  workingText = workingText.replace(PHONE_REGEX, (match, offset) => {
    // Exclude plain small numbers (e.g., amounts like 1200 or 4500)
    const digitsOnly = match.replace(/\D/g, '');
    // Indian valid mobile is 10 digits (or 11 with leading 0, or 12 with 91)
    if (digitsOnly.length < 10 || digitsOnly.length > 12) {
      return match;
    }
    // Also avoid replacing pure timestamps like 20261126 or amounts unless preceded/structured as phone
    const normalizedDigits = digitsOnly.slice(-10);
    if (!['6', '7', '8', '9'].includes(normalizedDigits[0])) {
      return match;
    }

    detectionCounts.PHONE += 1;
    const token = `[PHONE_${detectionCounts.PHONE}]`;
    tokens.push({
      token,
      original: match.trim(),
      type: 'PHONE',
      position: offset,
    });
    tokenMap[token] = match.trim();
    return token;
  });

  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const totalDetected =
    detectionCounts.UPI +
    detectionCounts.PHONE +
    detectionCounts.EMAIL +
    detectionCounts.UTR +
    detectionCounts.BANK;

  return {
    sanitizedText: workingText,
    tokens,
    tokenMap,
    detectionCounts,
    totalDetected,
    redactedInMs: Math.max(0.1, Math.round((endTime - startTime) * 100) / 100),
  };
}

/**
 * Reversibly restores redacted PII tokens in text for safe local presentation.
 *
 * @param text Sanitized text containing tokens like [UPI_1], [PHONE_1]
 * @param tokenMap Map of tokens to original strings
 * @returns Original de-anonymized text
 */
export function restorePII(text: string, tokenMap: Record<string, string>): string {
  if (!text || !tokenMap) return text;
  let restored = text;
  for (const [token, original] of Object.entries(tokenMap)) {
    // Replace all occurrences of token
    restored = restored.split(token).join(original);
  }
  return restored;
}

/**
 * Associates detected UPI tokens with participants if mentioned on the same line or nearby.
 *
 * @param rawText The original raw input before sanitization
 * @param participants List of parsed participant names
 * @param tokenMap Map of tokens to actual UPI strings
 * @returns Map of participant name to UPI ID
 */
export function correlateParticipantUPIs(
  rawText: string,
  participants: string[],
  tokenMap: Record<string, string>
): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = rawText.split(/\r?\n/);

  for (const participant of participants) {
    const cleanName = participant.trim().toLowerCase();
    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      if (lowerLine.includes(cleanName)) {
        // Check for any UPI in tokenMap present in this line
        for (const [token, upiValue] of Object.entries(tokenMap)) {
          if (token.startsWith('[UPI_') && line.includes(upiValue)) {
            result[participant] = upiValue;
            break;
          }
        }
      }
      if (result[participant]) break;
    }
  }

  return result;
}
