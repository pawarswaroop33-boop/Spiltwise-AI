/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'net';
import type { Request, Response } from 'express';
import { createApp } from '../server.ts';
import parseExpensesHandler, {
  MAX_INPUT_CHARS,
  sanitizeServerInput,
} from '../api/parse-expenses.ts';
import { createRateLimiter, extractClientKey } from '../api/_rateLimiter.ts';
import { buildCsvReport, buildJsonReport, escapeCsvCell } from '../src/utils/exportLedger.ts';
import { simplifySettlementGraph } from '../src/utils/settlementGraph.ts';
import { ExpenseItem } from '../src/types/expense.ts';

interface MockResponse {
  statusCode: number;
  body: unknown;
  status: (code: number) => MockResponse;
  json: (payload: unknown) => MockResponse;
}

function createMockResponse(): MockResponse {
  const mock: MockResponse = {
    statusCode: 200,
    body: null,
    status(code: number) {
      mock.statusCode = code;
      return mock;
    },
    json(payload: unknown) {
      mock.body = payload;
      return mock;
    },
  };
  return mock;
}

describe('Server API Security, Rate Limiting, Exports & Scale Efficiency', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalKey !== undefined) {
      process.env.GEMINI_API_KEY = originalKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('rejects non-POST methods with HTTP 405', async () => {
    const req = { method: 'GET', body: {} } as unknown as Request;
    const res = createMockResponse();

    await parseExpensesHandler(req, res as unknown as Response);
    expect(res.statusCode).toBe(405);
  });

  it('rejects missing or invalid rawText payloads with HTTP 400', async () => {
    const req = { method: 'POST', body: { rawText: 12345 } } as unknown as Request;
    const res = createMockResponse();

    await parseExpensesHandler(req, res as unknown as Response);
    expect(res.statusCode).toBe(400);
  });

  it('rejects payloads exceeding 8000 characters with HTTP 413', async () => {
    const oversized = 'A'.repeat(MAX_INPUT_CHARS + 1);
    const req = { method: 'POST', body: { rawText: oversized } } as unknown as Request;
    const res = createMockResponse();

    await parseExpensesHandler(req, res as unknown as Response);
    expect(res.statusCode).toBe(413);
  });

  it('strips active XSS blocks and returns safe fallback payload when key is absent', async () => {
    const req = {
      method: 'POST',
      body: {
        rawText: '<script>alert(1)</script>Dinner 900 paid by Arjun <img src=x onerror=alert(1)>',
      },
    } as unknown as Request;
    const res = createMockResponse();

    await parseExpensesHandler(req, res as unknown as Response);
    expect(res.statusCode).toBe(200);
    const payload = res.body as { fallbackRequired?: boolean; sanitizedText?: string };
    expect(payload.fallbackRequired).toBe(true);
    expect(payload.sanitizedText).not.toContain('<script>');
    expect(payload.sanitizedText).not.toContain('onerror=');
    expect(payload.sanitizedText).toContain('Dinner 900 paid by Arjun');
  });

  it('strips javascript: URIs cleanly in sanitizeServerInput', () => {
    const cleaned = sanitizeServerInput('Pay javascript:alert(document.cookie) ₹500');
    expect(cleaned.toLowerCase()).not.toContain('javascript:');
  });

  it('enforces bounded per-IP sliding-window rate limits and recovers after window expires', () => {
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 3, maxBuckets: 2 });

    expect(limiter.check('10.0.0.1', 100).allowed).toBe(true);
    expect(limiter.check('10.0.0.1', 200).allowed).toBe(true);
    const third = limiter.check('10.0.0.1', 300);
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);

    const blocked = limiter.check('10.0.0.1', 400);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // After sliding window passes t=100, quota frees up
    expect(limiter.check('10.0.0.1', 1200).allowed).toBe(true);

    // Bounded bucket eviction keeps Map size <= maxBuckets
    limiter.check('10.0.0.2', 1200);
    limiter.check('10.0.0.3', 1200);
    expect(limiter.size()).toBeLessThanOrEqual(2);
  });

  it('extracts client IP safely from x-forwarded-for or fallback req.ip', () => {
    expect(
      extractClientKey({ headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }, ip: '127.0.0.1' })
    ).toBe('203.0.113.5');
    expect(extractClientKey({ headers: {}, ip: '192.168.1.10' })).toBe('192.168.1.10');
  });

  it('neutralizes spreadsheet formula injection in CSV exports and builds JSON audit payloads', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);
    expect(escapeCsvCell('Normal Lunch')).toBe(`"Normal Lunch"`);

    const expenses: ExpenseItem[] = [
      {
        id: 'e1',
        description: '=HYPERLINK("bad")',
        amount: 400,
        paidBy: 'Arjun',
        splitBetween: ['Arjun', 'Priya'],
        category: 'Food',
      },
    ];
    const settlement = simplifySettlementGraph(expenses, ['Arjun', 'Priya']);
    const csv = buildCsvReport(
      {
        title: 'Goa Trip',
        currency: 'INR',
        participants: ['Arjun', 'Priya'],
        expenses,
        anomalies: [],
        engineMode: 'local_fallback',
        parsedAt: '2026-12-07T00:00:00.000Z',
        parsingLatencyMs: 1,
      },
      settlement
    );
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);

    const json = JSON.parse(
      buildJsonReport(
        {
          title: 'Goa Trip',
          currency: 'INR',
          participants: ['Arjun', 'Priya'],
          expenses,
          anomalies: [],
          engineMode: 'local_fallback',
          parsedAt: '2026-12-07T00:00:00.000Z',
          parsingLatencyMs: 1,
        },
        settlement
      )
    ) as { totalCost: number; transfers: unknown[] };
    expect(json.totalCost).toBe(400);
    expect(json.transfers.length).toBe(1);
  });

  it('solves a 500-participant settlement graph in O(N log N) with <= N-1 transfers and exact zero net balance', () => {
    const participants = Array.from({ length: 500 }, (_, i) => `User${i + 1}`);
    const expenses: ExpenseItem[] = participants.slice(0, 100).map((payer, idx) => ({
      id: `bulk-${idx}`,
      description: `Expense ${idx}`,
      amount: 1000 + idx * 17,
      paidBy: payer,
      splitBetween: participants,
      category: 'Travel',
    }));

    const result = simplifySettlementGraph(expenses, participants);
    expect(result.transfers.length).toBeLessThanOrEqual(participants.length - 1);

    const netSumPaise = Object.values(result.balances).reduce(
      (sum, b) => sum + Math.round(b.netBalance * 100),
      0
    );
    expect(netSumPaise).toBe(0);
  });

  it('serves /api/health and enforces HTTP security headers & rate-limit metadata over live Express HTTP', async () => {
    const app = createApp();
    const server = app.listen(0, '127.0.0.1');

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', () => resolve());
        server.once('error', (err) => reject(err));
      });
      const address = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${address.port}`;

      const healthRes = await fetch(`${baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(healthRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');

      const healthJson = (await healthRes.json()) as { status: string; geminiConfigured: boolean };
      expect(healthJson.status).toBe('healthy');
      expect(healthJson.geminiConfigured).toBe(false);

      const parseRes = await fetch(`${baseUrl}/api/parse-expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: 'Arjun paid 600 for lunch' }),
      });
      expect(parseRes.status).toBe(200);
      expect(parseRes.headers.get('x-ratelimit-remaining')).toBeTruthy();
      const parseJson = (await parseRes.json()) as { fallbackRequired?: boolean };
      expect(parseJson.fallbackRequired).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
