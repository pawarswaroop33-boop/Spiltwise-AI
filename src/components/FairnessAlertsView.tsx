/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, Info, ShieldAlert, CheckCircle } from 'lucide-react';
import { DisputeAnomaly } from '../types/expense.ts';

interface FairnessAlertsViewProps {
  anomalies: DisputeAnomaly[];
}

export const FairnessAlertsView: React.FC<FairnessAlertsViewProps> = ({ anomalies }) => {
  if (anomalies.length === 0) {
    return (
      <div className="flex items-center space-x-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300">
        <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>
          <strong>Fairness Radar Clear:</strong> No duplicate charges, exclusion discrepancies, or zero-participant splits detected.
        </span>
      </div>
    );
  }

  return (
    <section
      role="region"
      aria-label="Fairness and Dispute Radar Alerts"
      className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/40 dark:bg-amber-950/10"
    >
      <div className="flex items-center space-x-2">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
          Fairness Radar & Anomaly Alerts ({anomalies.length})
        </h3>
      </div>
      <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">
        Autonomous rule engine flagged the following conditional rules or potential discrepancies for transparency:
      </p>

      <div className="mt-3 space-y-2">
        {anomalies.map((a, idx) => {
          const isHigh = a.severity === 'high';
          const isMedium = a.severity === 'medium';

          return (
            <div
              key={a.id || `alert-${idx}`}
              className={`flex items-start space-x-2.5 rounded-xl border p-2.5 text-xs ${
                isHigh
                  ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200'
                  : isMedium
                  ? 'border-amber-200 bg-white text-amber-900 dark:border-amber-800/60 dark:bg-slate-900 dark:text-amber-200'
                  : 'border-blue-200 bg-blue-50/60 text-blue-900 dark:border-blue-900/40 dark:bg-blue-950/20 dark:text-blue-200'
              }`}
            >
              {isHigh ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <div className="flex-1">
                <span className="font-semibold">{a.title}: </span>
                <span>{a.message}</span>
                {a.affectedParticipants && a.affectedParticipants.length > 0 && (
                  <span className="ml-1 font-mono text-[11px] opacity-80">
                    [Affects: {a.affectedParticipants.join(', ')}]
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
