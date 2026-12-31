import { FIELDS, FIELD_LABELS, type Field } from '../engine';

interface ReadinessMeterProps {
  settled: Field[];
  unclearFields: Field[];
  missing: Field[];
  compact?: boolean;
  onSelectField?: (field: Field) => void;
}

export function ReadinessMeter({
  settled,
  unclearFields,
  missing,
  compact = false,
  onSelectField,
}: ReadinessMeterProps) {
  const total = FIELDS.length;
  const settledCount = settled.length;
  const unclearCount = unclearFields.filter(f => !settled.includes(f)).length;
  const missingCount = missing.length;

  if (compact) {
    return (
      <div aria-label="Brief readiness" className="space-y-2">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="font-medium text-zinc-700">Readiness</span>
          <span className="tabular-nums font-medium text-zinc-500">
            {settledCount} / {total}
          </span>
        </div>
        <div
          className="flex h-1 w-full gap-0.5 overflow-hidden rounded-full bg-zinc-200/80"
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
                className={`h-full flex-1 transition-colors ${
                  isSettled ? 'bg-zinc-900' : isUnclear ? 'bg-amber-400' : 'bg-zinc-200'
                }`}
              />
            );
          })}
        </div>
        <p className="text-[11px] text-zinc-500">
          {settledCount === total ? 'All fields settled' : `${unclearCount + missingCount} open field${unclearCount + missingCount === 1 ? '' : 's'}`}
        </p>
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
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isSettled ? 'bg-emerald-600' : isUnclear ? 'bg-amber-500' : 'bg-red-500'
              }`}
              aria-hidden="true"
            />
            <span>{FIELD_LABELS[field]}</span>
          </button>
        );
      })}
    </div>
  );
}
