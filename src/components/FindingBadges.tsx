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
    badgeClass: 'bg-[#E3F5EB] text-[#0D5434] border-[#B4DFC7]',
    highlightClass: 'bg-[#D7F0E2] text-[#0A3C26] border-b-2 border-[#16794B] hover:bg-[#C3E8D3]',
    borderClass: 'border-[#C5E5D3] bg-[#F2FBF6]',
    dotClass: 'bg-[#16794B]',
    Icon: CheckCircle2,
  },
  excluded: {
    label: 'Excluded',
    badgeClass: 'bg-[#ECEEF0] text-[#3B444E] border-[#CBD2D9]',
    highlightClass: 'bg-[#E6E9ED] text-[#3E4852] line-through decoration-[#5E6873] border-b-2 border-[#7B8794] hover:bg-[#D8DEE4]',
    borderClass: 'border-[#D5DBE1] bg-[#F6F7F8]',
    dotClass: 'bg-[#616E7C]',
    Icon: Ban,
  },
  unclear: {
    label: 'Unclear',
    badgeClass: 'bg-[#FEF3D8] text-[#854D0E] border-[#F6D38A]',
    highlightClass: 'bg-[#FDEBC2] text-[#6B3D08] border-b-2 border-[#D48A14] hover:bg-[#FBDFA0]',
    borderClass: 'border-[#F5D89B] bg-[#FFFAF0]',
    dotClass: 'bg-[#D48A14]',
    Icon: AlertTriangle,
  },
  missing: {
    label: 'Missing',
    badgeClass: 'bg-[#FDE8E8] text-[#9B2020] border-[#F4C2C2]',
    highlightClass: '',
    borderClass: 'border-[#F3CCCC] bg-[#FFF5F5]',
    dotClass: 'bg-[#C93B3B]',
    Icon: CircleDashed,
  },
  review: {
    label: 'Your review',
    badgeClass: 'bg-[#EFEAFC] text-[#4C3299] border-[#D0C4F5]',
    highlightClass: 'bg-[#EAE4FA] text-[#3B247D] border-b-2 border-[#7657D6] hover:bg-[#DDD4F7]',
    borderClass: 'border-[#D8CEF6] bg-[#F8F6FE]',
    dotClass: 'bg-[#7657D6]',
    Icon: HelpCircle,
  },
};

export function StatusBadge({ status, compact = false }: { status: Status | 'missing'; compact?: boolean }) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${meta.badgeClass} ${
        compact ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-0.5 text-[11.5px]'
      }`}
    >
      <Icon className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
