import { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { STATUS_META, StatusBadge } from './FindingBadges';
import type { Status } from '../engine';

interface DemoToken {
  id: string;
  text: string;
  status: Status;
  rule: string;
  note: string;
  span: string;
}

const DEMO_TOKENS: DemoToken[] = [
  {
    id: 'simple',
    text: 'simple',
    status: 'unclear',
    rule: 'subjective style',
    note: 'Flagged for reference examples — "simple" means different things to different clients.',
    span: '7–13',
  },
  {
    id: 'pages',
    text: '5-page',
    status: 'confirmed',
    rule: 'page count',
    note: 'Verified exact count. Generates a follow-up question asking which 5 pages.',
    span: '14–20',
  },
  {
    id: 'menu',
    text: 'online menu',
    status: 'confirmed',
    rule: 'feature word',
    note: 'Confirmed feature added straight to the brief and deliverable checklist.',
    span: '41–52',
  },
  {
    id: 'blog',
    text: 'blog',
    status: 'excluded',
    rule: 'negation',
    note: 'Preceded by "no" in the same clause — automatically kept out of scope.',
    span: '57–61',
  },
  {
    id: 'asap',
    text: 'ASAP',
    status: 'unclear',
    rule: 'vague timing',
    note: 'Signals urgency without a date. Prompts a high-priority launch date question.',
    span: '70–74',
  },
  {
    id: 'grandma',
    text: "Grandma's recipes should feel special.",
    status: 'review',
    rule: 'no rule matched',
    note: 'Kept visible for human review instead of being silently dropped.',
    span: '76–114',
  },
];

export function HeroPreview({ onTrySample }: { onTrySample: () => void }) {
  const [selected, setSelected] = useState<string>('asap');
  const current = DEMO_TOKENS.find(t => t.id === selected) ?? DEMO_TOKENS[0];

  const renderBtn = (id: string) => {
    const tok = DEMO_TOKENS.find(t => t.id === id)!;
    const meta = STATUS_META[tok.status];
    const active = selected === id;
    return (
      <button
        key={id}
        type="button"
        onMouseEnter={() => setSelected(id)}
        onClick={() => setSelected(id)}
        className={`rounded-[5px] px-1.5 py-0.5 font-medium transition-all ${meta.highlightClass} ${
          active ? 'ring-2 ring-[#0F4C3A] ring-offset-1 ring-offset-[#FFFDF9]' : ''
        }`}
      >
        {tok.text}
      </button>
    );
  };

  return (
    <div className="animate-enter-delay-1 relative rounded-3xl border border-[#E3DDD0] bg-[#FFFDF9] p-5 shadow-[0_18px_50px_-24px_rgba(15,44,34,0.22)]">
      {/* Window chrome */}
      <div className="flex items-center justify-between border-b border-[#EFEAE0] pb-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#E6CFCB]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#EFE0BC]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#C7E0D0]" />
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-[#526058]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#0F4C3A]" aria-hidden="true" />
          Interactive preview · hover a quote
        </span>
      </div>

      {/* Interactive message */}
      <p className="mt-4 text-[15px] leading-[1.95] text-[#1C2420]">
        Need a {renderBtn('simple')} {renderBtn('pages')} bakery site with an {renderBtn('menu')}, no{' '}
        {renderBtn('blog')}, launch {renderBtn('asap')}. {renderBtn('grandma')}
      </p>

      {/* Live inspector readout */}
      <div className="mt-4 rounded-2xl border border-[#E8E2D5] bg-[#F8F6F1] p-3.5 transition-all">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusBadge status={current.status} compact />
            <span className="text-xs font-bold text-[#151B18]">{current.rule}</span>
          </div>
          <span className="font-mono text-[10.5px] text-[#0F4C3A]">span [{current.span}]</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#46544D]">{current.note}</p>
      </div>

      <div className="mt-3.5 flex items-center justify-between pt-1">
        <span className="text-[11px] font-semibold text-[#526058]">3 of 7 fields settled</span>
        <button
          type="button"
          onClick={onTrySample}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#0F4C3A] transition hover:gap-1.5"
        >
          Open in workspace
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
