/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WorkspaceTab } from '../components/Header.tsx';
import { NewEventTripData } from '../components/NewTripModal.tsx';
import { SAMPLE_SCENARIOS, SampleScenario } from '../data/sampleScenarios.ts';
import { runAutonomousPipeline } from '../services/expenseAgent.ts';
import {
  ExpenseItem,
  ParsedExpenseGroup,
  PiiRedactionResult,
  SettlementResult,
} from '../types/expense.ts';
import {
  buildCsvReport,
  buildJsonReport,
  downloadBlobFile,
  slugifyGroupTitle,
} from '../utils/exportLedger.ts';
import { simplifySettlementGraph } from '../utils/settlementGraph.ts';

/**
 * Safely updates browser session history when not blocked by iframe sandboxing.
 */
function pushHistoryTab(tab: WorkspaceTab, replace = false): void {
  try {
    if (replace) {
      window.history.replaceState({ tab, modal: false }, '', `#${tab}`);
    } else {
      window.history.pushState({ tab, modal: false }, '', `#${tab}`);
    }
  } catch (_err) {
    // Ignore restricted history state mutations in sandboxed frames
  }
}

/**
 * Encapsulates SplitFair AI workspace state, history/swipe navigation,
 * autonomous pipeline execution, and audited CSV/JSON exports.
 *
 * @returns Workspace state values and memoized event handlers
 */
