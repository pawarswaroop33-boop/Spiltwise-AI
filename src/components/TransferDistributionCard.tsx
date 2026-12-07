/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  QrCode,
  Share2,
  X,
  CreditCard,
  ExternalLink,
} from 'lucide-react';
import { SettlementResult, SettlementTransfer } from '../types/expense.ts';
import { generateWhatsAppSummary } from '../utils/settlementGraph.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';

/**
 * Props for the TransferDistributionCard component.
 */
export interface TransferDistributionCardProps {
  tripTitle: string;
  result: SettlementResult;
  participantUPIs: Record<string, string>;
}

/**
 * Validates that a dynamic payment URL uses only the safe `upi://pay?` scheme.
 *
 * @param url Potential payment deep-link
 * @returns True if the link is a valid UPI payment intent URI
 */
function isSafeUpiUri(url: string | undefined): url is string {
  return typeof url === 'string' && url.startsWith('upi://pay?');
}

/**
 * Computes two-character uppercase initials for avatar badges.
 *
 * @param name Participant display name
 * @returns Up to two uppercase initials
 */
function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/**
 * Displays optimal bilateral settlement transfers ("Who Pays Whom") with one-click
 * WhatsApp summary copy, safe UPI payment intents, and an accessible QR modal.
 *
 * @param props TransferDistributionCardProps
 * @returns Semantic section rendering transfer distribution cards
 */
