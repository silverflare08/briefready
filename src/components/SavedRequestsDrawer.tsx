import { FIELDS, type BriefDraft, type ClientQuestion, type Status } from '../engine';
import type { ChecklistItem } from './tabs/ChecklistTab';

export interface SavedRequest {
  id: string;
  title: string;
  updatedAt: string;
  sourceText: string;
  settledCount: number;
  statusOverrides: Record<string, Status>;
  dismissedFindings: string[];
  brief: BriefDraft | null;
  checklist: ChecklistItem[];
  dismissedQuestions: string[];
  deselectedQuestions: string[];
  customQuestions: ClientQuestion[];
}

interface SavedRequestsDrawerProps {
  open: boolean;
  items: SavedRequest[];
  currentId: string | null;
  onClose: () => void;
  onOpen: (item: SavedRequest) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

function formatSavedTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function SavedRequestsDrawer({
  open,
  items,
  currentId,
  onClose,
  onOpen,
  onDelete,
  onClearAll,
}: SavedRequestsDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved requests"
      className="no-print fixed inset-0 z-50 flex justify-end bg-[#1f3a5f]/35"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-[460px] flex-col border-l border-[#c9d1d9] bg-white"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#c9d1d9] bg-[#eef2f6] px-5 py-4">
          <div>
            <h2 className="text-[1.2rem] font-bold text-[#222222]">Saved requests ({items.length})</h2>
            <p className="text-[0.86rem] text-[#555555]">Stored locally in this browser.</p>
          </div>
          <button type="button" onClick={onClose} className="btn-secondary min-h-[40px] px-4">
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <p className="px-5 py-8 text-[1rem] text-[#555555]">
              No saved requests yet. Any message you analyse is automatically saved here so it is not lost when you
              start a new one.
            </p>
          ) : (
            <ul className="divide-y divide-[#c9d1d9]">
              {items.map(item => {
                const isCurrent = item.id === currentId;
                return (
                  <li
                    key={item.id}
                    className={`px-5 py-4 ${isCurrent ? 'bg-[#eef2f6]' : 'bg-white hover:bg-[#f7f9fb]'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[1rem] font-bold text-[#222222]">
                          {item.title}
                          {isCurrent && (
                            <span className="ml-2 text-[0.82rem] font-semibold text-[#1d6b35]">(Open)</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[0.86rem] text-[#555555]">
                          {item.settledCount} of {FIELDS.length} settled · {formatSavedTime(item.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => onOpen(item)}
                        className="link-action font-semibold"
                      >
                        {isCurrent ? 'Back to request' : 'Open request'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="link-action text-[#a32015] hover:text-[#7c170f]"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#c9d1d9] bg-[#eef2f6] px-5 py-3.5 text-right">
            <button
              type="button"
              onClick={onClearAll}
              className="link-action text-[#a32015] hover:text-[#7c170f]"
            >
              Delete all saved requests
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
