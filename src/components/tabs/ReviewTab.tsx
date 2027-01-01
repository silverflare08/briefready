import { useEffect, useRef } from 'react';
import { FIELD_LABELS, type Field, type Finding, type Status } from '../../engine';
import { StatusText, STATUS_META } from '../FindingBadges';

interface ReviewTabProps {
  findings: Finding[];
  missing: Field[];
  looksLikeRequest?: boolean;
  activeFindingId: string | null;
  onSelectFinding: (id: string) => void;
  onRelabel: (id: string, status: Status) => void;
  onDismiss: (id: string) => void;
  onOpenQuestions: () => void;
}

function getAskClientText(f: Finding): string {
  if (f.status === 'excluded') return 'None. Listed as out of scope.';
  if (f.status === 'confirmed') {
    if (f.field === 'pages') return 'Which pages should be included?';
    return f.reason;
  }
  if (f.rule === 'conflicting values') return 'Two different values given — ask which one applies.';
  if (f.rule === 'negation may not apply') return 'Ask whether this should be included or left out.';
  if (f.rule === 'vague timing') return 'Ask for a specific target date.';
  if (f.rule === 'vague cost') return 'Ask for a budget range.';
  if (f.rule === 'subjective style') return 'Ask for one or two examples they like.';
  return 'Check manually so nothing is missed.';
}

export function ReviewTab({
  findings,
  missing,
  looksLikeRequest = true,
  activeFindingId,
  onSelectFinding,
  onRelabel,
  onDismiss,
  onOpenQuestions,
}: ReviewTabProps) {
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (activeFindingId && rowRefs.current[activeFindingId]) {
      rowRefs.current[activeFindingId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeFindingId]);

  const activeFinding = findings.find(f => f.id === activeFindingId) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[1.2rem] font-bold text-[#222222]">Review</h2>
        <p className="text-[0.88rem] text-[#444444]">
          Select any item to highlight its exact phrase in the original message.
        </p>
      </div>

      {!looksLikeRequest && (
        <div role="status" className="border border-[#c9d1d9] bg-[#ffefb8] px-3.5 py-2.5 text-[#222222]">
          <p className="font-bold">This doesn’t look like a project request.</p>
          <p className="mt-0.5 text-[0.9rem]">
            No deliverable, feature, budget, deadline, or style wording was recognised. Paste a message describing what
            should be built, or open a sample request.
          </p>
        </div>
      )}

      {/* Desktop / Tablet bordered table */}
      <div className="hidden border border-[#c9d1d9] sm:block">
        <table className="w-full border-collapse text-left text-[0.93rem]">
          <thead>
            <tr className="bg-[#eef2f6]">
              <th className="w-[125px] border-b border-r border-[#c9d1d9] px-3 py-2 font-bold text-[#222222]">
                Status
              </th>
              <th className="w-[38%] border-b border-r border-[#c9d1d9] px-3 py-2 font-bold text-[#222222]">
                From the message
              </th>
              <th className="border-b border-[#c9d1d9] px-3 py-2 font-bold text-[#222222]">
                Ask the client
              </th>
            </tr>
          </thead>
          <tbody>
            {findings.length === 0 && missing.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-5 text-center text-[#555555]">
                  No findings yet. Paste a client message and select Analyse request.
                </td>
              </tr>
            )}

            {findings.map(f => {
              const isSelected = activeFindingId === f.id;
              return (
                <tr
                  key={f.id}
                  ref={el => {
                    rowRefs.current[f.id] = el;
                  }}
                  onClick={() => onSelectFinding(f.id)}
                  className={`cursor-pointer border-b border-[#c9d1d9] align-top ${
                    isSelected ? 'bg-[#eef2f6]' : 'bg-white hover:bg-[#f7f9fb]'
                  }`}
                >
                  <td className="border-r border-[#c9d1d9] px-3 py-2 whitespace-nowrap">
                    <StatusText status={f.status} />
                  </td>
                  <td className="border-r border-[#c9d1d9] px-3 py-2 text-[#222222]">
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onSelectFinding(f.id);
                      }}
                      className="border-0 bg-transparent p-0 text-left text-[0.93rem] text-[#222222] underline decoration-[#c9d1d9] underline-offset-2 hover:decoration-[#1a55a6]"
                    >
                      “{f.quote}”
                    </button>
                    {f.field && (
                      <span className="ml-2 text-[0.82rem] text-[#555555]">({FIELD_LABELS[f.field]})</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-[#222222]">{getAskClientText(f)}</td>
                </tr>
              );
            })}

            {looksLikeRequest && missing.length > 0 && (
              <tr className="bg-white align-top">
                <td className="border-r border-[#c9d1d9] px-3 py-2 whitespace-nowrap">
                  <StatusText status="missing" />
                </td>
                <td className="border-r border-[#c9d1d9] px-3 py-2 text-[#222222]">
                  {missing.map(m => FIELD_LABELS[m]).join(', ')}
                </td>
                <td className="px-3 py-2 text-[#222222]">
                  Not mentioned yet.{' '}
                  <button type="button" onClick={onOpenQuestions} className="link-action py-0 text-[0.9rem]">
                    See client questions
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked card list (zero horizontal scrolling on 390px screens) */}
      <div className="divide-y divide-[#c9d1d9] border border-[#c9d1d9] sm:hidden">
        {findings.length === 0 && missing.length === 0 && (
          <p className="px-4 py-6 text-center text-[#555555]">
            No findings yet. Paste a client message and select Analyse request.
          </p>
        )}

        {findings.map(f => {
          const isSelected = activeFindingId === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onSelectFinding(f.id)}
              className={`block w-full border-0 px-4 py-3.5 text-left ${
                isSelected ? 'bg-[#eef2f6]' : 'bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <StatusText status={f.status} />
                {f.field && <span className="text-[0.85rem] text-[#555555]">{FIELD_LABELS[f.field]}</span>}
              </div>
              <p className="mt-1.5 text-[1rem] font-semibold text-[#222222]">“{f.quote}”</p>
              <p className="mt-1 text-[0.92rem] text-[#444444]">{getAskClientText(f)}</p>
            </button>
          );
        })}

        {looksLikeRequest && missing.length > 0 && (
          <div className="bg-white px-4 py-3.5">
            <StatusText status="missing" />
            <p className="mt-1.5 text-[1rem] font-semibold text-[#222222]">
              {missing.map(m => FIELD_LABELS[m]).join(', ')}
            </p>
            <p className="mt-1 text-[0.92rem] text-[#444444]">
              Not mentioned yet.{' '}
              <button type="button" onClick={onOpenQuestions} className="link-action">
                See client questions
              </button>
            </p>
          </div>
        )}
      </div>

      {/* Inline edit bar when a row/highlight is selected */}
      {activeFinding && (
        <div className="border border-[#c9d1d9] bg-[#eef2f6] p-4" aria-label="Change status for selected quote">
          <p className="text-[1rem] font-semibold text-[#222222]">
            Selected: “{activeFinding.quote}” ({STATUS_META[activeFinding.status].label})
          </p>
          <p className="mt-1 text-[0.95rem] text-[#444444]">{activeFinding.reason}</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <span className="text-[0.95rem] text-[#222222]">Change label:</span>
            {(['confirmed', 'excluded', 'unclear'] as Status[]).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => onRelabel(activeFinding.id, st)}
                className={activeFinding.status === st ? 'font-bold text-[#222222] underline' : 'link-action'}
              >
                {STATUS_META[st].label}
              </button>
            ))}
            <button type="button" onClick={() => onDismiss(activeFinding.id)} className="link-action sm:ml-auto">
              Remove this item
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