export const TransferDistributionCard: React.FC<TransferDistributionCardProps> = ({
  tripTitle,
  result,
  participantUPIs,
}) => {
  const [copied, setCopied] = useState(false);
  const [settledIds, setSettledIds] = useState<Set<string>>(() => new Set());
  const [activeQrTransfer, setActiveQrTransfer] = useState<SettlementTransfer | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qrDialogRef = useRef<HTMLDivElement>(null);
  const closeQrModal = useCallback(() => setActiveQrTransfer(null), []);

  // Reset local settled markers when result transfer list changes
  useEffect(() => {
    setSettledIds(new Set());
  }, [result]);

  const toggleSettled = useCallback((id: string): void => {
    setSettledIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Clean up clipboard feedback timer on unmount
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useFocusTrap(Boolean(activeQrTransfer), qrDialogRef, closeQrModal);

  const handleCopyWhatsApp = useCallback(async (): Promise<void> => {
    const summary = generateWhatsAppSummary(tripTitle, result);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(summary);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = summary;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'absolute';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } catch (_err) {
      setCopied(false);
    }
  }, [tripTitle, result]);

  return (
    <section role="region" aria-label="Settlement Distribution" className="space-y-4">
      {/* Header bar with WhatsApp CTA */}
      <div className="flex flex-col space-y-3 sm:flex-row sm:items-center sm:justify-between sm:space-y-0 gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-[#39313c]">
            Who Pays Whom
          </h2>
          <p className="text-xs font-medium text-[#564b57]">
            Simplified into {result.simplifiedTransfersCount} direct transfer
            {result.simplifiedTransfersCount === 1 ? '' : 's'}
            {settledIds.size > 0
              ? ` • ${settledIds.size} of ${result.transfers.length} marked paid`
              : ' • Verified to exact paisa balance'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void handleCopyWhatsApp();
          }}
          className="btn-plum shrink-0 inline-flex items-center justify-center space-x-2 rounded-xl px-4 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
          aria-label="Copy WhatsApp settlement summary"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">Copied WhatsApp Summary!</span>
            </>
          ) : (
            <>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">Copy WhatsApp Summary</span>
            </>
          )}
        </button>
      </div>

      {/* Screen-reader live announcement for copy action */}
      <div className="sr-only" role="status" aria-live="polite">
        {copied ? 'WhatsApp settlement summary copied to clipboard.' : ''}
      </div>

      {/* Transfer cards */}
      {result.transfers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl glass-card p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e3dcd4] text-[#492564]">
            <Check className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-[#39313c]">
            All Balances Fully Settled!
          </h3>
          <p className="mt-1 text-xs text-[#564b57]">
            Everyone has paid their exact fair share. No pending transfers needed.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {result.transfers.map((tx) => {
            const upiId = participantUPIs[tx.to] || tx.toUpiId;
            const safeUpiLink = isSafeUpiUri(tx.upiLink) ? tx.upiLink : undefined;
            const isSettled = settledIds.has(tx.id);

            return (
              <article
                key={tx.id}
                aria-label={`${tx.from} pays ${tx.to} ₹${tx.amount.toFixed(2)}${isSettled ? ' (Settled)' : ''}`}
                className={`group relative flex flex-col justify-between rounded-3xl glass-card p-5 glass-card-hover ${
                  isSettled ? 'opacity-75 ring-1 ring-[#492564]/30' : ''
                }`}
              >
                <div>
                  {/* Payer and Receiver Initials & Names */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center space-x-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#e3dcd4] font-bold text-[#39313c] shadow-xs">
                        {getInitials(tx.from)}
                      </div>
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-bold text-[#39313c]">
                          {tx.from}
                        </span>
                        <span className="text-[10px] font-semibold text-[#564b57]">
                          Pays
                        </span>
                      </div>
                    </div>

                    <ArrowRight className="h-4 w-4 shrink-0 text-[#cfc6ca]" aria-hidden="true" />

                    <div className="flex min-w-0 items-center space-x-2.5 text-right justify-end">
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-bold text-[#39313c]">
                          {tx.to}
                        </span>
                        <span className="text-[10px] font-bold text-[#492564]">
                          Receives
                        </span>
                      </div>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#492564] font-bold text-white shadow-[0_2px_6px_rgba(73,37,100,0.25)]">
                        {getInitials(tx.to)}
                      </div>
                    </div>
                  </div>

                  {/* Prominent Amount */}
                  <div className="mt-4 flex items-baseline justify-between border-t border-[#e3dcd4] pt-3 gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[#564b57]">
                        Amount to Transfer
                      </span>
                      <div className="text-2xl font-black tracking-tight text-[#39313c] tabular-nums">
                        ₹{tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>

                    {upiId && (
                      <div className="shrink-0 text-right">
                        <span className="inline-flex items-center space-x-1 font-mono text-[11px] font-medium text-[#492564] bg-[#492564]/10 px-2 py-0.5 rounded-lg">
                          <CreditCard className="h-3 w-3" aria-hidden="true" />
                          <span className="truncate max-w-[120px]">{upiId}</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick UPI Actions */}
                <div className="mt-4 flex items-center gap-2 pt-1">
                  {safeUpiLink ? (
                    <a
                      href={safeUpiLink}
                      className="btn-plum flex-1 min-w-0 inline-flex items-center justify-center space-x-1.5 rounded-xl px-3 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
                      title="Open UPI payment app"
                    >
                      <span className="truncate">Pay ₹{tx.amount.toFixed(0)} via UPI</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <div className="flex-1 min-w-0 rounded-xl bg-[#e3dcd4]/50 py-2.5 px-2 text-center text-[11px] font-medium text-[#564b57] truncate">
                      Transfer via UPI or NetBanking
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleSettled(tx.id)}
                    aria-pressed={isSettled}
                    aria-label={isSettled ? `Mark transfer from ${tx.from} to ${tx.to} as pending` : `Mark transfer from ${tx.from} to ${tx.to} as settled`}
                    className={`shrink-0 h-10 px-3 inline-flex items-center justify-center space-x-1 rounded-xl text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2 ${
                      isSettled
                        ? 'bg-[#492564] text-white shadow-xs'
                        : 'btn-secondary text-[#39313c]'
                    }`}
                    title={isSettled ? 'Settled' : 'Mark as settled'}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSettled ? 'Paid' : 'Mark Paid'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveQrTransfer(tx)}
                    className="btn-secondary shrink-0 h-10 w-10 inline-flex items-center justify-center rounded-xl p-0 text-[#39313c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
                    title="Display QR code for scanning"
                    aria-label={`Show QR code for paying ${tx.to}`}
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Accessible QR Code Modal */}
      {activeQrTransfer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#39313c]/60 p-4 backdrop-blur-xs"
          onClick={closeQrModal}
        >
          <div
            ref={qrDialogRef}
            tabIndex={-1}
            className="w-full max-w-sm rounded-3xl border border-[#cfc6ca] bg-white p-6 text-center shadow-[0_12px_36px_rgba(57,49,60,0.25)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#e3dcd4] pb-3">
              <h2 id="qr-modal-title" className="text-sm font-bold text-[#39313c]">
                Scan &amp; Pay via UPI
              </h2>
              <button
                type="button"
                onClick={closeQrModal}
                className="rounded-xl p-1 text-[#564b57] hover:bg-[#e3dcd4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                aria-label="Close QR dialog"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              <div className="flex h-44 w-44 items-center justify-center rounded-2xl border-2 border-dashed border-[#492564]/40 bg-[#f7f4ef] p-4 shadow-inner">
                <div className="flex flex-col items-center text-center">
                  <QrCode className="h-16 w-16 text-[#492564]" aria-hidden="true" />
                  <span className="mt-2 text-[10px] font-mono font-semibold text-[#492564]">
                    UPI Intent QR
                  </span>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-2xl font-black text-[#39313c] tabular-nums">
                  ₹{activeQrTransfer.amount.toFixed(2)}
                </div>
                <p className="text-xs text-[#564b57]">
                  Paying <strong className="text-[#39313c]">{activeQrTransfer.to}</strong>
                </p>
                {activeQrTransfer.toUpiId && (
                  <p className="mt-1 font-mono text-xs font-semibold text-[#492564]">
                    {activeQrTransfer.toUpiId}
                  </p>
                )}
              </div>

              {isSafeUpiUri(activeQrTransfer.upiLink) && (
                <div className="mt-5 w-full">
                  <a
                    href={activeQrTransfer.upiLink}
                    className="btn-plum inline-flex w-full items-center justify-center space-x-2 rounded-xl py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
                  >
                    <span>Open in UPI App</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveQrTransfer(null)}
              className="btn-secondary mt-4 w-full rounded-xl py-2.5 text-xs font-bold text-[#39313c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
