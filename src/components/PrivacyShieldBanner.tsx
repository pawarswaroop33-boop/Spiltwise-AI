/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Eye,
  X,
  Lock,
  Smartphone,
  CreditCard,
  AtSign,
  Building,
} from 'lucide-react';
import { PiiRedactionResult, PIIType } from '../types/expense.ts';

/**
 * Props for the PrivacyShieldBanner component.
 */
export interface PrivacyShieldBannerProps {
  piiResult: PiiRedactionResult | null;
}

/**
 * Returns a semantic icon matching the redacted PII entity category.
 *
 * @param type Detected PII category
 * @returns Decorative icon element
 */
function getPiiIcon(type: PIIType): React.ReactNode {
  switch (type) {
    case 'UPI':
      return <CreditCard className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />;
    case 'PHONE':
      return <Smartphone className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />;
    case 'EMAIL':
      return <AtSign className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />;
    case 'UTR':
    case 'BANK':
      return <Building className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />;
    default:
      return <Lock className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />;
  }
}

/**
 * Compact, accessible privacy status strip with aria-live="polite" announcements
 * and an on-demand local token inspector matching the plum frosted-glass theme.
 *
 * @param props PrivacyShieldBannerProps
 * @returns Accessible privacy status bar and optional inspection dialog
 */
export const PrivacyShieldBanner: React.FC<PrivacyShieldBannerProps> = ({ piiResult }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen]);

  if (!piiResult || piiResult.totalDetected === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 rounded-2xl border border-[#cfc6ca]/50 bg-[#f7f4ef]/75 px-3.5 py-2 text-[11px] text-[#675c68]"
      >
        <div className="flex items-center space-x-2 min-w-0">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#492564]" aria-hidden="true" />
          <span className="truncate font-medium">
            Local privacy filter ready — UPI IDs, phone numbers, and bank refs stay in your browser.
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        role="status"
        aria-live="polite"
        aria-label="Local privacy protection summary"
        className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#492564]/20 bg-[#492564]/6 px-3.5 py-2.5 text-xs text-[#39313c]"
      >
        <div className="flex items-center space-x-2 min-w-0">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#492564]" aria-hidden="true" />
          <span className="font-medium truncate">
            Protected <strong className="font-bold text-[#492564]">{piiResult.totalDetected}</strong>{' '}
            personal detail{piiResult.totalDetected === 1 ? '' : 's'} locally before processing.
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          aria-label="Inspect locally masked personal details"
          className="btn-secondary shrink-0 inline-flex items-center justify-center space-x-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
        >
          <Eye className="h-3.5 w-3.5 text-[#492564]" aria-hidden="true" />
          <span>View Masked ({piiResult.totalDetected})</span>
        </button>
      </div>

      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pii-audit-title"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#39313c]/60 p-4 backdrop-blur-xs"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-[#cfc6ca] bg-white p-5 sm:p-6 shadow-[0_16px_40px_rgba(57,49,60,0.25)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#e3dcd4] pb-3">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="h-5 w-5 text-[#492564]" aria-hidden="true" />
                <h3 id="pii-audit-title" className="text-sm font-extrabold text-[#39313c]">
                  Locally Masked Details
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl p-1.5 text-[#675c68] hover:bg-[#e3dcd4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                aria-label="Close masked details dialog"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-xs text-[#675c68]">
              These identifiers were replaced with temporary local tokens in browser memory so raw
              UPI handles, phone numbers, and account numbers never leave your device.
            </p>

            <ul className="mt-4 max-h-60 space-y-2 overflow-y-auto pr-1">
              {piiResult.tokens.map((item, idx) => (
                <li
                  key={`${item.token}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#cfc6ca]/60 bg-[#f7f4ef]/80 px-3 py-2 text-xs"
                >
                  <div className="flex items-center space-x-2 min-w-0">
                    {getPiiIcon(item.type)}
                    <span className="font-mono font-bold text-[#492564]">{item.token}</span>
                    <span className="rounded-md bg-[#e3dcd4] px-1.5 py-0.5 text-[10px] font-bold text-[#39313c]">
                      {item.type}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#675c68] truncate max-w-[180px]">
                    {item.original}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex justify-end border-t border-[#e3dcd4] pt-3">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="btn-plum rounded-xl px-4 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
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
