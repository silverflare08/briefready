import type { Status } from '../engine';

export const STATUS_META: Record<
  Status | 'missing',
  {
    label: string;
    badgeClass: string;
    highlightClass: string;
    dotClass: string;
    textClass: string;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    badgeClass: 'bg-zinc-50 text-zinc-700 border-zinc-200',
    highlightClass: 'bg-emerald-50/90 text-zinc-900 border-b border-emerald-500/80 hover:bg-emerald-100/80',
    dotClass: 'bg-emerald-600',
    textClass: 'text-emerald-700',
  },
  excluded: {
    label: 'Excluded',
    badgeClass: 'bg-zinc-50 text-zinc-600 border-zinc-200',
    highlightClass: 'bg-zinc-100 text-zinc-500 line-through decoration-zinc-400 border-b border-zinc-400 hover:bg-zinc-200/70',
    dotClass: 'bg-zinc-400',
    textClass: 'text-zinc-500',
  },
  unclear: {
    label: 'Unclear',
    badgeClass: 'bg-zinc-50 text-zinc-700 border-zinc-200',
    highlightClass: 'bg-amber-50 text-zinc-900 border-b border-amber-500/80 hover:bg-amber-100/80',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700',
  },
  missing: {
    label: 'Missing',
    badgeClass: 'bg-zinc-50 text-zinc-700 border-zinc-200',
    highlightClass: '',
    dotClass: 'bg-red-500',
    textClass: 'text-red-700',
  },
  review: {
    label: 'Review',
    badgeClass: 'bg-zinc-50 text-zinc-700 border-zinc-200',
    highlightClass: 'bg-violet-50/80 text-zinc-900 border-b border-violet-400/90 hover:bg-violet-100/70',
    dotClass: 'bg-violet-500',
    textClass: 'text-violet-700',
  },
};

export function StatusBadge({ status, compact = false }: { status: Status | 'missing'; compact?: boolean }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap ${meta.badgeClass} ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-[11.5px]'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
