import { FIELDS, FIELD_LABELS, type Field } from '../engine';
import { Check, AlertTriangle, CircleDashed } from 'lucide-react';

interface ReadinessMeterProps {
  settled: Field[];
  unclearFields: Field[];
  missing: Field[];
  variant?: 'sidebar' | 'panel';
  onSelectField?: (field: Field) => void;
}

export function ReadinessMeter({
  settled,
  unclearFields,
  missing,
  variant = 'panel',
  onSelectField,
}: ReadinessMeterProps) {
  const total = FIELDS.length;
  const settledCount = settled.length;
  const unclearCount = unclearFields.filter(f => !settled.includes(f)).length;
  const missingCount = missing.length;

  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (settledCount / total) * circumference;

  if (variant === 'sidebar') {
    return (
      <div
        aria-label="Brief readiness"
        className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-slate-200"
      >
        <div className="flex items-center gap-3">
          <div className="relative h-12 w-12 shrink-0" aria-hidden="true">
            <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r={radius} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="4.5" />
              <circle
                cx="24"
                cy="24"
                r={radius}
                fill="none"
                stroke="#6366f1"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                className="transition-all duration-500 ease-out"
              />
            </svg>
            <span className="tabular-nums absolute inset-0 flex items-center justify-center text-[11px] font-bold text-white">
              {settledCount}/{total}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">
              {settledCount} of {total} settled
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {unclearCount > 0 ? `${unclearCount} unclear` : '0 unclear'} · {missingCount} missing
            </p>
          </div>
        </div>
        <div
          className="mt-2.5 flex h-1 w-full gap-0.5 overflow-hidden rounded-full"
          role="img"
          aria-label={`${settledCount} settled, ${unclearCount} unclear, ${missingCount} missing out of ${total} fields`}
        >
          {FIELDS.map(field => {
            const isSettled = settled.includes(field);
            const isUnclear = !isSettled && unclearFields.includes(field);
            return (
              <div
                key={field}
                title={`${FIELD_LABELS[field]}: ${isSettled ? 'Settled' : isUnclear ? 'Unclear' : 'Missing'}`}
                className={`h-full flex-1 rounded-full ${
                  isSettled ? 'bg-indigo-400' : isUnclear ? 'bg-amber-400' : 'bg-slate-700'
                }`}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Brief field status">
      {FIELDS.map(field => {
        const isSettled = settled.includes(field);
        const isUnclear = !isSettled && unclearFields.includes(field);
        return (
          <button
            key={field}
            type="button"
            onClick={() => onSelectField?.(field)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              isSettled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : isUnclear
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            {isSettled ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : isUnclear ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <CircleDashed className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{FIELD_LABELS[field]}</span>
          </button>
        );
      })}
    </div>
  );
}
