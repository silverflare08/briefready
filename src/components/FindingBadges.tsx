import type { Status } from '../engine';

export const STATUS_META: Record<
  Status | 'missing',
  {
    label: string;
    textClass: string;
    highlightStyle: string;
  }
> = {
  confirmed: {
    label: 'Confirmed',
    textClass: 'text-[#1d6b35] font-semibold',
    highlightStyle: 'bg-[#d5efd9] text-[#222222] underline decoration-[#1d6b35] decoration-2 underline-offset-2',
  },
  excluded: {
    label: 'Out of scope',
    textClass: 'text-[#555555] font-semibold',
    highlightStyle: 'bg-[#e3e3e3] text-[#444444] line-through decoration-[#555555]',
  },
  unclear: {
    label: 'Unclear',
    textClass: 'text-[#8a5a00] font-semibold',
    highlightStyle: 'bg-[#ffefb8] text-[#222222] underline decoration-[#8a5a00] decoration-2 underline-offset-2',
  },
  missing: {
    label: 'Missing',
    textClass: 'text-[#a32015] font-semibold',
    highlightStyle: '',
  },
  review: {
    label: 'Needs review',
    textClass: 'text-[#8a5a00] font-semibold',
    highlightStyle: 'bg-[#ffefb8] text-[#222222] underline decoration-[#8a5a00] decoration-dotted decoration-2 underline-offset-2',
  },
};

export function StatusText({ status }: { status: Status | 'missing' }) {
  return <span className={STATUS_META[status].textClass}>{STATUS_META[status].label}</span>;
}
