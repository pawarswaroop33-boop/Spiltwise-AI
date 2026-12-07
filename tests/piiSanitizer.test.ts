/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  sanitizePII,
  restorePII,
  correlateParticipantUPIs,
  stripHtmlTags,
} from '../src/utils/piiSanitizer.ts';

describe('Stage 1: Local Zero-Leak PII Firewall & XSS Sanitizer (piiSanitizer)', () => {
  it('should mask various Indian UPI ID handles into reversible tokens', () => {
    const input = 'Pay arjun@okaxis or priya.sharma@ybl or rohit99@upi or vikram@paytm';
    const result = sanitizePII(input);

    expect(result.totalDetected).toBeGreaterThanOrEqual(4);
    expect(result.detectionCounts.UPI).toBe(4);
    expect(result.sanitizedText).toContain('[UPI_1]');
    expect(result.sanitizedText).toContain('[UPI_2]');
    expect(result.sanitizedText).toContain('[UPI_3]');
    expect(result.sanitizedText).toContain('[UPI_4]');
    expect(result.sanitizedText).not.toContain('arjun@okaxis');
    expect(result.sanitizedText).not.toContain('priya.sharma@ybl');
  });

  it('should mask Indian 10-digit phone numbers with +91 or 0 prefixes', () => {
    const input = 'Contact organizers: +91 98765 43210 and 9123456789 or 09876543210';
    const result = sanitizePII(input);

    expect(result.detectionCounts.PHONE).toBe(3);
    expect(result.sanitizedText).toContain('[PHONE_1]');
    expect(result.sanitizedText).not.toContain('98765 43210');
    expect(result.sanitizedText).not.toContain('9123456789');
  });

  it('should NOT falsely mask expense amounts as phone numbers', () => {
    const input = 'Arjun paid 4500 for stay and Priya paid 14500 for flights and 650 for uber';
    const result = sanitizePII(input);

    expect(result.detectionCounts.PHONE).toBe(0);
    expect(result.sanitizedText).toContain('4500');
    expect(result.sanitizedText).toContain('14500');
    expect(result.sanitizedText).toContain('650');
  });

  it('should mask email addresses while distinguishing from UPIs', () => {
    const input = 'Send bills to accounts@fest-symposium.org and query@trip.co.in';
    const result = sanitizePII(input);

    expect(result.detectionCounts.EMAIL).toBe(2);
    expect(result.sanitizedText).toContain('[EMAIL_1]');
    expect(result.sanitizedText).toContain('[EMAIL_2]');
    expect(result.sanitizedText).not.toContain('accounts@fest-symposium.org');
  });

  it('should mask labeled and standalone 12-digit UTR references and Bank Account numbers', () => {
    const input =
      'UTR: 329182910291 paid to A/C: 50100234918201 with IFSC: HDFC0001234 and raw 409182736455';
    const result = sanitizePII(input);

    expect(result.detectionCounts.UTR).toBeGreaterThanOrEqual(2);
    expect(result.detectionCounts.BANK).toBeGreaterThanOrEqual(2);
    expect(result.sanitizedText).not.toContain('329182910291');
    expect(result.sanitizedText).not.toContain('50100234918201');
    expect(result.sanitizedText).not.toContain('409182736455');
  });

  it('should strip HTML tags, script injections, event handlers, and javascript: URIs', () => {
    const malicious =
      '<script>alert("xss")</script><img src=x onerror="steal()">Arjun paid 1200 for <b>Dinner</b> javascript:void(0)';
    const stripped = stripHtmlTags(malicious);

    expect(stripped).not.toContain('<script>');
    expect(stripped).not.toContain('<img');
    expect(stripped).not.toContain('<b>');
    expect(stripped).not.toContain('onerror');
    expect(stripped).not.toContain('javascript:');
    expect(stripped).toContain('Arjun paid 1200 for Dinner');

    const sanitized = sanitizePII(malicious);
    expect(sanitized.sanitizedText).not.toContain('<script>');
    expect(sanitized.sanitizedText).toContain('Arjun paid 1200 for Dinner');
  });

  it('should reversibly restore PII tokens in local browser memory', () => {
    const original = 'Priya paid via priya@ybl (call +91 98765 43210)';
    const sanitized = sanitizePII(original);

    const restored = restorePII(sanitized.sanitizedText, sanitized.tokenMap);
    expect(restored).toBe(original);
  });

  it('should correlate detected UPI tokens with participant names on the same line', () => {
    const rawText = `
      - Arjun: arjun.kumar@okaxis
      - Priya: priya@ybl
      - Sneha: sneha@axl
    `;
    const sanitized = sanitizePII(rawText);
    const upiMap = correlateParticipantUPIs(rawText, ['Arjun', 'Priya', 'Sneha'], sanitized.tokenMap);

    expect(upiMap['Arjun']).toBe('arjun.kumar@okaxis');
    expect(upiMap['Priya']).toBe('priya@ybl');
    expect(upiMap['Sneha']).toBe('sneha@axl');
  });

  it('should handle empty or whitespace-only inputs gracefully without throwing', () => {
    const resEmpty = sanitizePII('');
    expect(resEmpty.totalDetected).toBe(0);
    expect(resEmpty.tokens).toHaveLength(0);

    const resSpaces = sanitizePII('   \n\t  ');
    expect(resSpaces.totalDetected).toBe(0);
  });
});
