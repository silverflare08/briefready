import { useEffect, useRef } from 'react';
import type { Finding } from '../engine';
import { STATUS_META } from './FindingBadges';

interface SourceViewerProps {
  text: string;
  findings: Finding[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

interface Segment {
  text: string;
  finding?: Finding;
}

function buildSegments(text: string, findings: Finding[]): Segment[] {
  const sorted = [...findings]
    .filter(f => f.start >= 0 && f.end <= text.length && f.end > f.start && text.slice(f.start, f.end) === f.quote)
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));

  const segments: Segment[] = [];
  let cursor = 0;

  for (const f of sorted) {
    if (f.start < cursor) continue;
    if (f.start > cursor) {
      segments.push({ text: text.slice(cursor, f.start) });
    }
    segments.push({ text: text.slice(f.start, f.end), finding: f });
    cursor = f.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }

  return segments;
}

export function SourceViewer({ text, findings, activeId, onSelect }: SourceViewerProps) {
  const spanRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (activeId && spanRefs.current[activeId]) {
      spanRefs.current[activeId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeId]);

  const segments = buildSegments(text, findings);

  return (
    <div
      className="whitespace-pre-wrap break-words text-[1.05rem] leading-[1.9] text-[#222222]"
      aria-label="Original message with highlighted phrases"
    >
      {segments.map((seg, i) => {
        if (!seg.finding) {
          return <span key={`plain-${i}`}>{seg.text}</span>;
        }
        const f = seg.finding;
        const meta = STATUS_META[f.status];
        const isActive = activeId === f.id;
        return (
          <button
            key={f.id}
            ref={el => {
              spanRefs.current[f.id] = el;
            }}
            type="button"
            onClick={() => onSelect(f.id)}
            aria-pressed={isActive}
            className={`inline border-0 px-1 py-0.5 text-left text-[1.05rem] leading-[1.9] ${meta.highlightStyle} ${
              isActive ? 'span-active' : ''
            }`}
          >
            {seg.text}
          </button>
        );
      })}
    </div>
  );
}
