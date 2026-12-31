import { useState } from 'react';
import { FIELD_HINTS, FIELD_LABELS, FIELDS, type BriefDraft, type Field } from '../../engine';

interface BriefTabProps {
  brief: BriefDraft;
  settledCount: number;
  onUpdateField: (field: Field, value: string) => void;
  onAddNote: (note: string) => void;
  onRemoveNote: (index: number) => void;
}

export function BriefTab({ brief, settledCount, onUpdateField, onAddNote, onRemoveNote }: BriefTabProps) {
  const [newNote, setNewNote] = useState('');

  const handleAdd = () => {
    const trimmed = newNote.trim();
    if (!trimmed) return;
    onAddNote(trimmed);
    setNewNote('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[22px] font-bold text-[#222222]">Brief</h2>
        <p className="mt-1 text-[16px] text-[#444444]">
          {settledCount} of {FIELDS.length} details settled. Open details read “To be confirmed” until you edit them.
        </p>
      </div>

      <div className="divide-y divide-[#c9d1d9] border border-[#c9d1d9]">
        {FIELDS.map(field => {
          const value = brief.fields[field] ?? 'To be confirmed';
          const isOpen = value.toLowerCase().startsWith('to be confirmed');
          return (
            <div key={field} className="bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label htmlFor={`brief-${field}`} className="font-bold text-[#222222]">
                  {FIELD_LABELS[field]}
                </label>
                <span className={isOpen ? 'text-[#8a5a00] font-semibold' : 'text-[#1d6b35] font-semibold'}>
                  {isOpen ? 'Open' : 'Settled'}
                </span>
              </div>
              <input
                id={`brief-${field}`}
                type="text"
                value={value}
                onChange={e => onUpdateField(field, e.target.value)}
                className="field-input mt-2"
              />
              <p className="mt-1 text-[14px] text-[#555555]">{FIELD_HINTS[field]}</p>
            </div>
          );
        })}
      </div>

      {brief.exclusions.length > 0 && (
        <div className="border border-[#c9d1d9] bg-[#eef2f6] p-4">
          <h3 className="text-[18px] font-bold text-[#222222]">Out of scope</h3>
          <p className="mt-1 text-[16px] text-[#222222]">{brief.exclusions.join(', ')}</p>
        </div>
      )}

      <div className="border border-[#c9d1d9] bg-white p-4">
        <h3 className="text-[18px] font-bold text-[#222222]">Additional notes</h3>
        {brief.manualNotes.length > 0 && (
          <ul className="mt-3 space-y-2 border-b border-[#c9d1d9] pb-3">
            {brief.manualNotes.map((note, idx) => (
              <li key={`${note}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 text-[16px]">
                <span>
                  {note} <span className="text-[14px] text-[#555555]">(Added by you)</span>
                </span>
                <button type="button" onClick={() => onRemoveNote(idx)} className="link-action">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newNote}
            onChange={e => setNewNote(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleAdd();
            }}
            placeholder="Add an assumption or note"
            className="field-input flex-1"
            aria-label="Add an assumption or note"
          />
          <button type="button" onClick={handleAdd} className="btn-secondary shrink-0">
            Add note
          </button>
        </div>
      </div>
    </div>
  );
}
