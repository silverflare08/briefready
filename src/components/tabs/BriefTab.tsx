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
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[1.2rem] font-bold text-[#222222]">Brief</h2>
        <p className="text-[0.88rem] text-[#444444]">
          {settledCount} of {FIELDS.length} details settled. Open details read “To be confirmed”.
        </p>
      </div>

      <div className="divide-y divide-[#c9d1d9] border border-[#c9d1d9]">
        {FIELDS.map(field => {
          const value = brief.fields[field] ?? 'To be confirmed';
          const isOpen = value.toLowerCase().startsWith('to be confirmed');
          return (
            <div key={field} className="grid grid-cols-1 gap-1.5 bg-white px-3.5 py-2 sm:grid-cols-12 sm:items-center sm:gap-3">
              <div className="sm:col-span-4">
                <label htmlFor={`brief-${field}`} className="font-bold text-[#222222] text-[0.94rem]">
                  {FIELD_LABELS[field]}
                </label>
                <span className={`ml-2 text-[0.8rem] font-semibold ${isOpen ? 'text-[#8a5a00]' : 'text-[#1d6b35]'}`}>
                  {isOpen ? 'Open' : 'Settled'}
                </span>
              </div>
              <div className="sm:col-span-8">
                <input
                  id={`brief-${field}`}
                  type="text"
                  value={value}
                  onChange={e => onUpdateField(field, e.target.value)}
                  title={FIELD_HINTS[field]}
                  className="field-input min-h-[38px] py-1.5 text-[0.94rem]"
                />
              </div>
            </div>
          );
        })}
      </div>

      {brief.exclusions.length > 0 && (
        <div className="border border-[#c9d1d9] bg-[#eef2f6] px-3.5 py-2 text-[0.94rem]">
          <strong className="text-[#222222]">Out of scope:</strong>{' '}
          <span className="text-[#222222]">{brief.exclusions.join(', ')}</span>
        </div>
      )}

      <div className="border border-[#c9d1d9] bg-white px-3.5 py-2.5">
        <h3 className="text-[0.98rem] font-bold text-[#222222]">Additional notes</h3>
        {brief.manualNotes.length > 0 && (
          <ul className="mt-2 space-y-1.5 border-b border-[#c9d1d9] pb-2">
            {brief.manualNotes.map((note, idx) => (
              <li key={`${note}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 text-[0.94rem]">
                <span>
                  {note} <span className="text-[0.82rem] text-[#555555]">(Added by you)</span>
                </span>
                <button type="button" onClick={() => onRemoveNote(idx)} className="link-action py-0 text-[0.88rem]">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newNote}
            onChange={e => setNewNote(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleAdd();
            }}
            placeholder="Add an assumption or note"
            className="field-input min-h-[38px] flex-1 py-1.5 text-[0.94rem]"
            aria-label="Add an assumption or note"
          />
          <button type="button" onClick={handleAdd} className="btn-secondary min-h-[38px] shrink-0 px-4 text-[0.94rem]">
            Add note
          </button>
        </div>
      </div>
    </div>
  );
}
