/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PiiRedactionResult, PIIType, RedactedToken } from '../types/expense.ts';

/**
 * Common Indian UPI handle suffixes (Virtual Payment Addresses).
 * Matches popular PSP providers: GPay (okaxis, okhdfcbank, oksbi, okicici),
 * PhonePe (ybl, ibl, axl), Paytm (paytm), BHIM (upi), and major Indian banks.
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
 * Regex for standard email addresses (executed after UPI VPA matching).
 */
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,8}\b/g;

/**
 * Regex for 10-digit Indian mobile phone numbers with optional +91, 91, or 0 prefixes.
 * Valid Indian mobile numbers start with digits 6, 7, 8, or 9.
 */
const PHONE_REGEX = /(?:(?:\+91|91|0)[\s\-]?)?(?:[6-9]\d{4}[\s\-]?\d{5}|[6-9]\d{9})\b/g;

/**
 * Regexes for labeled UTR references, IFSC codes, bank account numbers, and standalone 12-18 digit UTR/account IDs.
 */
const UTR_REF_REGEX = /\b(?:UTR|Ref|IMPS|Txn|Transaction\s*(?:ID|No|#))[\s:#\-]*([0-9A-Za-z]{8,22})\b/gi;
const IFSC_REGEX = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const BANK_ACC_REGEX = /\b(?:A\/C|Account|Acc|Acct)[\s:#\-]*(\d{9,18})\b/gi;
const STANDALONE_UTR_REGEX = /\b(?!91[6-9]\d{9}\b)\d{12,18}\b/g;

/**
 * Strips dangerous HTML tags, script/iframe/style blocks, inline event handlers,
 * and javascript: pseudo-URIs from untrusted user input to prevent XSS attacks.
 *
 * @param input Raw user-supplied text
 * @returns Plain text with all HTML markup and active script payloads removed
 */
export function stripHtmlTags(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

/**
 * Stage 1: Zero-Leak Local PII Firewall & XSS Sanitizer.
 * Deterministically strips HTML/XSS payloads and redacts Indian UPI IDs,
 * +91/10-digit phone numbers, emails, IFSC codes, and 12-digit UTR/bank account numbers
 * strictly in browser memory BEFORE any network transit.
 *
 * @param input Raw text provided by user (e.g., messy WhatsApp chats, expense dumps)
 * @returns Sanitized text with reversible tokens ([UPI_1], [PHONE_1], etc.) and audit metadata
 */
export function sanitizePII(input: string): PiiRedactionResult {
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

  // Step 0: Neutralize any HTML tags or XSS vectors before tokenizing
  let workingText = stripHtmlTags(input);

  // Step 1: Redact labeled UTR references, bank account numbers, IFSC codes, and standalone 12-18 digit UTRs
  workingText = workingText.replace(
    UTR_REF_REGEX,
    (fullMatch: string, captureGroup: string, offset: number) => {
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
    }
  );

  workingText = workingText.replace(
    BANK_ACC_REGEX,
    (fullMatch: string, captureGroup: string, offset: number) => {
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
    }
  );

  workingText = workingText.replace(IFSC_REGEX, (match: string, offset: number) => {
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

  workingText = workingText.replace(STANDALONE_UTR_REGEX, (match: string, offset: number) => {
    detectionCounts.UTR += 1;
    const token = `[UTR_${detectionCounts.UTR}]`;
    tokens.push({
      token,
      original: match,
      type: 'UTR',
      position: offset,
    });
    tokenMap[token] = match;
    return token;
  });

  // Step 2: Redact Indian UPI IDs before email regex so VPAs are accurately classified as UPI
  workingText = workingText.replace(UPI_REGEX, (match: string, offset: number) => {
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

  // Step 3: Redact standard email addresses
  workingText = workingText.replace(EMAIL_REGEX, (match: string, offset: number) => {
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

  // Step 4: Redact 10-digit Indian mobile numbers (+91 / 91 / 0 / bare)
  workingText = workingText.replace(PHONE_REGEX, (match: string, offset: number) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length < 10 || digitsOnly.length > 12) {
      return match;
    }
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
 * Reversibly restores redacted PII tokens in text strictly within local browser memory.
 *
 * @param text Sanitized text containing tokens like [UPI_1], [PHONE_1]
 * @param tokenMap Ephemeral in-memory map of tokens to original strings
 * @returns De-anonymized string for local user display
 */
export function restorePII(text: string, tokenMap: Record<string, string>): string {
  if (!text || !tokenMap) return text;
  let restored = text;
  for (const [token, original] of Object.entries(tokenMap)) {
    restored = restored.split(token).join(original);
  }
  return restored;
}

/**
 * Correlates locally detected UPI tokens with participant names appearing on the same line.
 * Keeps raw UPI VPAs strictly inside browser memory for local payment link generation.
 *
 * @param rawText The original raw input before sanitization
 * @param participants List of parsed participant names
 * @param tokenMap Map of ephemeral tokens to actual UPI strings
 * @returns Dictionary mapping participant name to UPI VPA
 */
export function correlateParticipantUPIs(
  rawText: string,
  participants: string[],
  tokenMap: Record<string, string>
): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = stripHtmlTags(rawText).split(/\r?\n/);

  for (const participant of participants) {
    const cleanName = participant.trim().toLowerCase();
    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      if (lowerLine.includes(cleanName)) {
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
