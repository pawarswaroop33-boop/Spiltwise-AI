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
import { createRateLimiter, extractClientKey } from './api/_rateLimiter.ts';

dotenv.config();

const PORT = parseInt(process.env.PORT || '3000', 10);

const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  maxBuckets: 2000,
});

const SERVER_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https:",
  "connect-src 'self' https:",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ') + ';';

/**
 * Applies HTTP security headers across all Express responses.
 */
function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('Content-Security-Policy', SERVER_CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

/**
 * Enforces bounded per-IP sliding-window rate limiting on AI parsing endpoints.
 */
function parseRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const decision = apiRateLimiter.check(extractClientKey(req));
  res.setHeader('X-RateLimit-Remaining', String(decision.remaining));

  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    res.status(429).json({
      error: 'Too many requests. Please wait before submitting another bill.',
      retryAfterSeconds: decision.retryAfterSeconds,
    });
    return;
  }

  next();
}

/**
 * Constructs and configures the Express application instance without binding a port.
 *
 * @returns Configured Express application
 */
export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use(securityHeadersMiddleware);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      service: 'SplitFair AI Engine',
      geminiConfigured: isGeminiKeyConfigured(),
      model: GEMINI_MODEL,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/parse-expenses', parseRateLimitMiddleware, (req: Request, res: Response) => {
    void parseExpensesHandler(req, res);
  });

  return app;
}

/**
 * Initializes the full-stack HTTP server on port 3000.
 * Mounts Vite dev middleware in development and serves the built SPA in production.
 */
async function startServer(): Promise<void> {
  const app = createApp();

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

if (process.env.VITEST !== 'true') {
  void startServer();
}
