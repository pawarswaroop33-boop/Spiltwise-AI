/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Eye,
  X,
  Lock,
  Smartphone,
  CreditCard,
  AtSign,
  Building,
} from 'lucide-react';
import { PIISanitizationResult, PIIType } from '../types/expense.ts';

interface PrivacyShieldBannerProps {
  piiResult: PIISanitizationResult | null;
}

export const PrivacyShieldBanner: React.FC<PrivacyShieldBannerProps> = ({ piiResult }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (!piiResult || piiResult.totalDetected === 0) {
    return (
      <aside
        aria-label="Privacy Shield Status"
        className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
      >
        <div className="flex items-center space-x-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              Stage 1 Privacy Shield Active:
            </strong>{' '}
            No raw UPI handles, phone numbers, or bank identifiers detected in current input.
          </span>
        </div>
        <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
          Zero-Wire Transmission Principle
        </span>
      </aside>
    );
  }

  const getPiiIcon = (type: PIIType) => {
    switch (type) {
      case 'UPI':
        return <CreditCard className="h-3.5 w-3.5 text-purple-600" aria-hidden="true" />;
      case 'PHONE':
        return <Smartphone className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />;
      case 'EMAIL':
        return <AtSign className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />;
      case 'UTR':
      case 'BANK':
        return <Building className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />;
      default:
        return <Lock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />;
    }
  };

  return (
    <>
      <section
        role="region"
        aria-label="Local Privacy Shield Audit Banner"
        className="relative overflow-hidden rounded-xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50/70 p-3.5 shadow-sm dark:border-emerald-800/80 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-emerald-950/20"
      >
        <div className="flex flex-col space-y-2 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
          {/* Left summary */}
          <div className="flex items-start space-x-2.5">
            <div className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Zero-Leak PII Firewall Guard
                </span>
                <span className="rounded-md bg-emerald-200/80 px-1.5 py-0.2 text-[10px] font-mono font-medium text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200">
                  {piiResult.redactedInMs}ms local latency
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                <strong className="font-semibold text-emerald-950 dark:text-emerald-100">
                  {piiResult.totalDetected} sensitive entities intercepted & masked locally
                </strong>{' '}
                before any network transmission.
              </p>
            </div>
          </div>

          {/* Right badges & inspect action */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-0">
            {piiResult.detectionCounts.UPI > 0 && (
              <span className="inline-flex items-center space-x-1 rounded-md bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                <CreditCard className="h-3 w-3" aria-hidden="true" />
                <span>{piiResult.detectionCounts.UPI} UPIs</span>
              </span>
            )}
            {piiResult.detectionCounts.PHONE > 0 && (
              <span className="inline-flex items-center space-x-1 rounded-md bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                <Smartphone className="h-3 w-3" aria-hidden="true" />
                <span>{piiResult.detectionCounts.PHONE} Phones</span>
              </span>
            )}
            {(piiResult.detectionCounts.UTR > 0 || piiResult.detectionCounts.BANK > 0) && (
              <span className="inline-flex items-center space-x-1 rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Building className="h-3 w-3" aria-hidden="true" />
                <span>
                  {piiResult.detectionCounts.UTR + piiResult.detectionCounts.BANK} Bank/UTRs
                </span>
              </span>
            )}
            {piiResult.detectionCounts.EMAIL > 0 && (
              <span className="inline-flex items-center space-x-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <AtSign className="h-3 w-3" aria-hidden="true" />
                <span>{piiResult.detectionCounts.EMAIL} Emails</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center space-x-1 rounded-lg border border-emerald-400/80 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 shadow-xs transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800"
              aria-label="Inspect locally redacted PII tokens"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inspect Tokens</span>
            </button>
          </div>
        </div>
      </section>

      {/* Audit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pii-audit-title"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <ShieldAlert className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                <h3 id="pii-audit-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Local PII Redaction Audit Ledger
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
                aria-label="Close PII audit dialog"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
              The items below were detected on the client device. Reversible cryptographic tokens were substituted so that{' '}
              <strong className="text-slate-900 dark:text-slate-200">zero raw financial or contact credentials</strong>{' '}
              ever traveled over HTTP or entered third-party AI training corpuses.
            </p>

            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1">
              {piiResult.tokens.map((item, i) => (
                <div
                  key={`${item.token}-${i}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center space-x-2">
                    {getPiiIcon(item.type)}
                    <div>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {item.token}
                      </span>
                      <span className="ml-2 rounded-sm bg-slate-200 px-1 py-0.2 text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {item.type}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {item.original}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Encrypted in Browser RAM • Zero Persistence
              </span>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
