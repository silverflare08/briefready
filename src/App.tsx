import { useEffect, useMemo, useRef, useState } from 'react';
import {
  analyze,
  buildClientEmail,
  buildInitialBrief,
  buildMarkdownBrief,
  FIELD_LABELS,
  FIELDS,
  MAX_INPUT_LENGTH,
  type BriefDraft,
  type ClientQuestion,
  type Field,
  type Finding,
  type Status,
} from './engine';
import { SAMPLE_REQUESTS } from './samples';
import { BriefReadyLogo } from './components/Logo';
import { SourceViewer } from './components/SourceViewer';
import { STATUS_META } from './components/FindingBadges';
import { ReviewTab } from './components/tabs/ReviewTab';
import { BriefTab } from './components/tabs/BriefTab';
import { ChecklistTab, type ChecklistItem } from './components/tabs/ChecklistTab';
import { QuestionsTab } from './components/tabs/QuestionsTab';
import { ExportTab } from './components/tabs/ExportTab';

const STORAGE_KEY = 'briefready_app_v6';

type TabId = 'review' | 'brief' | 'checklist' | 'questions' | 'export';

interface PersistedState {
  sourceText: string;
  hasAnalyzed: boolean;
  statusOverrides: Record<string, Status>;
  dismissedFindings: string[];
  brief: BriefDraft | null;
  checklist: ChecklistItem[];
  dismissedQuestions: string[];
  deselectedQuestions: string[];
  customQuestions: ClientQuestion[];
}

function loadState(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedState;
  } catch {
    return null;
  }
}

function buildChecklist(findings: Finding[], openFields: Field[]): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const seen = new Set<string>();

  for (const f of findings) {
    if (f.status === 'confirmed') {
      const label = f.field ? `${FIELD_LABELS[f.field]}: “${f.quote}”` : f.quote;
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        items.push({ id: `chk-${f.id}`, label, checked: false, source: 'engine', kind: 'deliverable' });
      }
    }
  }

  for (const f of findings) {
    if (f.status === 'excluded') {
      const label = `Out of scope: “${f.quote}”`;
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        items.push({ id: `chk-ex-${f.id}`, label, checked: false, source: 'engine', kind: 'excluded' });
      }
    }
  }

  for (const field of openFields) {
    items.push({
      id: `chk-open-${field}`,
      label: `Clarify ${FIELD_LABELS[field].toLowerCase()}`,
      checked: false,
      source: 'engine',
      kind: 'open',
    });
  }

  return items;
}

