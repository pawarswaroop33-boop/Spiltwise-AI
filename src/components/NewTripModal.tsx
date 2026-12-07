/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { X, Plus, ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { stripHtmlTags } from '../utils/piiSanitizer.ts';

/**
 * Payload emitted when creating a new custom event or trip group.
 */
export interface NewEventTripData {
  title: string;
  category: string;
  members: string[];
  initialNotes?: string;
}

/**
 * Props for the NewTripModal dialog component.
 */
export interface NewTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTrip: (data: NewEventTripData) => void;
}

const EVENT_CATEGORIES = [
  { id: 'trip', label: 'Vacation / Trip', icon: '✈️' },
  { id: 'flatmates', label: 'Flatmates / Rent', icon: '🏠' },
  { id: 'outing', label: 'Party / Dinner', icon: '🍕' },
  { id: 'project', label: 'Fest / Project', icon: '🎓' },
  { id: 'other', label: 'General Group', icon: '✨' },
];

const SUGGESTED_MEMBERS = ['Arjun', 'Priya', 'Rahul', 'Sneha', 'Vikram', 'Rohan', 'Ananya', 'Kabir'];

/**
 * Accessible dialog for creating a new custom event or trip group with members and optional bills.
 *
 * @param props NewTripModalProps
 * @returns Modal dialog or null when closed
 */
export const NewTripModal: React.FC<NewTripModalProps> = ({
  isOpen,
  onClose,
  onCreateTrip,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Vacation / Trip');
  const [memberInput, setMemberInput] = useState('');
  const [members, setMembers] = useState<string[]>([]);
  const [initialNotes, setInitialNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  const handleAddMember = (nameToAdd?: string): void => {
    const raw = nameToAdd !== undefined ? nameToAdd : memberInput;
    const trimmed = stripHtmlTags(raw).trim().slice(0, 40);
    if (!trimmed) return;

    if (members.some((m) => m.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMsg(`"${trimmed}" is already added.`);
      return;
    }

    setMembers([...members, trimmed.charAt(0).toUpperCase() + trimmed.slice(1)]);
    setMemberInput('');
    setErrorMsg('');
  };

  const handleKeyDownMember = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddMember();
    }
  };

  const handleRemoveMember = (name: string): void => {
    setMembers(members.filter((m) => m !== name));
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleanedTitle = stripHtmlTags(title).trim().slice(0, 80);
    if (!cleanedTitle) {
      setErrorMsg('Please enter an event or trip name.');
      return;
    }
    if (members.length < 2) {
      setErrorMsg('Please add at least 2 members to split expenses.');
      return;
    }

    onCreateTrip({
      title: cleanedTitle,
      category,
      members,
      initialNotes: initialNotes.trim().slice(0, 2000) || undefined,
    });

    setTitle('');
    setMembers([]);
    setInitialNotes('');
    setErrorMsg('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-trip-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#39313c]/60 p-4 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg rounded-3xl glass-card p-6 shadow-[0_20px_50px_rgba(57,49,60,0.25)] border border-[#cfc6ca]/60 my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e3dcd4] pb-3.5">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-[#564b57] hover:bg-[#e3dcd4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
              aria-label="Back and close dialog"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2 id="new-trip-title" className="text-base font-extrabold text-[#39313c]">
              Create New Event / Trip
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#564b57] hover:bg-[#e3dcd4] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="trip-name" className="block text-xs font-bold text-[#39313c]">
              Event or Trip Name <span className="text-[#492564]">*</span>
            </label>
            <input
              id="trip-name"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="e.g. Manali Weekend Trip, Flat 402 Monthly Bills"
              className="mt-1.5 w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef]/90 px-3.5 py-2.5 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition shadow-inner"
              required
              autoFocus
            />
          </div>

          <div>
            <span className="block text-xs font-bold text-[#39313c]">Category</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Event category">
              {EVENT_CATEGORIES.map((cat) => {
                const isSelected = category === cat.label;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setCategory(cat.label)}
                    className={`btn-chip inline-flex items-center space-x-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] ${
                      isSelected
                        ? 'bg-[#492564] text-white border-[#492564] shadow-xs'
                        : 'bg-white/80 text-[#39313c] border-[#cfc6ca]/70 hover:bg-[#f7f4ef]'
                    }`}
                  >
                    <span aria-hidden="true">{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="member-name-input" className="block text-xs font-bold text-[#39313c]">
                Add Members <span className="text-[#492564]">*</span>
              </label>
              <span className="text-[11px] font-semibold text-[#564b57]" aria-live="polite">
                {members.length} member{members.length !== 1 ? 's' : ''} added
              </span>
            </div>

            <div className="mt-1.5 flex space-x-2">
              <input
                id="member-name-input"
                type="text"
                value={memberInput}
                onChange={(e) => {
                  setMemberInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                onKeyDown={handleKeyDownMember}
                placeholder="Type member name (press Enter)"
                className="flex-1 rounded-xl border border-[#cfc6ca] bg-[#f7f4ef]/90 px-3.5 py-2 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition shadow-inner"
              />
              <button
                type="button"
                onClick={() => handleAddMember()}
                className="btn-plum shrink-0 inline-flex items-center space-x-1 rounded-xl px-3.5 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-bold uppercase text-[#564b57] mr-1">
                Quick Add:
              </span>
              {SUGGESTED_MEMBERS.filter((s) => !members.includes(s))
                .slice(0, 4)
                .map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => handleAddMember(suggestion)}
                    className="rounded-lg bg-[#e3dcd4]/50 border border-[#cfc6ca]/60 px-2 py-0.5 text-[11px] font-medium text-[#39313c] hover:bg-[#492564]/10 hover:text-[#492564] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                  >
                    + {suggestion}
                  </button>
                ))}
            </div>

            {members.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 p-2 rounded-2xl bg-[#f7f4ef]/80 border border-[#cfc6ca]/40">
                {members.map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center space-x-1.5 rounded-xl bg-[#492564]/10 border border-[#492564]/20 px-2.5 py-1 text-xs font-bold text-[#492564]"
                  >
                    <span>{m}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="rounded-full p-0.5 hover:bg-[#492564]/20 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
                      aria-label={`Remove ${m}`}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="initial-notes" className="block text-xs font-bold text-[#39313c]">
              Initial Notes or Bills{' '}
              <span className="text-[10px] font-normal text-[#564b57]">(optional)</span>
            </label>
            <textarea
              id="initial-notes"
              rows={2}
              value={initialNotes}
              onChange={(e) => setInitialNotes(e.target.value)}
              placeholder="e.g. Hotel stay ₹12,000 paid by Rahul, Dinner ₹2,400"
              className="mt-1.5 w-full rounded-xl border border-[#cfc6ca] bg-[#f7f4ef]/90 p-3 text-xs text-[#39313c] placeholder:text-[#564b57] focus:border-[#492564] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]/40 transition shadow-inner"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200/80 p-2.5 text-xs font-semibold text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end space-x-2 border-t border-[#e3dcd4] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary rounded-xl px-4 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-plum rounded-xl px-5 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#492564] focus-visible:ring-offset-2"
            >
              Start Event / Trip
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
