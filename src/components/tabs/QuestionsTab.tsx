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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[1.2rem] font-bold text-[#222222]">Questions</h2>
          <p className="text-[0.88rem] text-[#444444]">
            Ordered by priority. Uncheck any question you do not want to copy.
          </p>
        </div>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onCopy(buildQuestionsText(selected), 'Client questions')}
            className="btn-primary min-h-[40px] px-4 text-[0.94rem]"
          >
            Copy questions ({selected.length})
          </button>
        )}
      </div>

      {questions.length === 0 ? (
        <div className="border border-[#c9d1d9] bg-[#eef2f6] p-3.5 text-[0.94rem] text-[#222222]">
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
              <li key={q.id} className="px-3.5 py-2.5">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleSelect(q.id)}
                    aria-label={`Include question: ${q.question}`}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#2b6b3f]"
                  />
                  <div className={`min-w-0 flex-1 ${isChecked ? '' : 'opacity-60'}`}>
                    <p className="text-[0.95rem] font-semibold text-[#222222]">{q.question}</p>
                    <p className="text-[0.82rem] text-[#555555]">
                      <span className={prio.cls}>{prio.text}</span> — {q.reason}
                    </p>
                  </div>
                  <button type="button" onClick={() => onDelete(q.id)} className="link-action py-0 shrink-0 text-[0.86rem]">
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
          className="field-input min-h-[38px] flex-1 py-1.5 text-[0.94rem]"
          aria-label="Add your own question for the client"
        />
        <button type="button" onClick={handleAdd} className="btn-secondary min-h-[38px] shrink-0 px-4 text-[0.94rem]">
          Add question
        </button>
      </div>
    </div>
  );
}
