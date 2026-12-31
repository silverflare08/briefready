import { FIELDS, FIELD_LABELS, type Field } from '../engine';
import { Check, AlertTriangle, CircleDashed } from 'lucide-react';

interface ReadinessMeterProps {
  settled: Field[];
  unclearFields: Field[];
  missing: Field[];
  onSelectField?: (field: Field) => void;
}

export function ReadinessMeter({ settled, unclearFields, missing, onSelectField }: ReadinessMeterProps) {
  const total = FIELDS.length;
  const settledCount = settled.length;
  const unclearCount = unclearFields.filter(f => !settled.includes(f)).length;
  const missingCount = missing.length;

  return (
    <section
      aria-label="Brief readiness meter"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          {settledCount} of {total} settled
        </h2>
        <span className="text-xs font-medium text-slate-500">
          {settledCount === total
            ? 'Ready to confirm'
            : `${unclearCount + missingCount} open field${unclearCount + missingCount === 1 ? '' : 's'}`}
        </span>
      </div>

      {/* Segmented progress bar: plain visual count, not an unexplained percentage */}
      <div className="mt-3 flex h-2 w-full gap-1 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${settledCount} settled, ${unclearCount} unclear, ${missingCount} missing out of ${total} fields`}>
        {FIELDS.map(field => {
          const isSettled = settled.includes(field);
          const isUnclear = !isSettled && unclearFields.includes(field);
          return (
            <div
              key={field}
              title={`${FIELD_LABELS[field]}: ${isSettled ? 'Settled' : isUnclear ? 'Unclear' : 'Missing'}`}
              className={`h-full flex-1 rounded-full transition-colors ${
                isSettled ? 'bg-[#115E49]' : isUnclear ? 'bg-amber-400' : 'bg-rose-200'
              }`}
            />
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {FIELDS.map(field => {
          const isSettled = settled.includes(field);
          const isUnclear = !isSettled && unclearFields.includes(field);
          return (
            <button
              key={field}
              type="button"
              onClick={() => onSelectField?.(field)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                isSettled
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                  : isUnclear
                    ? 'border-amber-200 bg-amber-50/80 text-amber-800 hover:bg-amber-100'
                    : 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100'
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

      {(unclearCount > 0 || missingCount > 0) && (
        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
          Open:{' '}
          <span className="font-medium text-slate-700">
            {FIELDS.filter(f => !settled.includes(f))
              .map(f => FIELD_LABELS[f].toLowerCase())
              .join(', ')}
          </span>
        </p>
      )}
    </section>
  );
}
