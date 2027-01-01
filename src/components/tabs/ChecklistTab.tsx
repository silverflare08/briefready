import { useState } from 'react';

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  source: 'engine' | 'manual';
  kind: 'deliverable' | 'open' | 'excluded';
}

interface ChecklistTabProps {
  items: ChecklistItem[];
  onToggle: (id: string) => void;
  onAdd: (label: string) => void;
}

export function ChecklistTab({ items, onToggle, onAdd }: ChecklistTabProps) {
  const [newItem, setNewItem] = useState('');
  const doneCount = items.filter(i => i.checked).length;

  const handleAdd = () => {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewItem('');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[1.2rem] font-bold text-[#222222]">Checklist</h2>
        <p className="text-[0.88rem] text-[#444444]">
          {doneCount} of {items.length} items checked.
        </p>
      </div>

      <ul className="divide-y divide-[#c9d1d9] border border-[#c9d1d9] bg-white">
        {items.map(item => (
          <li key={item.id} className="px-3.5 py-2">
            <label className="flex cursor-pointer items-start gap-2.5 text-[0.94rem]">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => onToggle(item.id)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#2b6b3f]"
              />
              <span className={`flex-1 ${item.checked ? 'text-[#555555] line-through' : 'text-[#222222]'}`}>
                {item.label}
              </span>
              <span className="shrink-0 text-[0.82rem] text-[#555555]">
                {item.source === 'manual'
                  ? 'Added by you'
                  : item.kind === 'open'
                    ? 'Open'
                    : item.kind === 'excluded'
                      ? 'Out of scope'
                      : 'Deliverable'}
              </span>
            </label>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newItem}
          onChange={e => setNewItem(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') handleAdd();
          }}
          placeholder="Add a deliverable or task"
          className="field-input min-h-[38px] flex-1 py-1.5 text-[0.94rem]"
          aria-label="Add a deliverable or task"
        />
        <button type="button" onClick={handleAdd} className="btn-secondary min-h-[38px] shrink-0 px-4 text-[0.94rem]">
          Add item
        </button>
      </div>
    </div>
  );
}
