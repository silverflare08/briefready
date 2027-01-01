import { useState } from 'react';
import { buildQuestionsText, type ClientQuestion } from '../../engine';

interface QuestionsTabProps {
  questions: ClientQuestion[];
  deselectedIds: string[];
  looksLikeRequest?: boolean;
  onToggleSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onAdd: (question: string) => void;
  onCopy: (content: string, label: string) => void;
}

const PRIORITY_LABEL: Record<ClientQuestion['priority'], { text: string; cls: string }> = {
  high: { text: 'High priority', cls: 'text-[#a32015] font-semibold' },
  medium: { text: 'Medium priority', cls: 'text-[#8a5a00] font-semibold' },
  low: { text: 'Low priority', cls: 'text-[#555555] font-semibold' },
};

export function QuestionsTab({
  questions,
  deselectedIds,
  looksLikeRequest = true,
  onToggleSelect,
  onDelete,
  onAdd,
  onCopy,
}: QuestionsTabProps) {
  const [newQuestion, setNewQuestion] = useState('');
  const selected = questions.filter(q => !deselectedIds.includes(q.id));

  const handleAdd = () => {
    const trimmed = newQuestion.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewQuestion('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold text-[#222222]">Questions</h2>
          <p className="mt-1 text-[16px] text-[#444444]">
            Ordered by priority with repeats removed. Uncheck any question you do not want to copy.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onCopy(buildQuestionsText(selected), 'Client questions')}
          className="btn-primary"
        >
          Copy client questions ({selected.length})
        </button>
      </div>

      {questions.length === 0 ? (
        <div className="border border-[#c9d1d9] bg-[#eef2f6] p-4 text-[16px] text-[#222222]">
          {looksLikeRequest ? (
            'No open questions left.'
          ) : (
            <>
              <strong>This doesn’t look like a project request.</strong> No client questions were generated because
              nothing in the message was recognised as project scope.
            </>
          )}
        </div>
      ) : (
        <ol className="divide-y divide-[#c9d1d9] border border-[#c9d1d9] bg-white">
          {questions.map(q => {
            const isChecked = !deselectedIds.includes(q.id);
            const prio = PRIORITY_LABEL[q.priority];
            return (
              <li key={q.id} className="p-4">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelect(q.id)}
                    aria-label={`Include question: ${q.question}`}
                    className="mt-1 h-5 w-5 shrink-0 accent-[#2b6b3f]"
                  />
                  <div className={`min-w-0 flex-1 ${isChecked ? '' : 'opacity-60'}`}>
                    <p className="text-[16px] font-semibold text-[#222222]">{q.question}</p>
                    <p className="mt-1 text-[14px] text-[#555555]">
                      <span className={prio.cls}>{prio.text}</span> — {q.reason}
                    </p>
                  </div>
                  <button type="button" onClick={() => onDelete(q.id)} className="link-action shrink-0">
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newQuestion}
          onChange={e => setNewQuestion(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') handleAdd();
          }}
          placeholder="Add your own question for the client"
          className="field-input flex-1"
          aria-label="Add your own question for the client"
        />
        <button type="button" onClick={handleAdd} className="btn-secondary shrink-0">
          Add question
        </button>
      </div>
    </div>
  );
}
