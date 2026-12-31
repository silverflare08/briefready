import type { Status } from '../engine';

export const STATUS_META: Record<
  Status | 'missing',
  {
    label: string;
    groupTitle: string;
    groupHint: string;
    tagClass: string;
    highlightClass: string;
    dotClass: string;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    groupTitle: 'Confirmed',
    groupHint: 'Clearly requested in the message',
    tagClass: 'text-emerald-800 bg-emerald-50/70 border-l-2 border-emerald-600',
    highlightClass: 'bg-emerald-100/80 text-slate-950 border-b-2 border-emerald-500 hover:bg-emerald-200/75',
    dotClass: 'bg-emerald-600',
  },
  excluded: {
    label: 'Out of scope',
    groupTitle: 'Out of scope',
    groupHint: 'Explicitly excluded by the client',
    tagClass: 'text-slate-700 bg-slate-100 border-l-2 border-slate-500',
    highlightClass: 'bg-slate-200/80 text-slate-600 line-through decoration-slate-500 border-b-2 border-slate-400 hover:bg-slate-300/70',
    dotClass: 'bg-slate-500',
  },
  unclear: {
    label: 'Unclear',
    groupTitle: 'Unclear',
    groupHint: 'Vague wording or conflicting details',
    tagClass: 'text-amber-900 bg-amber-50 border-l-2 border-amber-500',
    highlightClass: 'bg-amber-100/90 text-slate-950 border-b-2 border-amber-500 hover:bg-amber-200/80',
    dotClass: 'bg-amber-500',
  },
  missing: {
    label: 'Missing',
    groupTitle: 'Missing',
    groupHint: 'Not mentioned yet — ask the client',
    tagClass: 'text-rose-900 bg-rose-50/80 border-l-2 border-rose-500',
    highlightClass: '',
    dotClass: 'bg-rose-500',
  },
  review: {
    label: 'Needs review',
    groupTitle: 'Needs review',
    groupHint: 'Extra wording worth a quick look',
    tagClass: 'text-indigo-900 bg-indigo-50/70 border-l-2 border-indigo-500',
    highlightClass: 'bg-indigo-100/80 text-slate-950 border-b-2 border-indigo-400 hover:bg-indigo-200/70',
    dotClass: 'bg-indigo-500',
  },
};

export function StatusBadge({ status, compact = false }: { status: Status | 'missing'; compact?: boolean }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center font-semibold tracking-tight whitespace-nowrap ${meta.tagClass} ${
        compact ? 'px-2 py-0.5 text-[12px]' : 'px-2.5 py-0.5 text-[12.5px]'
      }`}
    >
      {meta.label}
    </span>
  );
}
