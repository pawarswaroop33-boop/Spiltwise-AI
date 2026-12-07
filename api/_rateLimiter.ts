/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Request } from 'express';

/**
 * Configuration options for the bounded in-memory sliding-window rate limiter.
 */
export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}

/**
 * Result returned when checking a client key against the rate limiter.
 */
export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Stateful sliding-window rate limiter interface with bounded memory guarantees.
 */
export interface RateLimiter {
  check: (key: string, nowMs?: number) => RateLimitDecision;
  reset: () => void;
  size: () => number;
}

/**
 * Extracts a normalized client identifier from an Express/Serverless request.
 *
 * @param req Incoming HTTP request
 * @returns Client IP string or 'anonymous'
 */
export function extractClientKey(req: Pick<Request, 'ip' | 'headers'>): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return req.ip || 'anonymous';
}

/**
 * Evicts expired buckets or the oldest bucket when the active Map exceeds capacity.
 * Prevents unbounded memory growth under IP-spoofing floods.
 *
 * @param buckets Map of client key to recent timestamps
 * @param maxBuckets Maximum concurrent client keys stored in memory
 * @param cutoffMs Timestamp threshold older than active window
 */
function evictStaleBuckets(
  buckets: Map<string, number[]>,
  maxBuckets: number,
  cutoffMs: number
): void {
  if (buckets.size < maxBuckets) return;

  for (const [key, timestamps] of buckets.entries()) {
    if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoffMs) {
      buckets.delete(key);
    }
  }

  while (buckets.size >= maxBuckets) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

/**
 * Creates a deterministic, memory-bounded sliding-window rate limiter.
 *
 * @param options Window duration, request quota, and maximum bucket count
 * @returns RateLimiter instance
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { windowMs, maxRequests, maxBuckets = 2000 } = options;
  const buckets = new Map<string, number[]>();

  const check = (key: string, nowMs: number = Date.now()): RateLimitDecision => {
    const cutoff = nowMs - windowMs;
    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const oldestActive = recent[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - nowMs) / 1000));
      buckets.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    if (!buckets.has(key)) {
      evictStaleBuckets(buckets, maxBuckets, cutoff);
    }

    recent.push(nowMs);
    buckets.set(key, recent);

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  };

  return {
    check,
    reset: () => buckets.clear(),
    size: () => buckets.size,
  };
}
