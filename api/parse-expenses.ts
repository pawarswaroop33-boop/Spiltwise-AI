/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

/**
 * Maximum permitted character length for expense input payloads.
 */
export const MAX_INPUT_CHARS = 8000;

/**
 * Active Gemini model used for structured expense and conditional rule extraction.
 */
export const GEMINI_MODEL = 'gemini-3.1-flash-lite';

/**
 * Strips HTML tags, script/iframe blocks, and dangerous URI/event-handler payloads
 * to enforce server-side defense-in-depth against XSS and injection attacks.
 *
 * @param input Untrusted user text payload
 * @returns Sanitized plain text string
 */
export function sanitizeServerInput(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/on[a-z]+\s*=/gi, '')
    .trim();
}

/**
 * Checks whether a valid server-side GEMINI_API_KEY is available in process.env.
 *
 * @returns True if a non-placeholder API key is configured
 */
export function isGeminiKeyConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(
    apiKey &&
      apiKey !== 'MY_GEMINI_API_KEY' &&
      apiKey.trim().length > 0
  );
}

/**
 * System instruction guiding the autonomous expense parsing agent.
 */
const EXPENSE_AGENT_SYSTEM_PROMPT = `You are the SplitFair AI autonomous expense parsing and rule verification agent.
Extract group expense items, total INR (₹) amounts, who paid, who shares each item, and conditional inclusion/exclusion rules from messy group chats, bills, or flatmate notes.

CRITICAL RULES:
1. All amounts must be in INR (₹). Convert or normalize clean positive numbers.
2. Participant names must be capitalized consistently.
3. If an expense notes "all except [Person]" or "[Person] was absent/skipped", exclude that person from splitBetween for that item and record in appliedRules.
4. If an expense specifies a subset like "veg only: Priya, Sneha" or "only Bedroom 1 & 2", restrict splitBetween to only those participants.
5. If an item says "split all" or no restriction is specified, include ALL group participants in splitBetween.
6. Categorize each item into: Food, Stay, Travel, Groceries, Utilities, Entertainment, or Other.
7. Flag any detected anomalies (duplicate payments, zero participants, ambiguous wording) in the anomalies array.
8. Preserve pre-redacted privacy tokens like [UPI_1], [PHONE_1], [EMAIL_1], [UTR_1] exactly as provided without inventing personal details.`;

/**
 * Strict JSON schema enforced on Gemini structured output.
 */
const EXPENSE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Short title describing the trip or flatmate expense group.',
    },
    currency: {
      type: Type.STRING,
      description: 'Currency code, default INR.',
    },
    participants: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Unique list of all individual participants involved in the group.',
    },
    expenses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          description: { type: Type.STRING },
          amount: { type: Type.NUMBER },
          paidBy: { type: Type.STRING },
          splitBetween: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          category: {
            type: Type.STRING,
            description: 'One of: Food, Stay, Travel, Groceries, Utilities, Entertainment, Other',
          },
          notes: { type: Type.STRING },
          appliedRules: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['id', 'description', 'amount', 'paidBy', 'splitBetween', 'category'],
      },
    },
    anomalies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          type: { type: Type.STRING, description: 'warning | info | dispute' },
          title: { type: Type.STRING },
          message: { type: Type.STRING },
          severity: { type: Type.STRING, description: 'low | medium | high' },
          affectedParticipants: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['id', 'type', 'title', 'message', 'severity'],
      },
    },
  },
  required: ['title', 'currency', 'participants', 'expenses', 'anomalies'],
};

/**
 * Server-side HTTP handler for POST /api/parse-expenses.
 * Isolates GEMINI_API_KEY strictly on the server, validates payload size (<= 8000 chars),
 * strips HTML/XSS payloads, and returns sanitized JSON or a graceful fallback signal.
 *
 * Compatible with both Express routes and Vercel Serverless Functions.
 *
 * @param req Incoming HTTP request with `{ rawText: string }` JSON body
 * @param res Outgoing HTTP response
 */
export default async function parseExpensesHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
    return;
  }

  const startTime = Date.now();
  const body = req.body as Record<string, unknown> | undefined;
  const rawInput = body?.rawText;

  if (!rawInput || typeof rawInput !== 'string') {
    res.status(400).json({
      error: 'Invalid request: "rawText" string field is required.',
    });
    return;
  }

  if (rawInput.length > MAX_INPUT_CHARS) {
    res.status(413).json({
      error: `Payload Too Large: expense text exceeds the ${MAX_INPUT_CHARS.toLocaleString()} character limit.`,
    });
    return;
  }

  const sanitizedText = sanitizeServerInput(rawInput);
  if (!sanitizedText) {
    res.status(400).json({
      error: 'Invalid request: input contains no parseable text after sanitization.',
    });
    return;
  }

  if (!isGeminiKeyConfigured()) {
    res.status(200).json({
      fallbackRequired: true,
      reason: 'AI parsing service is not configured on the server.',
      sanitizedText,
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: sanitizedText,
      config: {
        systemInstruction: EXPENSE_AGENT_SYSTEM_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: EXPENSE_RESPONSE_SCHEMA,
      },
    });

    const parsedJsonText = response.text;
    if (!parsedJsonText) {
      res.status(200).json({
        fallbackRequired: true,
        reason: 'Empty response received from parsing model.',
        sanitizedText,
      });
      return;
    }

    const parsedData = JSON.parse(parsedJsonText) as Record<string, unknown>;
    const latencyMs = Math.max(1, Date.now() - startTime);

    res.status(200).json({
      success: true,
      title: typeof parsedData.title === 'string' ? parsedData.title : 'Group Expenses',
      currency: typeof parsedData.currency === 'string' ? parsedData.currency : 'INR',
      participants: Array.isArray(parsedData.participants) ? parsedData.participants : [],
      expenses: Array.isArray(parsedData.expenses) ? parsedData.expenses : [],
      anomalies: Array.isArray(parsedData.anomalies) ? parsedData.anomalies : [],
      parsedAt: new Date().toISOString(),
      engineMode: 'gemini',
      parsingLatencyMs: latencyMs,
    });
  } catch (_err: unknown) {
    // Sanitized error response: never leak stack traces, internal hostnames, or API key details
    res.status(200).json({
      fallbackRequired: true,
      reason: 'Upstream AI parser unavailable; switched to local deterministic parser.',
      sanitizedText,
    });
  }
}