export default function App() {
  const saved = useMemo(() => loadState(), []);

  const [sourceText, setSourceText] = useState(saved?.sourceText ?? '');
  const [hasAnalyzed, setHasAnalyzed] = useState(saved?.hasAnalyzed ?? false);
  const [editingSource, setEditingSource] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('review');
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, Status>>(saved?.statusOverrides ?? {});
  const [dismissedFindings, setDismissedFindings] = useState<string[]>(saved?.dismissedFindings ?? []);
  const [brief, setBrief] = useState<BriefDraft | null>(saved?.brief ?? null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(saved?.checklist ?? []);
  const [dismissedQuestions, setDismissedQuestions] = useState<string[]>(saved?.dismissedQuestions ?? []);
  const [deselectedQuestions, setDeselectedQuestions] = useState<string[]>(saved?.deselectedQuestions ?? []);
  const [customQuestions, setCustomQuestions] = useState<ClientQuestion[]>(saved?.customQuestions ?? []);
  const [inputError, setInputError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const rawResult = useMemo(() => analyze(sourceText), [sourceText]);

  const findings = useMemo<Finding[]>(() => {
    return rawResult.findings
      .filter(f => !dismissedFindings.includes(f.id))
      .map(f => {
        const override = statusOverrides[f.id];
        if (!override || override === f.status) return f;
        return {
          ...f,
          status: override,
          reason: `Changed from ${STATUS_META[f.status].label} to ${STATUS_META[override].label}.`,
        };
      });
  }, [rawResult.findings, statusOverrides, dismissedFindings]);

  const readiness = useMemo(() => {
    const settled = FIELDS.filter(field => {
      const manualVal = brief?.fields[field]?.trim();
      if (manualVal && !manualVal.toLowerCase().startsWith('to be confirmed')) return true;
      const own = findings.filter(f => f.field === field);
      return own.some(f => f.status === 'confirmed' || f.status === 'excluded') && !own.some(f => f.status === 'unclear');
    });
    const unclearFields = FIELDS.filter(field => {
      if (settled.includes(field)) return false;
      return findings.some(f => f.field === field && f.status === 'unclear');
    });
    const missing = FIELDS.filter(field => !settled.includes(field) && !unclearFields.includes(field));
    const open = FIELDS.filter(f => !settled.includes(f));
    return { settled, unclearFields, missing, open };
  }, [findings, brief]);

  const allQuestions = useMemo(
    () => [...rawResult.questions, ...customQuestions].filter(q => !dismissedQuestions.includes(q.id)),
    [rawResult.questions, customQuestions, dismissedQuestions],
  );

  const selectedQuestions = useMemo(
    () => allQuestions.filter(q => !deselectedQuestions.includes(q.id)),
    [allQuestions, deselectedQuestions],
  );

  const effectiveBrief: BriefDraft = useMemo(() => brief ?? buildInitialBrief(rawResult), [brief, rawResult]);

  // Autosave to localStorage
  useEffect(() => {
    const payload: PersistedState = {
      sourceText,
      hasAnalyzed,
      statusOverrides,
      dismissedFindings,
      brief,
      checklist,
      dismissedQuestions,
      deselectedQuestions,
      customQuestions,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [
    sourceText,
    hasAnalyzed,
    statusOverrides,
    dismissedFindings,
    brief,
    checklist,
    dismissedQuestions,
    deselectedQuestions,
    customQuestions,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA'].includes(target.tagName);
      if (e.key === 'Escape') {
        setActiveFindingId(null);
        return;
      }
      if (!hasAnalyzed || isTyping || activeTab !== 'review' || findings.length === 0) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const idx = findings.findIndex(f => f.id === activeFindingId);
        setActiveFindingId(findings[(idx + 1) % findings.length].id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const idx = findings.findIndex(f => f.id === activeFindingId);
        setActiveFindingId(findings[(idx - 1 + findings.length) % findings.length].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasAnalyzed, activeTab, findings, activeFindingId]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(t);
  }, [notice]);

  const showNotice = (msg: string) => setNotice(msg);

  const handleAnalyze = (textToAnalyze?: string) => {
    const target = textToAnalyze ?? sourceText;
    if (!target.trim()) {
      setInputError('Paste a client message or pick a sample request first.');
      composerRef.current?.focus();
      return;
    }
    if (target.length > MAX_INPUT_LENGTH) {
      setInputError(`Message is too long. Maximum length is ${MAX_INPUT_LENGTH.toLocaleString()} characters.`);
      return;
    }
    setInputError(null);
    const res = analyze(target);
    setSourceText(target);
    setHasAnalyzed(true);
    setEditingSource(false);
    setStatusOverrides({});
    setDismissedFindings([]);
    setDismissedQuestions([]);
    setDeselectedQuestions([]);
    setCustomQuestions([]);
    setActiveFindingId(null);
    setBrief(buildInitialBrief(res));
    setChecklist(buildChecklist(res.findings, res.open));
    setActiveTab('review');
  };

  const handleReset = () => {
    if (hasAnalyzed && sourceText.trim().length > 0) {
      const ok = window.confirm('Start a new request? This clears your current message and saved edits.');
      if (!ok) return;
    }
    setSourceText('');
    setHasAnalyzed(false);
    setEditingSource(false);
    setActiveFindingId(null);
    setStatusOverrides({});
    setDismissedFindings([]);
    setBrief(null);
    setChecklist([]);
    setDismissedQuestions([]);
    setDeselectedQuestions([]);
    setCustomQuestions([]);
    setInputError(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setTimeout(() => composerRef.current?.focus(), 40);
  };

  const handleSelectFinding = (id: string, switchTab = false) => {
    setActiveFindingId(id);
    if (switchTab) setActiveTab('review');
  };

  const handleRelabel = (id: string, status: Status) => {
    setStatusOverrides(prev => ({ ...prev, [id]: status }));
    showNotice(`Updated label to ${STATUS_META[status].label}.`);
  };

  const handleDismissFinding = (id: string) => {
    setDismissedFindings(prev => [...prev, id]);
    if (activeFindingId === id) setActiveFindingId(null);
    showNotice('Item removed from review.');
  };

  const handleCopy = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showNotice(`${label} copied.`);
    } catch {
      showNotice('Could not copy automatically. Select the text and copy it manually.');
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, selectedQuestions);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'briefready-brief.md';
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Downloaded briefready-brief.md.');
  };

  const handleUpdateField = (field: Field, value: string) => {
    setBrief(prev => {
      const base = prev ?? buildInitialBrief(rawResult);
      return { ...base, fields: { ...base.fields, [field]: value } };
    });
  };

  const handleAddNote = (note: string) => {
    setBrief(prev => {
      const base = prev ?? buildInitialBrief(rawResult);
      return { ...base, manualNotes: [...base.manualNotes, note] };
    });
  };

  const handleRemoveNote = (index: number) => {
    setBrief(prev => {
      const base = prev ?? buildInitialBrief(rawResult);
      return { ...base, manualNotes: base.manualNotes.filter((_, i) => i !== index) };
    });
  };

  const handleToggleChecklist = (id: string) => {
    setChecklist(prev => prev.map(c => (c.id === id ? { ...c, checked: !c.checked } : c)));
  };

  const handleAddChecklist = (label: string) => {
    setChecklist(prev => [
      ...prev,
      { id: `chk-manual-${Date.now()}`, label, checked: false, source: 'manual', kind: 'deliverable' },
    ]);
  };

  const handleAddQuestion = (question: string) => {
    setCustomQuestions(prev => [
      ...prev,
      {
        id: `q-custom-${Date.now()}`,
        priority: 'medium',
        category: 'review',
        question,
        reason: 'Added by you',
      },
    ]);
  };

  const clientEmail = useMemo(
    () => buildClientEmail(effectiveBrief, selectedQuestions),
    [effectiveBrief, selectedQuestions],
  );

  const markdownBrief = useMemo(
    () => buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, selectedQuestions),
    [sourceText, effectiveBrief, readiness.settled.length, selectedQuestions],
  );

  const tabs: { id: TabId; label: string }[] = [
    { id: 'review', label: 'Review' },
    { id: 'brief', label: 'Brief' },
    { id: 'checklist', label: 'Checklist' },
    { id: 'questions', label: `Questions (${selectedQuestions.length})` },
    { id: 'export', label: 'Export' },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#222222]">
      {/* Navy top header with BriefReady logo */}
      <header className="no-print bg-[#1f3a5f] text-white">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-10">
          <a
            href="#top"
            onClick={e => {
              e.preventDefault();
              if (hasAnalyzed) handleReset();
            }}
            className="flex items-center gap-3 text-white no-underline hover:opacity-95"
          >
            <BriefReadyLogo size={40} />
            <div>
              <span className="block text-[1.45rem] font-bold leading-none tracking-tight text-white">
                BriefReady
              </span>
              <span className="mt-0.5 block text-[0.86rem] text-[#dce6f2]">
                Turn a client message into a clear brief with exact quotes.
              </span>
            </div>
          </a>

          {hasAnalyzed && (
            <button type="button" onClick={handleReset} className="header-link">
              New request
            </button>
          )}
        </div>
      </header>

      <main id="top" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="no-print mb-5 border border-[#c9d1d9] bg-[#eef2f6] px-4 py-3 text-[0.98rem] text-[#222222]"
          >
            {notice}
          </div>
        )}

        {!hasAnalyzed ? (
          /* ===================== BALANCED 50/50 LANDING PAGE ===================== */
          <div className="space-y-7">
            <div className="border-b border-[#c9d1d9] pb-5">
              <h1 className="text-[1.85rem] font-bold leading-tight text-[#222222] sm:text-[2.1rem]">
                Review a client project request
              </h1>
              <p className="mt-2 max-w-[78ch] text-[1.02rem] text-[#444444]">
                Paste a message from email or chat. BriefReady keeps the original text visible, marks what is confirmed,
                out of scope, unclear, or missing, and prepares questions to send before you quote. Everything stays in
                your browser.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
              {/* Left column (7/12): Message input */}
              <section className="flex flex-col border border-[#c9d1d9] bg-[#eef2f6] p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="client-request-input" className="text-[1.15rem] font-bold text-[#222222]">
                    Client message
                  </label>
                  <span className="text-[0.88rem] text-[#555555]">
                    {sourceText.length.toLocaleString()} of {MAX_INPUT_LENGTH.toLocaleString()} characters
                  </span>
                </div>

                <textarea
                  ref={composerRef}
                  id="client-request-input"
                  rows={9}
                  value={sourceText}
                  onChange={e => {
                    setSourceText(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  onKeyDown={e => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAnalyze();
                  }}
                  placeholder="Paste a client message here. For example: Need a simple 5-page bakery site with an online menu, no blog, budget is 20k, launch ASAP."
                  className="field-input mt-3 flex-1 resize-y"
                />

                {inputError && (
                  <p role="alert" className="mt-2.5 text-[0.98rem] font-semibold text-[#a32015]">
                    {inputError}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <button type="button" onClick={() => handleAnalyze()} className="btn-primary w-full sm:w-auto">
                    Analyse request
                  </button>
                  <span className="text-[0.88rem] text-[#555555]">
                    Shortcut: Ctrl+Enter. Nothing leaves this device.
                  </span>
                </div>
              </section>

              {/* Right column (5/12): Sample requests */}
              <section className="flex flex-col border border-[#c9d1d9] bg-white lg:col-span-5">
                <div className="border-b border-[#c9d1d9] bg-[#eef2f6] px-5 py-3.5">
                  <h2 className="text-[1.15rem] font-bold text-[#222222]">Try a sample request</h2>
                  <p className="mt-0.5 text-[0.9rem] text-[#555555]">
                    Open any example to see how BriefReady breaks it down.
                  </p>
                </div>

                <div className="divide-y divide-[#c9d1d9] flex-1">
                  {SAMPLE_REQUESTS.map(sample => (
                    <div
                      key={sample.id}
                      className="flex flex-col justify-between gap-2 px-5 py-4 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-[1.02rem] font-bold text-[#222222]">
                          {sample.label}{' '}
                          <span className="ml-1 text-[0.85rem] font-normal text-[#555555]">({sample.tag})</span>
                        </p>
                        <p className="mt-0.5 text-[0.92rem] text-[#444444]">{sample.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAnalyze(sample.text)}
                        className="link-action shrink-0 text-left sm:text-right"
                      >
                        Open sample
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        ) : (
          /* ===================== BALANCED FULL-WIDTH WORKSPACE ===================== */
          <div className="space-y-6">
            {/* Title + plain progress text + samples */}
            <div className="flex flex-col gap-3 border-b border-[#c9d1d9] pb-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h1 className="text-[1.85rem] font-bold leading-tight text-[#222222]">Project brief review</h1>
                <p className="mt-1 text-[1rem] text-[#444444]">
                  <strong>
                    {readiness.settled.length} of {FIELDS.length} details settled
                  </strong>
                  {readiness.open.length > 0 && (
                    <> — open: {readiness.open.map(f => FIELD_LABELS[f].toLowerCase()).join(', ')}.</>
                  )}
                </p>
              </div>
              <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.92rem]">
                <span className="text-[#555555]">Samples:</span>
                {SAMPLE_REQUESTS.map(sample => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleAnalyze(sample.text)}
                    className="link-action text-[0.92rem]"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Horizontal tabs (smooth scroll on narrow phones, clean row on desktop) */}
            <nav
              aria-label="Brief sections"
              className="no-print no-scrollbar flex overflow-x-auto border-b border-[#c9d1d9]"
            >
              {tabs.map(tab => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[46px] shrink-0 border border-b-0 px-5 py-2.5 text-[1rem] whitespace-nowrap ${
                      active
                        ? 'relative top-[1px] border-[#c9d1d9] bg-white font-bold text-[#222222]'
                        : 'border-transparent bg-transparent font-normal text-[#1a55a6] underline hover:bg-[#eef2f6]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {/* Equal balanced 50/50 split on desktop, cleanly stacked on phones */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left (5/12): Sticky original message */}
              <section className="no-print border border-[#c9d1d9] bg-[#eef2f6] p-5 lg:sticky lg:top-6 lg:col-span-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#c9d1d9] pb-2.5">
                  <h2 className="text-[1.15rem] font-bold text-[#222222]">Original message</h2>
                  <button
                    type="button"
                    onClick={() => setEditingSource(v => !v)}
                    className="link-action"
                  >
                    {editingSource ? 'Cancel edit' : 'Edit text'}
                  </button>
                </div>

                {editingSource ? (
                  <div className="space-y-3">
                    <textarea
                      rows={8}
                      value={sourceText}
                      onChange={e => setSourceText(e.target.value)}
                      className="field-input resize-y"
                      aria-label="Edit client message"
                    />
                    <button type="button" onClick={() => handleAnalyze(sourceText)} className="btn-primary">
                      Re-analyse message
                    </button>
                  </div>
                ) : (
                  <div className="border border-[#c9d1d9] bg-white p-5">
                    <SourceViewer
                      text={sourceText}
                      findings={findings}
                      activeId={activeFindingId}
                      onSelect={id => handleSelectFinding(id, true)}
                    />
                  </div>
                )}

                {!editingSource && (
                  <p className="mt-3 text-[0.88rem] leading-relaxed text-[#444444]">
                    Key:{' '}
                    <span className="bg-[#d5efd9] px-1.5 py-0.5 text-[#222222]">Confirmed</span>{' '}
                    <span className="bg-[#e3e3e3] px-1.5 py-0.5 text-[#444444] line-through">Out of scope</span>{' '}
                    <span className="bg-[#ffefb8] px-1.5 py-0.5 text-[#222222]">Unclear or needs review</span>
                  </p>
                )}
              </section>

              {/* Right (7/12): Active tab content */}
              <section className="min-w-0 lg:col-span-7">
                {activeTab === 'review' && (
                  <ReviewTab
                    findings={findings}
                    missing={readiness.missing}
                    activeFindingId={activeFindingId}
                    onSelectFinding={id => handleSelectFinding(id)}
                    onRelabel={handleRelabel}
                    onDismiss={handleDismissFinding}
                    onOpenQuestions={() => setActiveTab('questions')}
                  />
                )}

                {activeTab === 'brief' && (
                  <BriefTab
                    brief={effectiveBrief}
                    settledCount={readiness.settled.length}
                    onUpdateField={handleUpdateField}
                    onAddNote={handleAddNote}
                    onRemoveNote={handleRemoveNote}
                  />
                )}

                {activeTab === 'checklist' && (
                  <ChecklistTab
                    items={checklist}
                    onToggle={handleToggleChecklist}
                    onAdd={handleAddChecklist}
                  />
                )}

                {activeTab === 'questions' && (
                  <QuestionsTab
                    questions={allQuestions}
                    deselectedIds={deselectedQuestions}
                    onToggleSelect={id =>
                      setDeselectedQuestions(prev =>
                        prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id],
                      )
                    }
                    onDelete={id => setDismissedQuestions(prev => [...prev, id])}
                    onAdd={handleAddQuestion}
                    onCopy={handleCopy}
                  />
                )}

                {activeTab === 'export' && (
                  <ExportTab
                    clientEmail={clientEmail}
                    markdownBrief={markdownBrief}
                    onCopy={handleCopy}
                    onDownloadMarkdown={handleDownloadMarkdown}
                  />
                )}
              </section>
            </div>
          </div>
        )}
      </main>

      <footer className="no-print mt-10 border-t border-[#c9d1d9] bg-[#eef2f6]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-[0.88rem] text-[#555555] sm:px-6 lg:px-10">
          <span>BriefReady runs entirely in your browser.</span>
          <span>Autosaved edits stay on this device and can be cleared with New request.</span>
        </div>
      </footer>

      {/* Print-only view */}
      {hasAnalyzed && (
        <section className="print-only hidden p-6">
          <h1 className="text-[24px] font-bold">BriefReady — Project brief</h1>
          <p className="mt-1 text-[16px]">
            {readiness.settled.length} of {FIELDS.length} details settled
          </p>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-[14px] leading-relaxed">{markdownBrief}</pre>
        </section>
      )}
    </div>
  );
}
