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

  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (settledCount / total) * circumference;

  return (
    <section
      aria-label="Brief readiness meter"
      className="rounded-2xl border border-[#E3DDD0] bg-[#FFFDF9] p-4 shadow-[0_1px_2px_rgba(21,27,24,0.04)]"
    >
      <div className="flex items-center gap-3.5">
        {/* Crisp SVG ring paired with the plain field count */}
        <div className="relative h-14 w-14 shrink-0" aria-hidden="true">
          <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r={radius} fill="none" stroke="#ECE6D9" strokeWidth="5.5" />
            <circle
              cx="28"
              cy="28"
              r={radius}
              fill="none"
              stroke="#0F4C3A"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className="transition-all duration-500 ease-out"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold text-[#151B18]">
            {settledCount}/{total}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-[#151B18]">
              {settledCount} of {total} settled
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#526058]">
            {settledCount === total
              ? 'All core fields are settled and ready to confirm.'
              : `${unclearCount} unclear · ${missingCount} missing — click a chip to edit.`}
          </p>
        </div>
      </div>

      {/* Segmented bar */}
      <div
        className="mt-3.5 flex h-1.5 w-full gap-1 overflow-hidden rounded-full"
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
              className={`h-full flex-1 rounded-full transition-colors duration-300 ${
                isSettled ? 'bg-[#0F4C3A]' : isUnclear ? 'bg-[#D48A14]' : 'bg-[#F0CACA]'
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
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition hover:-translate-y-[0.5px] ${
                isSettled
                  ? 'border-[#BFE3CE] bg-[#ECF8F1] text-[#0E5434] hover:bg-[#DCF2E5]'
                  : isUnclear
                    ? 'border-[#F4D694] bg-[#FEF6E0] text-[#854D0E] hover:bg-[#FDEBC2]'
                    : 'border-[#F2CACA] bg-[#FFF4F4] text-[#9B2020] hover:bg-[#FDE6E6]'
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
    </section>
  );
}
