/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Request body parser with safe payload limits
app.use(express.json({ limit: '2mb' }));

// HTTP Security Headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(self)'
  );
  next();
});

/**
 * Strips dangerous HTML tags and script injections for defense-in-depth sanitization.
 */
function sanitizeInputString(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/onload\s*=/gi, '')
    .replace(/onerror\s*=/gi, '')
    .trim();
}

// Health Check Endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  const isKeyConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );

  res.json({
    status: 'healthy',
    service: 'SplitFair AI Engine',
    geminiConfigured: isKeyConfigured,
    model: 'gemini-3.1-flash-lite',
    timestamp: new Date().toISOString(),
  });
});

// Autonomous Expense & Rule Extraction Agent Endpoint
app.post('/api/parse-expenses', async (req: Request, res: Response) => {
  const startTime = Date.now();
  const rawInput = req.body?.rawText;

  // Strict Validation
  if (!rawInput || typeof rawInput !== 'string') {
    res.status(400).json({
      error: 'Invalid request: "rawText" string field is required in request body.',
    });
    return;
  }

  if (rawInput.length > 25000) {
    res.status(413).json({
      error: 'Payload Too Large: expense text exceeds maximum permitted limit (25,000 characters).',
    });
    return;
  }

  const sanitizedText = sanitizeInputString(rawInput);
  if (!sanitizedText) {
    res.status(400).json({
      error: 'Invalid request: text contains only empty or stripped content.',
    });
    return;
  }

  // Check Gemini API key
  const apiKey = process.env.GEMINI_API_KEY;
  const isApiKeyValid = apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.trim().length > 0;

  if (!isApiKeyValid) {
    // Graceful signal for client to invoke autonomous local fallback parser
    res.json({
      fallbackRequired: true,
      reason: 'GEMINI_API_KEY is not configured on the server environment.',
      sanitizedText,
    });
    return;
  }

  try {
    // Initialize server-side Gemini client with aistudio-build User-Agent
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemPrompt = `You are the SplitFair AI autonomous expense parsing and rule verification agent.
Extract group expense items, total INR (₹) amounts, who paid, who shares each item, and conditional inclusion/exclusion rules from messy group chats, bills, or flatmate notes.

CRITICAL RULES:
1. All amounts must be in INR (₹). Convert or normalize clean numbers.
2. Participant names must be capitalized consistently.
3. If an expense notes "all except [Person]" or "[Person] was absent/skipped", exclude that person from splitBetween for that item and record in appliedRules.
4. If an expense specifies a subset like "veg only: Priya, Sneha" or "only Bedroom 1 & 2", restrict splitBetween to only those participants.
5. If an item says "split all" or no restriction is specified, include ALL group participants in splitBetween.
6. Categorize each item into: Food, Stay, Travel, Groceries, Utilities, Entertainment, or Other.
7. Flag any detected anomalies (duplicate payments, zero participants, ambiguous wording) in the anomalies array.
8. Maintain absolute precision. The text may contain pre-redacted privacy tokens like [UPI_1], [PHONE_1], [EMAIL_1] - preserve these tokens exactly as provided.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: sanitizedText,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: {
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
        },
      },
    });

    const parsedJsonText = response.text;
    if (!parsedJsonText) {
      throw new Error('Empty response received from Gemini model.');
    }

    const parsedData = JSON.parse(parsedJsonText);
    const latencyMs = Date.now() - startTime;

    res.json({
      success: true,
      title: parsedData.title || 'Group Expenses',
      currency: parsedData.currency || 'INR',
      participants: parsedData.participants || [],
      expenses: parsedData.expenses || [],
      anomalies: parsedData.anomalies || [],
      parsedAt: new Date().toISOString(),
      engineMode: 'gemini',
      parsingLatencyMs: latencyMs,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error during Gemini processing';
    console.warn(`[SplitFair Server Agent] Gemini API exception: ${errorMsg}. Signaling client fallback.`);

    res.json({
      fallbackRequired: true,
      reason: errorMsg,
      sanitizedText,
    });
  }
});

/**
 * Server initialization: Mounts Vite middlewares in dev mode, serves static bundle in prod.
 */
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    // In dev, load Vite middlewares dynamically
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SplitFair AI] Production server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
