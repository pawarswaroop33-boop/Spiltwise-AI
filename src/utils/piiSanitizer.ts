/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PiiRedactionResult, PIIType, RedactedToken } from '../types/expense.ts';

/**
 * Static regex literal for matching Indian UPI Virtual Payment Addresses (VPAs).
 * Supports GPay, PhonePe, Paytm, BHIM, and major Indian bank handles.
 */
const UPI_REGEX =
  /\b[a-zA-Z0-9.\-_]{2,64}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|upi|paytm|apl|barodampay|postbank|kotak|icici|sbi|hdfcbank|federal|indus|idbi|pnb|yesbank|freecharge|airtel|jupiteraxis|fi)\b/gi;

/**
 * Bounded regex for standard email addresses (executed after UPI VPA matching).
 */
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,8}\b/g;

/**
 * Bounded regex for 10-digit Indian mobile numbers with optional +91, 91, or 0 prefixes.
 */
const PHONE_REGEX = /(?:(?:\+91|91|0)[\s\-]?)?(?:[6-9]\d{4}[\s\-]?\d{5}|[6-9]\d{9})\b/g;

/**
 * Bounded regexes for UTR references, IFSC codes, bank account numbers, and standalone 12-18 digit IDs.
 */
const UTR_REF_REGEX = /\b(?:UTR|Ref|IMPS|Txn|Transaction\s{0,3}(?:ID|No|#))[\s:#\-]{0,5}([0-9A-Za-z]{8,22})\b/gi;
const IFSC_REGEX = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const BANK_ACC_REGEX = /\b(?:A\/C|Account|Acc|Acct)[\s:#\-]{0,5}(\d{9,18})\b/gi;
const STANDALONE_UTR_REGEX = /\b(?!91[6-9]\d{9}\b)\d{12,18}\b/g;

const BLOCK_TAGS = ['script', 'style', 'iframe', 'object', 'embed'] as const;

interface MaskState {
  tokens: RedactedToken[];
  tokenMap: Record<string, string>;
  counts: Record<PIIType, number>;
}

/**
 * Removes an HTML block tag pair linearly via indexOf without backtracking regexes.
 *
 * @param source Raw input string
 * @param tagName Tag name to remove
 * @returns Text with matching tag block stripped
 */
function stripTagBlock(source: string, tagName: string): string {
  const openTag = `<${tagName}`;
  const closeTag = `</${tagName}>`;
  let output = source;
  let start = output.toLowerCase().indexOf(openTag);

  while (start !== -1) {
    const closeIdx = output.toLowerCase().indexOf(closeTag, start);
    const end = closeIdx === -1 ? output.length : closeIdx + closeTag.length;
    output = output.slice(0, start) + output.slice(end);
    start = output.toLowerCase().indexOf(openTag);
  }

  return output;
}

/**
 * Strips dangerous HTML tags, active script/iframe/style blocks, inline event handlers,
 * and javascript: pseudo-URIs from untrusted user input to prevent XSS attacks.
 *
 * @param input Raw user-supplied text
 * @returns Plain text with all HTML markup and active script payloads removed
 */
export function stripHtmlTags(input: string): string {
  if (!input || typeof input !== 'string') return '';

  let cleaned = input;
  for (const tag of BLOCK_TAGS) {
    cleaned = stripTagBlock(cleaned, tag);
  }

  return cleaned
    .replace(/<\/?[a-zA-Z][^<>]{0,200}>/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\bon[a-z]{1,24}\s*=\s*(?:"[^"]{0,200}"|'[^']{0,200}'|[^\s>]{1,100})/gi, '');
}

/**
 * Records a masked PII token in the local ephemeral state dictionary.
 *
 * @param state Mutable masking state
 * @param type PII category
 * @param prefix Token prefix label
 * @param original Raw sensitive value
 * @param position Character offset
 * @returns Replacement token string
 */
function recordToken(
  state: MaskState,
  type: PIIType,
  prefix: string,
  original: string,
  position: number
): string {
  state.counts[type] += 1;
  const token = `[${prefix}_${state.counts[type]}]`;
  const trimmed = original.trim();
  state.tokens.push({ token, original: trimmed, type, position });
  state.tokenMap[token] = trimmed;
  return token;
}

/**
 * Masks UTR references, bank account numbers, IFSC codes, and standalone 12-18 digit UTRs.
 *
 * @param text Partially sanitized text
 * @param state Mutable masking state
 * @returns Text with banking and UTR references masked
 */
function redactBankingAndUtr(text: string, state: MaskState): string {
  let out = text.replace(
    UTR_REF_REGEX,
    (full: string, group: string, offset: number) => {
      const target = group || full;
      const token = recordToken(state, 'UTR', 'UTR', target, offset);
      return full.split(target).join(token);
    }
  );

  out = out.replace(
    BANK_ACC_REGEX,
    (full: string, group: string, offset: number) => {
      const target = group || full;
      const token = recordToken(state, 'BANK', 'BANK', target, offset);
      return full.split(target).join(token);
    }
  );

  out = out.replace(IFSC_REGEX, (match: string, offset: number) =>
    recordToken(state, 'BANK', 'IFSC', match, offset)
  );

  return out.replace(STANDALONE_UTR_REGEX, (match: string, offset: number) =>
    recordToken(state, 'UTR', 'UTR', match, offset)
  );
}

/**
 * Masks Indian UPI Virtual Payment Addresses and standard email addresses.
 *
 * @param text Text after banking redaction
 * @param state Mutable masking state
 * @returns Text with UPI VPAs and emails replaced by local tokens
 */
function redactUpiAndEmails(text: string, state: MaskState): string {
  const afterUpi = text.replace(UPI_REGEX, (match: string, offset: number) => {
    if (match.startsWith('[') && match.endsWith(']')) return match;
    return recordToken(state, 'UPI', 'UPI', match, offset);
  });

  return afterUpi.replace(EMAIL_REGEX, (match: string, offset: number) => {
    if (match.startsWith('[') && match.endsWith(']')) return match;
    return recordToken(state, 'EMAIL', 'EMAIL', match, offset);
  });
}

/**
 * Masks valid 10-digit Indian mobile numbers while preserving normal expense amounts.
 *
 * @param text Text after UPI and email redaction
 * @param state Mutable masking state
 * @returns Text with Indian phone numbers replaced by local tokens
 */
function redactPhoneNumbers(text: string, state: MaskState): string {
  return text.replace(PHONE_REGEX, (match: string, offset: number) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length < 10 || digitsOnly.length > 12) return match;

    const tenDigits = digitsOnly.slice(-10);
    if (!['6', '7', '8', '9'].includes(tenDigits[0])) return match;

    return recordToken(state, 'PHONE', 'PHONE', match, offset);
  });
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
  const state: MaskState = {
    tokens: [],
    tokenMap: {},
    counts: { UPI: 0, PHONE: 0, EMAIL: 0, UTR: 0, BANK: 0 },
  };

  if (!input || typeof input !== 'string') {
    return {
      sanitizedText: '',
      tokens: state.tokens,
      tokenMap: state.tokenMap,
      detectionCounts: state.counts,
      totalDetected: 0,
      redactedInMs: 0,
    };
  }

  const stripped = stripHtmlTags(input);
  const afterBanking = redactBankingAndUtr(stripped, state);
  const afterContacts = redactUpiAndEmails(afterBanking, state);
  const sanitizedText = redactPhoneNumbers(afterContacts, state);

  const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const totalDetected =
    state.counts.UPI + state.counts.PHONE + state.counts.EMAIL + state.counts.UTR + state.counts.BANK;

  return {
    sanitizedText,
    tokens: state.tokens,
    tokenMap: state.tokenMap,
    detectionCounts: state.counts,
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
 * Finds the first locally masked UPI token matching a specific raw line.
 *
 * @param line Single text line
 * @param tokenMap Ephemeral token dictionary
 * @returns Matching UPI VPA or undefined
 */
function findUpiOnLine(line: string, tokenMap: Record<string, string>): string | undefined {
  for (const [token, upiValue] of Object.entries(tokenMap)) {
    if (token.startsWith('[UPI_') && line.includes(upiValue)) {
      return upiValue;
    }
  }
  return undefined;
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
    const matchedLine = lines.find(
      (line) => line.toLowerCase().includes(cleanName) && Boolean(findUpiOnLine(line, tokenMap))
    );
    if (matchedLine) {
      const upi = findUpiOnLine(matchedLine, tokenMap);
      if (upi) result[participant] = upi;
    }
  }

  return result;
}
