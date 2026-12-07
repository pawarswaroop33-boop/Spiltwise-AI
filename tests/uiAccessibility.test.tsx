// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import '@testing-library/jest-dom/vitest';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import App from '../src/App.tsx';
import { PrivacyShieldBanner } from '../src/components/PrivacyShieldBanner.tsx';
import { NewTripModal } from '../src/components/NewTripModal.tsx';
import { PiiRedactionResult } from '../src/types/expense.ts';

describe('UI Components & WCAG 2.1 AA Accessibility Verification', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders App with semantic landmarks and passes axe-core WCAG 2.1 AA audit', async () => {
    const { container } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('main')).toBeInTheDocument();
      expect(screen.getByRole('banner')).toBeInTheDocument();
      expect(
        screen.getByRole('navigation', { name: /primary workspace navigation/i })
      ).toBeInTheDocument();
      expect(screen.getByRole('contentinfo')).toBeInTheDocument();
      expect(
        screen.getByRole('region', { name: /settlement distribution/i })
      ).toBeInTheDocument();
    });

    const results = await axe.run(container, {
      rules: {
        // jsdom does not perform CSS layout/computed color rendering
        'color-contrast': { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });

  it('announces masked PII via aria-live="polite", traps focus inside the dialog, and restores focus on Escape', () => {
    const pii: PiiRedactionResult = {
      sanitizedText: 'Paid by [UPI_1]',
      tokens: [{ token: '[UPI_1]', original: 'arjun@okaxis', type: 'UPI', position: 8 }],
      tokenMap: { '[UPI_1]': 'arjun@okaxis' },
      detectionCounts: { UPI: 1, PHONE: 0, EMAIL: 0, UTR: 0, BANK: 0 },
      totalDetected: 1,
      redactedInMs: 0.5,
    };

    render(<PrivacyShieldBanner piiResult={pii} />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');

    const triggerBtn = screen.getByRole('button', {
      name: /inspect locally masked personal details/i,
    });
    triggerBtn.focus();
    fireEvent.click(triggerBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.activeElement).not.toBe(triggerBtn);
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab wraps cleanly within modal focusables
    const doneBtn = screen.getByRole('button', { name: 'Done' });
    doneBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    const closeBtn = screen.getByRole('button', { name: 'Close masked details dialog' });
    expect(document.activeElement).toBe(closeBtn);

    // Escape closes dialog and restores focus to trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('supports keyboard focus trap and validation inside NewTripModal', () => {
    let createdTitle = '';
    let closed = false;

    render(
      <NewTripModal
        isOpen={true}
        onClose={() => {
          closed = true;
        }}
        onCreateTrip={(data) => {
          createdTitle = data.title;
        }}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Validation requires title and >= 2 members via accessible role="alert"
    fireEvent.click(screen.getByRole('button', { name: /start event \/ trip/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/please enter an event or trip name/i);

    fireEvent.change(screen.getByLabelText(/event or trip name/i), {
      target: { value: 'Coorg Roadtrip' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ arjun/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+ priya/i }));
    fireEvent.click(screen.getByRole('button', { name: /start event \/ trip/i }));

    expect(createdTitle).toBe('Coorg Roadtrip');
    expect(closed).toBe(true);
  });

  it('switches tabs smoothly and updates history for Back navigation', async () => {
    render(<App />);

    const primaryNav = await screen.findByRole('navigation', {
      name: /primary workspace navigation/i,
    });
    const manageTab = within(primaryNav).getByRole('button', { name: /manage expenses/i });
    fireEvent.click(manageTab);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /split bill/i })).toBeInTheDocument();
    });

    const backBtn = screen.getByRole('button', { name: /go back to previous view/i });
    expect(backBtn).not.toBeDisabled();
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /settlement distribution/i })).toBeInTheDocument();
    });
  });

  it('completes end-to-end workflow: validates bill input, adds bill, splits bills, and toggles Mark Paid', async () => {
    render(<App />);

    const primaryNav = await screen.findByRole('navigation', {
      name: /primary workspace navigation/i,
    });
    fireEvent.click(within(primaryNav).getByRole('button', { name: /manage expenses/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/expense description/i)).toBeInTheDocument();
    });

    // Submitting empty form surfaces accessible validation alert
    fireEvent.click(screen.getByRole('button', { name: /add bill/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/please enter a valid bill description/i);

    // Add valid bill item and split
    fireEvent.change(screen.getByLabelText(/expense description/i), {
      target: { value: 'Airport Taxi' },
    });
    fireEvent.change(screen.getByLabelText(/amount in inr/i), {
      target: { value: '1250' },
    });
    fireEvent.click(screen.getByRole('button', { name: /add bill/i }));

    expect(screen.getByText('Airport Taxi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /split bill/i }));

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /settlement distribution/i })).toBeInTheDocument();
    });

    const markPaidButtons = screen.getAllByRole('button', { name: /mark transfer from/i });
    expect(markPaidButtons.length).toBeGreaterThan(0);
    expect(markPaidButtons[0]).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(markPaidButtons[0]);
    expect(markPaidButtons[0]).toHaveAttribute('aria-pressed', 'true');
  });
});
