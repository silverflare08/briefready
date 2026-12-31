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
    <div className="space-y-4">
      <div>
        <h2 className="text-[22px] font-bold text-[#222222]">Checklist</h2>
        <p className="mt-1 text-[16px] text-[#444444]">
          {doneCount} of {items.length} items checked.
        </p>
      </div>

      <ul className="divide-y divide-[#c9d1d9] border border-[#c9d1d9] bg-white">
        {items.map(item => (
          <li key={item.id} className="p-3.5">
            <label className="flex cursor-pointer items-start gap-3 text-[16px]">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => onToggle(item.id)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#2b6b3f]"
              />
              <span className={`flex-1 ${item.checked ? 'text-[#555555] line-through' : 'text-[#222222]'}`}>
                {item.label}
              </span>
              <span className="shrink-0 text-[14px] text-[#555555]">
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
          className="field-input flex-1"
          aria-label="Add a deliverable or task"
        />
        <button type="button" onClick={handleAdd} className="btn-secondary shrink-0">
          Add item
        </button>
      </div>
    </div>
  );
}