export function useExpenseWorkspace() {
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>('goa-trip');
  const [rawInput, setRawInput] = useState<string>(SAMPLE_SCENARIOS[0].rawText);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>('distribution');
  const [historyStack, setHistoryStack] = useState<WorkspaceTab[]>(['distribution']);
  const [isNewTripModalOpen, setIsNewTripModalOpen] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const [piiResult, setPiiResult] = useState<PiiRedactionResult | null>(null);
  const [parsedGroup, setParsedGroup] = useState<ParsedExpenseGroup | null>(null);
  const [settlementResult, setSettlementResult] = useState<SettlementResult | null>(null);
  const [participantUPIs, setParticipantUPIs] = useState<Record<string, string>>({});

  const hasMountedRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) {
        clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const navigateToTab = useCallback((tab: WorkspaceTab): void => {
    setActiveTabState((current) => {
      if (current !== tab) {
        setHistoryStack((prev) => [...prev, tab]);
        pushHistoryTab(tab, false);
      }
      return tab;
    });
  }, []);

  const handleGoBack = useCallback((): void => {
    if (isNewTripModalOpen) {
      setIsNewTripModalOpen(false);
      return;
    }

    if (historyStack.length > 1) {
      setHistoryStack((prev) => {
        const next = [...prev];
        next.pop();
        const target = next[next.length - 1];
        setActiveTabState(target);
        pushHistoryTab(target, true);
        return next;
      });
    }
  }, [isNewTripModalOpen, historyStack.length]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent): void => {
      if (isNewTripModalOpen) {
        setIsNewTripModalOpen(false);
        return;
      }
      const state = event.state as { tab?: WorkspaceTab } | null;
      if (state?.tab) {
        setActiveTabState(state.tab);
      } else {
        handleGoBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleGoBack, isNewTripModalOpen]);

  const executePipeline = useCallback(async (inputText: string): Promise<void> => {
    if (!inputText.trim()) return;

    setIsProcessing(true);
    try {
      const result = await runAutonomousPipeline(inputText);
      setPiiResult(result.piiResult);
      setParsedGroup(result.parsedGroup);
      setSettlementResult(result.settlementResult);
      setParticipantUPIs(result.participantUPIs);
    } finally {
      setIsProcessing(false);
    }
  }, []);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      void executePipeline(SAMPLE_SCENARIOS[0].rawText);
    }
  }, [executePipeline]);

  const handleSelectScenario = useCallback(
    (scenario: SampleScenario): void => {
      setActiveScenarioId(scenario.id);
      setRawInput(scenario.rawText);
      void executePipeline(scenario.rawText);
      navigateToTab('distribution');
    },
    [executePipeline, navigateToTab]
  );

  const handleRunPipeline = useCallback((): void => {
    void executePipeline(rawInput);
    navigateToTab('distribution');
  }, [executePipeline, rawInput, navigateToTab]);

  const handleCreateNewTrip = useCallback(
    (data: NewEventTripData): void => {
      setActiveScenarioId(null);
      const newGroup: ParsedExpenseGroup = {
        title: data.title,
        currency: 'INR',
        participants: data.members,
        expenses: [],
        anomalies: [],
        engineMode: 'local_fallback',
        parsedAt: new Date().toISOString(),
        parsingLatencyMs: 1,
      };

      setParsedGroup(newGroup);
      setPiiResult(null);
      setParticipantUPIs({});
      setSettlementResult(simplifySettlementGraph([], data.members, {}));

      if (data.initialNotes && data.initialNotes.trim()) {
        setRawInput(data.initialNotes);
        void executePipeline(data.initialNotes);
        navigateToTab('distribution');
      } else {
        setRawInput('');
        navigateToTab('manage');
      }
    },
    [executePipeline, navigateToTab]
  );

  const handleUpdateExpenses = useCallback(
    (updatedExpenses: ExpenseItem[]): void => {
      if (!parsedGroup) return;

      setParsedGroup({ ...parsedGroup, expenses: updatedExpenses });
      setSettlementResult(
        simplifySettlementGraph(updatedExpenses, parsedGroup.participants, participantUPIs)
      );
    },
    [parsedGroup, participantUPIs]
  );

  const showExportToast = useCallback((message: string): void => {
    setExportNotice(message);
    if (exportTimerRef.current) {
      clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = setTimeout(() => setExportNotice(null), 2500);
  }, []);

  const handleExportCSV = useCallback((): void => {
    if (!settlementResult || !parsedGroup) return;
    const csv = buildCsvReport(parsedGroup, settlementResult);
    const slug = slugifyGroupTitle(parsedGroup.title);
    downloadBlobFile(csv, 'text/csv;charset=utf-8;', `splitfair-${slug}-audit.csv`);
    showExportToast('CSV report exported');
  }, [parsedGroup, settlementResult, showExportToast]);

  const handleExportJSON = useCallback((): void => {
    if (!settlementResult || !parsedGroup) return;
    const json = buildJsonReport(parsedGroup, settlementResult);
    const slug = slugifyGroupTitle(parsedGroup.title);
    downloadBlobFile(json, 'application/json;charset=utf-8;', `splitfair-${slug}.json`);
    showExportToast('JSON report exported');
  }, [parsedGroup, settlementResult, showExportToast]);

  const handleTouchStart = useCallback((event: React.TouchEvent): void => {
    touchStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  }, []);

  const handleTouchEnd = useCallback(
    (event: React.TouchEvent): void => {
      if (!touchStartRef.current) return;
      const diffX = event.changedTouches[0].clientX - touchStartRef.current.x;
      const diffY = event.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;

      if (Math.abs(diffX) <= 65 || Math.abs(diffX) <= Math.abs(diffY) * 1.5) {
        return;
      }

      if (diffX < 0) {
        if (activeTab === 'distribution') navigateToTab('manage');
        else if (activeTab === 'manage') navigateToTab('input');
      } else if (activeTab === 'input') {
        navigateToTab('manage');
      } else if (activeTab === 'manage') {
        navigateToTab('distribution');
      } else if (historyStack.length > 1) {
        handleGoBack();
      }
    },
    [activeTab, handleGoBack, historyStack.length, navigateToTab]
  );

  const hasActiveParticipants = useMemo(
    () => Boolean(parsedGroup && parsedGroup.participants.length > 0),
    [parsedGroup]
  );

  const memberSummaryLine = useMemo(() => {
    if (!parsedGroup) return '';
    return `${parsedGroup.participants.length} members: ${parsedGroup.participants.join(', ')}`;
  }, [parsedGroup]);

  return {
    activeScenarioId,
    rawInput,
    setRawInput,
    isProcessing,
    activeTab,
    canGoBack: historyStack.length > 1,
    isNewTripModalOpen,
    setIsNewTripModalOpen,
    exportNotice,
    piiResult,
    parsedGroup,
    settlementResult,
    participantUPIs,
    hasActiveParticipants,
    memberSummaryLine,
    navigateToTab,
    handleGoBack,
    handleSelectScenario,
    handleRunPipeline,
    handleCreateNewTrip,
    handleUpdateExpenses,
    handleExportCSV,
    handleExportJSON,
    handleTouchStart,
    handleTouchEnd,
  };
}
