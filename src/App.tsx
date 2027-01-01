import { useEffect, useMemo, useRef, useState } from 'react';
import {
  analyze,
  buildBriefFromFindings,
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
import { SavedRequestsDrawer, type SavedRequest } from './components/SavedRequestsDrawer';
import { ReviewTab } from './components/tabs/ReviewTab';
import { BriefTab } from './components/tabs/BriefTab';
import { ChecklistTab, type ChecklistItem } from './components/tabs/ChecklistTab';
import { QuestionsTab } from './components/tabs/QuestionsTab';
import { ExportTab } from './components/tabs/ExportTab';

const HISTORY_KEY = 'briefready_saved_requests_v1';
const ACTIVE_ID_KEY = 'briefready_active_id_v1';

type TabId = 'review' | 'brief' | 'checklist' | 'questions' | 'export';

function loadHistory(): SavedRequest[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedRequest[]) : [];
  } catch {
    return [];
  }
}

function loadActiveId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

function makeTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return 'Untitled request';
  return clean.length > 46 ? `${clean.slice(0, 45)}…` : clean;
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
  const initialHistory = useMemo(() => loadHistory(), []);
  const initialActiveId = useMemo(() => loadActiveId(), []);
  const initialItem = useMemo(
    () => initialHistory.find(item => item.id === initialActiveId) ?? null,
    [initialHistory, initialActiveId],
  );

  const [savedRequests, setSavedRequests] = useState<SavedRequest[]>(initialHistory);
  const [currentId, setCurrentId] = useState<string | null>(initialItem?.id ?? null);
  const [sourceText, setSourceText] = useState(initialItem?.sourceText ?? '');
  const [hasAnalyzed, setHasAnalyzed] = useState(Boolean(initialItem));
  const [editingSource, setEditingSource] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('review');
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, Status>>(initialItem?.statusOverrides ?? {});
  const [dismissedFindings, setDismissedFindings] = useState<string[]>(initialItem?.dismissedFindings ?? []);
  const [brief, setBrief] = useState<BriefDraft | null>(initialItem?.brief ?? null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(initialItem?.checklist ?? []);
  const [dismissedQuestions, setDismissedQuestions] = useState<string[]>(initialItem?.dismissedQuestions ?? []);
  const [deselectedQuestions, setDeselectedQuestions] = useState<string[]>(initialItem?.deselectedQuestions ?? []);
  const [customQuestions, setCustomQuestions] = useState<ClientQuestion[]>(initialItem?.customQuestions ?? []);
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

  // Persist current analysed request into savedRequests automatically
  useEffect(() => {
    if (!hasAnalyzed || !currentId || !sourceText.trim()) return;
    const entry: SavedRequest = {
      id: currentId,
      title: makeTitle(sourceText),
      updatedAt: new Date().toISOString(),
      sourceText,
      settledCount: readiness.settled.length,
      statusOverrides,
      dismissedFindings,
      brief: effectiveBrief,
      checklist,
      dismissedQuestions,
      deselectedQuestions,
      customQuestions,
    };
    setSavedRequests(prev => {
      const rest = prev.filter(item => item.id !== currentId);
      const next = [entry, ...rest].slice(0, 50); // keep up to 50 saved requests
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, [
    hasAnalyzed,
    currentId,
    sourceText,
    readiness.settled.length,
    statusOverrides,
    dismissedFindings,
    effectiveBrief,
    checklist,
    dismissedQuestions,
    deselectedQuestions,
    customQuestions,
  ]);

  useEffect(() => {
    try {
      if (currentId) localStorage.setItem(ACTIVE_ID_KEY, currentId);
      else localStorage.removeItem(ACTIVE_ID_KEY);
    } catch {
      // ignore
    }
  }, [currentId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA'].includes(target.tagName);
      if (e.key === 'Escape') {
        setActiveFindingId(null);
        setDrawerOpen(false);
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

  const handleAnalyze = (textToAnalyze?: string, keepCurrentId = false) => {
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
    const nextId = keepCurrentId && currentId ? currentId : `req-${Date.now()}`;
    setCurrentId(nextId);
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

  // Start a new blank request WITHOUT deleting the previous one
  const handleNewRequest = () => {
    if (hasAnalyzed && sourceText.trim()) {
      showNotice('Previous request kept in Saved requests.');
    }
    setCurrentId(null);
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
    setTimeout(() => composerRef.current?.focus(), 40);
  };

  const handleOpenSaved = (item: SavedRequest) => {
    setCurrentId(item.id);
    setSourceText(item.sourceText);
    setStatusOverrides(item.statusOverrides ?? {});
    setDismissedFindings(item.dismissedFindings ?? []);
    setBrief(item.brief);
    setChecklist(item.checklist ?? []);
    setDismissedQuestions(item.dismissedQuestions ?? []);
    setDeselectedQuestions(item.deselectedQuestions ?? []);
    setCustomQuestions(item.customQuestions ?? []);
    setActiveFindingId(null);
    setEditingSource(false);
    setHasAnalyzed(true);
    setActiveTab('review');
    setDrawerOpen(false);
  };

  const handleDeleteSaved = (id: string) => {
    setSavedRequests(prev => {
      const next = prev.filter(item => item.id !== id);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    if (id === currentId) {
      setCurrentId(null);
      setSourceText('');
      setHasAnalyzed(false);
    }
    showNotice('Saved request deleted.');
  };

  const handleClearAllSaved = () => {
    if (!window.confirm('Delete all saved requests from this browser?')) return;
    setSavedRequests([]);
    setCurrentId(null);
    setSourceText('');
    setHasAnalyzed(false);
    setDrawerOpen(false);
    try {
      localStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(ACTIVE_ID_KEY);
    } catch {
      // ignore
    }
    showNotice('All saved requests deleted.');
  };

  const handleSelectFinding = (id: string, switchTab = false) => {
    setActiveFindingId(id);
    if (switchTab) setActiveTab('review');
  };

  const handleRelabel = (id: string, status: Status) => {
    const nextOverrides = { ...statusOverrides, [id]: status };
    setStatusOverrides(nextOverrides);
    const nextFindings = rawResult.findings
      .filter(f => !dismissedFindings.includes(f.id))
      .map(f => (nextOverrides[f.id] ? { ...f, status: nextOverrides[f.id] } : f));
    setBrief(prev => buildBriefFromFindings(nextFindings, prev?.manualNotes ?? []));
    const nextOpen = FIELDS.filter(field => {
      const own = nextFindings.filter(f => f.field === field);
      return !(own.some(f => f.status === 'confirmed' || f.status === 'excluded') && !own.some(f => f.status === 'unclear'));
    });
    setChecklist(prev => {
      const manual = prev.filter(c => c.source === 'manual');
      return [...buildChecklist(nextFindings, nextOpen), ...manual];
    });
    showNotice(`Updated label to ${STATUS_META[status].label}. Brief and email updated.`);
  };

  const handleDismissFinding = (id: string) => {
    const nextDismissed = [...dismissedFindings, id];
    setDismissedFindings(nextDismissed);
    if (activeFindingId === id) setActiveFindingId(null);
    const nextFindings = rawResult.findings
      .filter(f => !nextDismissed.includes(f.id))
      .map(f => (statusOverrides[f.id] ? { ...f, status: statusOverrides[f.id] } : f));
    setBrief(prev => buildBriefFromFindings(nextFindings, prev?.manualNotes ?? []));
    const nextOpen = FIELDS.filter(field => {
      const own = nextFindings.filter(f => f.field === field);
      return !(own.some(f => f.status === 'confirmed' || f.status === 'excluded') && !own.some(f => f.status === 'unclear'));
    });
    setChecklist(prev => {
      const manual = prev.filter(c => c.source === 'manual');
      return [...buildChecklist(nextFindings, nextOpen), ...manual];
    });
    showNotice('Item removed from review. Brief and email updated.');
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
      {/* Fuller, balanced navy header */}
      <header className="no-print border-b-2 border-[#162b47] bg-[#1f3a5f] text-white">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-10">
          <a
            href="#top"
            onClick={e => {
              e.preventDefault();
              if (hasAnalyzed) handleNewRequest();
            }}
            className="flex items-center gap-3.5 text-white no-underline hover:opacity-95"
          >
            <BriefReadyLogo size={46} />
            <div>
              <span className="block text-[1.75rem] font-bold leading-none tracking-tight text-white">
                BriefReady
              </span>
              <span className="mt-1 block text-[0.94rem] text-[#dce6f2]">
                Turn a client message into a clear brief with exact quotes.
              </span>
            </div>
          </a>

          <div className="flex flex-wrap items-center gap-3">
            <span className="hidden border-r border-[#49678d] pr-3 text-[0.9rem] text-[#dce6f2] lg:inline">
              Private · saved in your browser
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="header-link"
            >
              Saved requests ({savedRequests.length})
            </button>
            <button
              type="button"
              onClick={handleNewRequest}
              className="header-link border-white bg-[#2b6b3f] hover:bg-[#235834]"
            >
              New request
            </button>
          </div>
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
          /* ===================== BALANCED LANDING PAGE ===================== */
          <div className="space-y-7">
            <div className="border-b border-[#c9d1d9] pb-5">
              <h1 className="text-[1.85rem] font-bold leading-tight text-[#222222] sm:text-[2.1rem]">
                Review a client project request
              </h1>
              <p className="mt-2 max-w-[82ch] text-[1.02rem] text-[#444444]">
                Paste a message from email or chat. BriefReady keeps the original text visible, marks what is confirmed,
                out of scope, unclear, or missing, and saves every request automatically so you can revisit it anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
              {/* Left (7/12): Message input */}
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

              {/* Right (5/12): Samples + recent saved requests */}
              <div className="flex flex-col gap-6 lg:col-span-5">
                {savedRequests.length > 0 && (
                  <section className="border border-[#c9d1d9] bg-white">
                    <div className="flex items-center justify-between border-b border-[#c9d1d9] bg-[#eef2f6] px-5 py-3">
                      <h2 className="text-[1.1rem] font-bold text-[#222222]">Recent saved requests</h2>
                      <button type="button" onClick={() => setDrawerOpen(true)} className="link-action text-[0.9rem]">
                        View all ({savedRequests.length})
                      </button>
                    </div>
                    <div className="divide-y divide-[#c9d1d9]">
                      {savedRequests.slice(0, 3).map(item => (
                        <div key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-[0.98rem] font-semibold text-[#222222]">{item.title}</p>
                            <p className="text-[0.84rem] text-[#555555]">
                              {item.settledCount} of {FIELDS.length} settled
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenSaved(item)}
                            className="link-action shrink-0"
                          >
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className="flex flex-1 flex-col border border-[#c9d1d9] bg-white">
                  <div className="border-b border-[#c9d1d9] bg-[#eef2f6] px-5 py-3">
                    <h2 className="text-[1.1rem] font-bold text-[#222222]">Try a sample request</h2>
                  </div>

                  <div className="divide-y divide-[#c9d1d9] flex-1">
                    {SAMPLE_REQUESTS.map(sample => (
                      <div
                        key={sample.id}
                        className="flex flex-col justify-between gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-[1rem] font-bold text-[#222222]">
                            {sample.label}{' '}
                            <span className="ml-1 text-[0.84rem] font-normal text-[#555555]">({sample.tag})</span>
                          </p>
                          <p className="mt-0.5 text-[0.9rem] text-[#444444]">{sample.description}</p>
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
          </div>
        ) : (
          /* ===================== ANALYSED WORKSPACE ===================== */
          <div className="space-y-6">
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

            <nav
              aria-label="Brief sections"
              className="no-print flex flex-wrap gap-x-1 gap-y-1 border-b border-[#c9d1d9]"
            >
              {tabs.map(tab => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[44px] border px-3.5 py-2 text-[0.98rem] whitespace-nowrap sm:px-5 sm:text-[1rem] ${
                      active
                        ? 'border-[#c9d1d9] border-b-white bg-white font-bold text-[#222222] sm:relative sm:top-[1px]'
                        : 'border-transparent bg-transparent font-normal text-[#1a55a6] underline hover:bg-[#eef2f6]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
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
                    <button
                      type="button"
                      onClick={() => handleAnalyze(sourceText, true)}
                      className="btn-primary"
                    >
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

              <section className="min-w-0 lg:col-span-7">
                {activeTab === 'review' && (
                  <ReviewTab
                    findings={findings}
                    missing={readiness.missing}
                    looksLikeRequest={rawResult.looksLikeRequest}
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
                    looksLikeRequest={rawResult.looksLikeRequest}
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
          <span>Requests are saved automatically on this device.</span>
        </div>
      </footer>

      <SavedRequestsDrawer
        open={drawerOpen}
        items={savedRequests}
        currentId={currentId}
        onClose={() => setDrawerOpen(false)}
        onOpen={handleOpenSaved}
        onDelete={handleDeleteSaved}
        onClearAll={handleClearAllSaved}
      />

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
