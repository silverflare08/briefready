import type { Status } from '../engine';
import { CheckCircle2, Ban, AlertTriangle, HelpCircle, CircleDashed } from 'lucide-react';

export const STATUS_META: Record<
  Status | 'missing',
  {
    label: string;
    badgeClass: string;
    highlightClass: string;
    borderClass: string;
    dotClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    highlightClass: 'bg-emerald-100/90 text-emerald-950 border-b-2 border-emerald-500 hover:bg-emerald-200/80',
    borderClass: 'border-emerald-200 bg-emerald-50/40',
    dotClass: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  excluded: {
    label: 'Excluded',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    highlightClass: 'bg-slate-200/80 text-slate-700 line-through decoration-slate-500 border-b-2 border-slate-400 hover:bg-slate-300/70',
    borderClass: 'border-slate-300 bg-slate-50/70',
    dotClass: 'bg-slate-500',
    Icon: Ban,
  },
  unclear: {
    label: 'Unclear',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    highlightClass: 'bg-amber-100/95 text-amber-950 border-b-2 border-amber-500 hover:bg-amber-200/80',
    borderClass: 'border-amber-200 bg-amber-50/40',
    dotClass: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  missing: {
    label: 'Missing',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    highlightClass: '',
    borderClass: 'border-rose-200 bg-rose-50/40',
    dotClass: 'bg-rose-500',
    Icon: CircleDashed,
  },
  review: {
    label: 'Your review',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    highlightClass: 'bg-violet-100/90 text-violet-950 border-b-2 border-violet-400 hover:bg-violet-200/80',
    borderClass: 'border-violet-200 bg-violet-50/40',
    dotClass: 'bg-violet-500',
    Icon: HelpCircle,
  },
};

export function StatusBadge({ status, compact = false }: { status: Status | 'missing'; compact?: boolean }) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap ${meta.badgeClass} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
