/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, Clock, Loader2, AlertCircle } from 'lucide-react';
import { ExecutionTraceStep } from '../types/expense.ts';

interface ExecutionTraceBarProps {
  steps: ExecutionTraceStep[];
  totalLatencyMs?: number;
}

export const ExecutionTraceBar: React.FC<ExecutionTraceBarProps> = ({
  steps,
  totalLatencyMs,
}) => {
  return (
    <section
      role="region"
      aria-label="Autonomous Pipeline Execution Trace"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col space-y-1 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
            Autonomous 4-Stage Execution Trace
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            End-to-end pipeline latency and stage audit log
          </p>
        </div>
        {totalLatencyMs !== undefined && totalLatencyMs > 0 && (
          <div className="inline-flex items-center space-x-1.5 rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Total: {totalLatencyMs}ms</span>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s) => {
          const isDone = s.status === 'completed';
          const isInProgress = s.status === 'in_progress';
          const isFailed = s.status === 'failed';

          return (
            <div
              key={s.step}
              className={`relative flex flex-col justify-between rounded-xl border p-3 transition-all ${
                isDone
                  ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                  : isInProgress
                  ? 'border-indigo-300 bg-indigo-50/40 ring-2 ring-indigo-400/20 dark:border-indigo-800 dark:bg-indigo-950/20'
                  : isFailed
                  ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20'
                  : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold uppercase text-slate-400 dark:text-slate-500">
                    Stage {s.step}
                  </span>
                  <div>
                    {isDone && (
                      <span className="inline-flex items-center space-x-1 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{s.latencyMs}ms</span>
                      </span>
                    )}
                    {isInProgress && (
                      <span className="inline-flex items-center space-x-1 font-mono text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Active</span>
                      </span>
                    )}
                    {isFailed && (
                      <span className="inline-flex items-center space-x-1 font-mono text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Failed</span>
                      </span>
                    )}
                    {s.status === 'pending' && (
                      <span className="text-[10px] text-slate-400">Pending</span>
                    )}
                  </div>
                </div>

                <h3 className="mt-1 text-xs font-bold text-slate-900 dark:text-slate-100">
                  {s.name}
                </h3>
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-slate-600 line-clamp-3 dark:text-slate-400">
                {s.details}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
