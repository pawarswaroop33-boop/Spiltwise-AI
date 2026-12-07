/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import parseExpensesHandler, {
  GEMINI_MODEL,
  isGeminiKeyConfigured,
} from './api/parse-expenses.ts';

dotenv.config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Strict JSON body limit to defend against oversized payload DoS
app.use(express.json({ limit: '256kb' }));

/**
 * Applies HTTP security headers across all responses.
 */
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(self)'
  );
  next();
});

/**
 * Health check route reporting service availability without exposing secrets.
 */
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'SplitFair AI Engine',
    geminiConfigured: isGeminiKeyConfigured(),
    model: GEMINI_MODEL,
    timestamp: new Date().toISOString(),
  });
});

/**
 * Server-side autonomous expense and rule extraction endpoint.
 */
app.post('/api/parse-expenses', (req: Request, res: Response) => {
  void parseExpensesHandler(req, res);
});

/**
 * Initializes the full-stack HTTP server on port 3000.
 * Mounts Vite dev middleware in development and serves the built SPA in production.
 */
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static('dist'));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile('index.html', { root: 'dist' });
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    process.stdout.write(`[SplitFair AI] Server ready on http://0.0.0.0:${PORT}\n`);
  });
}

void startServer();
