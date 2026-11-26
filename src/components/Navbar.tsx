/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Scale, Plus, ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';

interface NavbarProps {
  onOpenNewTripModal: () => void;
  canGoBack: boolean;
  onGoBack: () => void;
  isProcessing: boolean;
  activeTab: 'distribution' | 'manage' | 'input';
  setActiveTab: (tab: 'distribution' | 'manage' | 'input') => void;
  hasExpenses: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenNewTripModal,
  canGoBack,
  onGoBack,
  isProcessing,
  activeTab,
  setActiveTab,
  hasExpenses,
}) => {
  return (
    <header
      role="banner"
      className="sticky top-0 z-30 border-b border-[#cfc6ca]/40 bg-white/75 backdrop-blur-xl shadow-[0_2px_16px_rgba(73,37,100,0.04)]"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand identity & Back navigation */}
        <div className="flex min-w-0 items-center space-x-2.5">
          {canGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              aria-label="Go back to previous page"
              className="btn-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-xl p-0 text-[#39313c]"
              title="Go back (or swipe right)"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#492564] text-[#e3dcd4] shadow-[0_3px_10px_rgba(73,37,100,0.3)]">
            <Scale className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block text-xl font-extrabold tracking-tight text-[#39313c]">
              Split<span className="text-[#492564]">Fair</span>
            </span>
            <p className="truncate text-[11px] font-medium text-[#675c68]">
              Bill Splitting & Distribution
            </p>
          </div>
        </div>

        {/* Navigation Tabs (Desktop with Smooth Sliding Pill Animation) */}
        {hasExpenses && (
          <nav
            aria-label="Main Navigation"
            className="hidden sm:flex items-center space-x-1 rounded-2xl bg-[#f0eaf5]/80 p-1 border border-[#cfc6ca]/45 backdrop-blur-md shadow-inner"
          >
            {(['distribution', 'manage', 'input'] as const).map((tab) => {
              const isActive = activeTab === tab;
              const label =
                tab === 'distribution'
                  ? 'Distribution'
                  : tab === 'manage'
                  ? 'Manage Expenses'
                  : 'Paste / Import';

              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative rounded-xl px-4 py-1.5 text-xs font-bold transition-colors duration-200"
                >
                  {isActive && (
                    <motion.div
                      layoutId="navTabIndicator"
                      className="absolute inset-0 rounded-xl bg-[#492564] shadow-[0_3px_12px_rgba(73,37,100,0.3)]"
                      transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                    />
                  )}
                  <span
                    className={`relative z-10 transition-colors duration-200 ${
                      isActive ? 'text-white' : 'text-[#39313c] hover:text-[#492564]'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        {/* New event/trip button */}
        <div className="shrink-0 flex items-center space-x-2">
          <button
            type="button"
            onClick={onOpenNewTripModal}
            disabled={isProcessing}
            aria-label="Create a new event or trip"
            className="btn-plum inline-flex items-center space-x-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">New event/trip</span>
          </button>
        </div>
      </div>

      {/* Mobile Tab Bar with Animated Indicator */}
      {hasExpenses && (
        <div className="flex border-t border-[#cfc6ca]/35 px-3 py-1.5 sm:hidden justify-center space-x-1.5 bg-[#f0eaf5]/60 backdrop-blur-md">
          {(['distribution', 'manage', 'input'] as const).map((tab) => {
            const isActive = activeTab === tab;
            const label =
              tab === 'distribution'
                ? 'Distribution'
                : tab === 'manage'
                ? 'Expenses'
                : 'Paste';

            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className="relative flex-1 rounded-xl py-2 text-center text-xs font-bold transition-colors duration-200"
              >
                {isActive && (
                  <motion.div
                    layoutId="mobileNavIndicator"
                    className="absolute inset-0 rounded-xl bg-[#492564] shadow-[0_2px_8px_rgba(73,37,100,0.3)]"
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <span
                  className={`relative z-10 transition-colors duration-200 ${
                    isActive ? 'text-white' : 'text-[#39313c]'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
