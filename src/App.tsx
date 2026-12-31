import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  ListChecks,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
  ScanText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  analyze,
  buildClientEmail,
  buildInitialBrief,
  buildMarkdownBrief,
  buildQuestionsText,
  FIELD_HINTS,
  FIELD_LABELS,
  FIELDS,
  MAX_INPUT_LENGTH,
  type BriefDraft,
  type ClientQuestion,
  type Field,
  type Finding,
  type Priority,
  type Status,
} from './engine';
import { SAMPLE_REQUESTS } from './samples';
import { SourceViewer } from './components/SourceViewer';
import { ReadinessMeter } from './components/ReadinessMeter';
import { STATUS_META, StatusBadge } from './components/FindingBadges';

const STORAGE_KEY = 'briefready_app_v5';

type TabId = 'review' | 'brief' | 'checklist' | 'questions' | 'export';

interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  source: 'engine' | 'manual';
  kind: 'deliverable' | 'open' | 'excluded';
}

interface PersistedState {
  sourceText: string;
  docTitle: string;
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
      const label = f.field ? `${FIELD_LABELS[f.field]}: "${f.quote}"` : f.quote;
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        items.push({ id: `chk-${f.id}`, label, checked: false, source: 'engine', kind: 'deliverable' });
      }
    }
  }

  for (const f of findings) {
    if (f.status === 'excluded') {
      const label = `Out of scope: "${f.quote}"`;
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

const PRIORITY_STYLE: Record<Priority, string> = {
  high: 'border-l-2 border-rose-500 bg-rose-50/60 text-rose-900',
  medium: 'border-l-2 border-amber-500 bg-amber-50/70 text-amber-900',
  low: 'border-l-2 border-slate-400 bg-slate-100 text-slate-700',
};

export default function App() {
  const saved = useMemo(() => loadState(), []);

  const [sourceText, setSourceText] = useState(saved?.sourceText ?? '');
  const [docTitle, setDocTitle] = useState(saved?.docTitle ?? 'Untitled request');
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

  const [newNote, setNewNote] = useState('');
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [exportMode, setExportMode] = useState<'email' | 'markdown'>('email');
  const [toast, setToast] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const findingRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const fieldInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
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
          rule: `${f.rule} (edited)`,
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

  const grouped = useMemo(
    () => ({
      confirmed: findings.filter(f => f.status === 'confirmed'),
      excluded: findings.filter(f => f.status === 'excluded'),
      unclear: findings.filter(f => f.status === 'unclear'),
      review: findings.filter(f => f.status === 'review'),
    }),
    [findings],
  );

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
      docTitle,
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
      // ignore
    }
  }, [
    sourceText,
    docTitle,
    hasAnalyzed,
    statusOverrides,
    dismissedFindings,
    brief,
    checklist,
    dismissedQuestions,
    deselectedQuestions,
    customQuestions,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveFindingId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const handleAnalyze = (textToAnalyze?: string, title?: string) => {
    const target = textToAnalyze ?? sourceText;
    if (!target.trim()) {
      setInputError('Paste a client message or pick a sample on the left.');
      composerRef.current?.focus();
      return;
    }
    if (target.length > MAX_INPUT_LENGTH) {
      setInputError(`Message exceeds ${MAX_INPUT_LENGTH.toLocaleString()} characters.`);
      return;
    }
    setInputError(null);
    const res = analyze(target);
    setSourceText(target);
    if (title) setDocTitle(title);
    else if (!hasAnalyzed || docTitle === 'Untitled request') {
      const snippet = target.trim().replace(/\s+/g, ' ').slice(0, 38);
      setDocTitle(snippet.length < target.trim().length ? `${snippet}…` : snippet);
    }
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
      const ok = window.confirm('Start a new request? This clears your current brief and local edits.');
      if (!ok) return;
    }
    setSourceText('');
    setDocTitle('Untitled request');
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
    setActiveFindingId(prev => (prev === id ? null : id));
    if (switchTab) setActiveTab('review');
    setTimeout(() => {
      findingRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleJumpToField = (field: Field) => {
    setActiveTab('brief');
    setTimeout(() => {
      fieldInputRefs.current[field]?.focus();
      fieldInputRefs.current[field]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleCopy = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showToast(`${label} copied`);
    } catch {
      showToast('Copy failed');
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
    showToast('Downloaded briefready-brief.md');
  };

  const handleUpdateField = (field: Field, value: string) => {
    setBrief(prev => {
      const base = prev ?? buildInitialBrief(rawResult);
      return { ...base, fields: { ...base.fields, [field]: value } };
    });
  };

  const handleAddNote = () => {
    const trimmed = newNote.trim();
    if (!trimmed) return;
    setBrief(prev => {
      const base = prev ?? buildInitialBrief(rawResult);
      return { ...base, manualNotes: [...base.manualNotes, trimmed] };
    });
    setNewNote('');
  };

  const handleAddChecklist = () => {
    const trimmed = newChecklistItem.trim();
    if (!trimmed) return;
    setChecklist(prev => [
      ...prev,
      { id: `chk-manual-${Date.now()}`, label: trimmed, checked: false, source: 'manual', kind: 'deliverable' },
    ]);
    setNewChecklistItem('');
  };

  const handleAddQuestion = () => {
    const trimmed = newQuestion.trim();
    if (!trimmed) return;
    setCustomQuestions(prev => [
      ...prev,
      {
        id: `q-custom-${Date.now()}`,
        priority: 'medium',
        category: 'review',
        question: trimmed,
        reason: 'Added by you',
      },
    ]);
    setNewQuestion('');
  };

  const activeFinding = findings.find(f => f.id === activeFindingId) ?? null;

  const clientEmail = useMemo(
    () => buildClientEmail(effectiveBrief, selectedQuestions),
    [effectiveBrief, selectedQuestions],
  );

  const markdownBrief = useMemo(
    () => buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, selectedQuestions),
    [sourceText, effectiveBrief, readiness.settled.length, selectedQuestions],
  );

  const completedChecklistCount = checklist.filter(c => c.checked).length;

  const navItems: { id: TabId; label: string; icon: typeof ScanText; count?: string | number }[] = [
    { id: 'review', label: 'Review', icon: ScanText, count: findings.length },
    { id: 'brief', label: 'Brief', icon: SlidersHorizontal, count: `${readiness.settled.length}/7` },
    { id: 'checklist', label: 'Checklist', icon: ListChecks, count: `${completedChecklistCount}/${checklist.length}` },
    { id: 'questions', label: 'Questions', icon: MessageSquare, count: selectedQuestions.length },
    { id: 'export', label: 'Export', icon: FileText },
  ];

  const renderGroup = (status: Status, items: Finding[]) => {
    if (items.length === 0) return null;
    const meta = STATUS_META[status];
    return (
      <section key={status} className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex items-center gap-2.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${meta.dotClass}`} aria-hidden="true" />
            <h3 className="text-[15px] font-bold text-slate-900">{meta.groupTitle}</h3>
            <span className="tabular-nums text-[13px] font-medium text-slate-400">({items.length})</span>
          </div>
          <span className="hidden text-[13px] text-slate-500 sm:inline">{meta.groupHint}</span>
        </div>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {items.map(f => {
            const active = activeFindingId === f.id;
            return (
              <button
                key={f.id}
                ref={el => {
                  findingRefs.current[f.id] = el;
                }}
                type="button"
                onClick={() => handleSelectFinding(f.id)}
                className={`flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition ${
                  active ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900">“{f.quote}”</p>
                  <p className="mt-0.5 text-[13.5px] text-slate-500">
                    {f.field ? `${FIELD_LABELS[f.field]} · ` : ''}
                    {f.rule}
                  </p>
                </div>
                <span className="mt-1 shrink-0 font-mono text-[12px] text-slate-400">
                  {active ? 'Inspecting' : `[${f.start}–${f.end}]`}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#F4F6F9] text-slate-900">
      {/* ===================== DARK SIDEBAR RAIL ===================== */}
      <aside className="no-print hidden w-64 shrink-0 flex-col bg-slate-950 text-slate-300 md:flex">
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-800/80 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-[16px] font-bold tracking-tight text-white">BriefReady</span>
            <span className="block text-[12px] text-slate-400">Scope Review</span>
          </div>
        </div>

        <div className="sidebar-scroll flex-1 overflow-y-auto px-3.5 py-5">
          <button
            type="button"
            onClick={handleReset}
            className="mb-6 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-[14px] font-semibold text-white transition hover:border-indigo-500/70 hover:bg-slate-800"
          >
            <Plus className="h-4 w-4 text-indigo-400" aria-hidden="true" />
            New request
          </button>

          {hasAnalyzed && (
            <div className="mb-7">
              <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Views
              </p>
              <nav aria-label="Workspace views" className="space-y-1">
                {navItems.map(item => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-[14px] font-medium transition ${
                        active
                          ? 'bg-indigo-600/20 text-white ring-1 ring-indigo-500/35'
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className={`h-4 w-4 ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
                        {item.label}
                      </span>
                      {item.count !== undefined && (
                        <span className={`tabular-nums text-[12px] ${active ? 'text-indigo-200' : 'text-slate-500'}`}>
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          <div>
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Samples
            </p>
            <div className="space-y-1">
              {SAMPLE_REQUESTS.map(sample => {
                const isCurrent = hasAnalyzed && sourceText === sample.text;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleAnalyze(sample.text, sample.label)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13.5px] transition ${
                      isCurrent
                        ? 'bg-slate-800 font-semibold text-white'
                        : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{sample.label}</span>
                    <span
                      className={`ml-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                        isCurrent ? 'bg-indigo-400' : 'bg-slate-700'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800/80 p-3.5">
          {hasAnalyzed ? (
            <ReadinessMeter
              variant="sidebar"
              settled={readiness.settled}
              unclearFields={readiness.unclearFields}
              missing={readiness.missing}
            />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                Private & local
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
                Runs inside your browser. Request text never leaves your device.
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* ===================== MAIN SURFACE ===================== */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar (64px — crisp, roomy) */}
        <header className="no-print flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white md:hidden">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <h1 className="truncate text-[18px] font-bold tracking-tight text-slate-900">
              {hasAnalyzed ? docTitle : 'New project request'}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-[13px] text-slate-500 lg:inline-flex">
              <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Saved locally
            </span>
            {hasAnalyzed ? (
              <>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-[14px] font-semibold text-slate-700 hover:bg-slate-50 md:hidden"
                >
                  <RotateCcw className="h-4 w-4" />
                  New
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(buildQuestionsText(selectedQuestions), `${selectedQuestions.length} questions`)
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-[14px] font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Copy questions</span>
                  <span className="tabular-nums">({selectedQuestions.length})</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleAnalyze()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-[14px] font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Analyse
              </button>
            )}
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!hasAnalyzed ? (
            /* ===================== SIMPLE, SPACIOUS COMPOSER ===================== */
            <div className="animate-view flex-1 overflow-y-auto px-5 py-8 sm:px-8 lg:py-10">
              <div className="mx-auto max-w-4xl space-y-8">
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="h-1 w-full bg-indigo-600" />
                  <div className="p-6 sm:p-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className="text-[20px] font-bold text-slate-900">Paste a client message</h2>
                        <p className="mt-1 text-[15px] text-slate-500">
                          We sort what is confirmed, out of scope, unclear, and missing — using exact quotes.
                        </p>
                      </div>
                      <span className="tabular-nums font-mono text-[12.5px] text-slate-400">
                        {sourceText.length.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()}
                      </span>
                    </div>

                    <textarea
                      ref={composerRef}
                      value={sourceText}
                      onChange={e => {
                        setSourceText(e.target.value);
                        if (inputError) setInputError(null);
                      }}
                      onKeyDown={e => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAnalyze();
                      }}
                      rows={6}
                      placeholder="e.g. Need a simple 5-page bakery site with an online menu, no blog, launch ASAP."
                      className="mt-5 w-full resize-y rounded-xl border border-slate-300 bg-slate-50/50 p-4 text-[16px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                      autoFocus
                    />

                    {inputError && (
                      <div
                        role="alert"
                        className="mt-3 flex items-center gap-2 rounded-lg border-l-2 border-rose-500 bg-rose-50 px-3.5 py-2.5 text-[14px] font-medium text-rose-800"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{inputError}</span>
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[13.5px] text-slate-500">
                        Press <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">Ctrl+Enter</kbd> to analyse
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAnalyze()}
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-[15px] font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        Analyse request
                      </button>
                    </div>
                  </div>
                </section>

                <section>
                  <h3 className="mb-3 text-[13px] font-semibold uppercase tracking-wider text-slate-500">
                    Or try a sample
                  </h3>
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    {SAMPLE_REQUESTS.map(sample => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleAnalyze(sample.text, sample.label)}
                        className="group flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-indigo-400 hover:shadow-sm"
                      >
                        <div>
                          <p className="text-[16px] font-bold text-slate-900 group-hover:text-indigo-700">
                            {sample.label}
                          </p>
                          <p className="mt-1 text-[14px] leading-relaxed text-slate-500">{sample.description}</p>
                        </div>
                        <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-indigo-600" />
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          ) : (
            /* ===================== CLEAN, ROOMY TWO-PANE WORKSPACE ===================== */
            <div className="animate-view flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Mobile view tabs */}
              <nav
                aria-label="Mobile views"
                className="no-print flex shrink-0 overflow-x-auto border-b border-slate-200 bg-white px-3 md:hidden"
              >
                {navItems.map(item => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`shrink-0 border-b-2 px-3.5 py-3 text-[14px] font-semibold ${
                        active ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-hidden p-5 sm:px-7 lg:grid-cols-12">
                {/* LEFT PANE: Large Readable Original Message */}
                <section className="no-print flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
                  <div className="flex h-13 shrink-0 items-center justify-between border-b border-slate-100 px-5">
                    <span className="text-[14px] font-bold text-slate-800">Original request</span>
                    <button
                      type="button"
                      onClick={() => setEditingSource(v => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {editingSource ? (
                        <>
                          <Eye className="h-3.5 w-3.5" /> Highlights
                        </>
                      ) : (
                        <>
                          <Edit3 className="h-3.5 w-3.5" /> Edit text
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto px-6 py-5">
                    {editingSource ? (
                      <div className="flex h-full flex-col gap-3">
                        <textarea
                          value={sourceText}
                          onChange={e => setSourceText(e.target.value)}
                          className="min-h-[200px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 p-4 text-[16px] leading-relaxed text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleAnalyze(sourceText)}
                            className="rounded-lg bg-indigo-600 px-4 py-2 text-[14px] font-semibold text-white hover:bg-indigo-700"
                          >
                            Re-analyse
                          </button>
                        </div>
                      </div>
                    ) : (
                      <SourceViewer
                        text={sourceText}
                        findings={findings}
                        activeId={activeFindingId}
                        onSelect={id => handleSelectFinding(id, true)}
                      />
                    )}
                  </div>

                  {!editingSource && (
                    <div className="flex shrink-0 flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[12.5px] font-medium text-slate-600">
                      {(['confirmed', 'excluded', 'unclear', 'review'] as Status[]).map(st => (
                        <span key={st} className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-sm ${STATUS_META[st].dotClass}`} aria-hidden="true" />
                          {STATUS_META[st].label}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Simple, calm Inspector panel (only when a quote is clicked) */}
                  {activeFinding && (
                    <div
                      aria-label="Selected quote details"
                      className="shrink-0 border-t border-indigo-200 bg-indigo-50/40 px-5 py-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <StatusBadge status={activeFinding.status} compact />
                          <span className="text-[13.5px] font-semibold text-slate-800">{activeFinding.rule}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveFindingId(null)}
                          aria-label="Close quote details"
                          className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">{activeFinding.reason}</p>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white">
                          {(['confirmed', 'excluded', 'unclear'] as Status[]).map(st => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setStatusOverrides(prev => ({ ...prev, [activeFinding.id]: st }));
                                showToast(`Marked as ${STATUS_META[st].label}`);
                              }}
                              className={`border-r border-slate-200 px-3 py-1.5 text-[12.5px] font-semibold last:border-r-0 transition ${
                                activeFinding.status === st
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {STATUS_META[st].label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDismissedFindings(prev => [...prev, activeFinding.id]);
                            setActiveFindingId(null);
                            showToast('Removed');
                          }}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-rose-600 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* RIGHT PANE: Clearly Classified View */}
                <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-7">
                  <div className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-6">
                    <h2 className="text-[15px] font-bold text-slate-900">
                      {activeTab === 'review' && 'Review summary'}
                      {activeTab === 'brief' && 'Editable brief'}
                      {activeTab === 'checklist' && 'Deliverables checklist'}
                      {activeTab === 'questions' && 'Client questions'}
                      {activeTab === 'export' && 'Export pack'}
                    </h2>

                    {activeTab === 'review' && (
                      <span className="text-[13px] text-slate-500">Click any item to inspect its quote</span>
                    )}
                    {activeTab === 'brief' && (
                      <span className="tabular-nums text-[13.5px] font-semibold text-slate-600">
                        {readiness.settled.length} of 7 settled
                      </span>
                    )}
                    {activeTab === 'checklist' && (
                      <span className="tabular-nums text-[13.5px] font-semibold text-slate-600">
                        {completedChecklistCount} of {checklist.length} done
                      </span>
                    )}
                    {activeTab === 'questions' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(buildQuestionsText(selectedQuestions), `${selectedQuestions.length} questions`)
                        }
                        className="text-[13.5px] font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        Copy {selectedQuestions.length} selected
                      </button>
                    )}
                    {activeTab === 'export' && (
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() => setExportMode('email')}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[13px] font-semibold ${
                              exportMode === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                            }`}
                          >
                            <Mail className="h-3.5 w-3.5" /> Email
                          </button>
                          <button
                            type="button"
                            onClick={() => setExportMode('markdown')}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[13px] font-semibold ${
                              exportMode === 'markdown' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                            }`}
                          >
                            <FileText className="h-3.5 w-3.5" /> Markdown
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadMarkdown}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" /> .md
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto px-6 py-5">
                    {/* -------- REVIEW: Clearly classified groups -------- */}
                    {activeTab === 'review' && (
                      <div className="animate-view space-y-7">
                        {renderGroup('confirmed', grouped.confirmed)}
                        {renderGroup('excluded', grouped.excluded)}
                        {renderGroup('unclear', grouped.unclear)}

                        {readiness.missing.length > 0 && (
                          <section className="space-y-2.5">
                            <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                              <div className="flex items-center gap-2.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
                                <h3 className="text-[15px] font-bold text-slate-900">Missing</h3>
                                <span className="tabular-nums text-[13px] font-medium text-slate-400">
                                  ({readiness.missing.length})
                                </span>
                              </div>
                              <span className="hidden text-[13px] text-slate-500 sm:inline">
                                Not mentioned yet — ask the client
                              </span>
                            </div>

                            <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 px-4 py-3.5">
                              <p className="text-[15px] font-semibold text-slate-900">
                                {readiness.missing.map(f => FIELD_LABELS[f]).join(' · ')}
                              </p>
                              <button
                                type="button"
                                onClick={() => setActiveTab('questions')}
                                className="mt-1.5 inline-flex items-center gap-1 text-[13.5px] font-semibold text-indigo-700 hover:underline"
                              >
                                View generated client questions <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </section>
                        )}

                        {renderGroup('review', grouped.review)}
                      </div>
                    )}

                    {/* -------- BRIEF -------- */}
                    {activeTab === 'brief' && (
                      <div className="animate-view space-y-5">
                        <ReadinessMeter
                          settled={readiness.settled}
                          unclearFields={readiness.unclearFields}
                          missing={readiness.missing}
                          onSelectField={handleJumpToField}
                        />

                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                          {FIELDS.map(field => {
                            const value = effectiveBrief.fields[field] ?? 'To be confirmed';
                            const isOpen = value.toLowerCase().startsWith('to be confirmed');
                            return (
                              <div key={field} className="grid gap-2 p-4 sm:grid-cols-12 sm:items-center sm:gap-4">
                                <div className="sm:col-span-4">
                                  <label
                                    htmlFor={`brief-${field}`}
                                    className="block text-[14px] font-bold text-slate-800"
                                  >
                                    {FIELD_LABELS[field]}
                                  </label>
                                  <p className="mt-0.5 text-[12.5px] text-slate-500">{FIELD_HINTS[field]}</p>
                                </div>
                                <div className="flex items-center gap-2 sm:col-span-8">
                                  <input
                                    ref={el => {
                                      fieldInputRefs.current[field] = el;
                                    }}
                                    id={`brief-${field}`}
                                    type="text"
                                    value={value}
                                    onChange={e => handleUpdateField(field, e.target.value)}
                                    className={`w-full rounded-lg border px-3.5 py-2 text-[14.5px] text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/15 ${
                                      isOpen ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-white'
                                    }`}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {effectiveBrief.exclusions.length > 0 && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-[14px] font-bold text-slate-800">Out of scope</p>
                            <p className="mt-1 text-[14px] text-slate-600">{effectiveBrief.exclusions.join(', ')}</p>
                          </div>
                        )}

                        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                          <p className="text-[14px] font-bold text-slate-800">Additional notes</p>
                          {effectiveBrief.manualNotes.map((note, idx) => (
                            <div
                              key={`${note}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-[14px] text-slate-800"
                            >
                              <span>
                                {note}{' '}
                                <span className="ml-1.5 text-[12px] font-medium text-indigo-700">(Added by you)</span>
                              </span>
                              <button
                                type="button"
                                aria-label="Remove note"
                                onClick={() =>
                                  setBrief(prev => {
                                    const base = prev ?? buildInitialBrief(rawResult);
                                    return { ...base, manualNotes: base.manualNotes.filter((_, i) => i !== idx) };
                                  })
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newNote}
                              onChange={e => setNewNote(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleAddNote();
                              }}
                              placeholder="Add an assumption or note..."
                              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-[14px] focus:border-indigo-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleAddNote}
                              className="rounded-lg bg-slate-900 px-4 py-2 text-[14px] font-semibold text-white hover:bg-indigo-600"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* -------- CHECKLIST -------- */}
                    {activeTab === 'checklist' && (
                      <div className="animate-view space-y-2.5">
                        {checklist.map(item => (
                          <label
                            key={item.id}
                            className={`flex cursor-pointer items-center gap-3.5 rounded-xl border p-4 transition ${
                              item.checked
                                ? 'border-emerald-200 bg-emerald-50/40'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={item.checked}
                              onChange={() =>
                                setChecklist(prev =>
                                  prev.map(c => (c.id === item.id ? { ...c, checked: !c.checked } : c)),
                                )
                              }
                              className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                            />
                            <span
                              className={`flex-1 text-[15px] font-medium ${
                                item.checked ? 'text-slate-400 line-through' : 'text-slate-800'
                              }`}
                            >
                              {item.label}
                            </span>
                            <span className="text-[12.5px] font-medium text-slate-400">
                              {item.source === 'manual'
                                ? 'Added by you'
                                : item.kind === 'open'
                                  ? 'Open'
                                  : item.kind === 'excluded'
                                    ? 'Out of scope'
                                    : 'Deliverable'}
                            </span>
                          </label>
                        ))}
                        <div className="flex gap-2 pt-3">
                          <input
                            type="text"
                            value={newChecklistItem}
                            onChange={e => setNewChecklistItem(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleAddChecklist();
                            }}
                            placeholder="Add custom deliverable or task..."
                            className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[14.5px] focus:border-indigo-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddChecklist}
                            className="rounded-lg bg-indigo-600 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-indigo-700"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}

                    {/* -------- QUESTIONS -------- */}
                    {activeTab === 'questions' && (
                      <div className="animate-view space-y-3">
                        {allQuestions.map(q => {
                          const selected = !deselectedQuestions.includes(q.id);
                          return (
                            <div
                              key={q.id}
                              className={`flex items-start gap-3.5 rounded-xl border p-4 transition ${
                                selected
                                  ? 'border-slate-200 bg-white hover:border-slate-300'
                                  : 'border-dashed border-slate-200 bg-slate-50 opacity-60'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() =>
                                  setDeselectedQuestions(prev =>
                                    prev.includes(q.id) ? prev.filter(id => id !== q.id) : [...prev, q.id],
                                  )
                                }
                                aria-label={`Include question: ${q.question}`}
                                className="mt-1 h-4 w-4 rounded border-slate-300 accent-indigo-600"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-semibold text-slate-900">{q.question}</p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                                  <span
                                    className={`px-2 py-0.5 text-[12px] font-semibold capitalize ${PRIORITY_STYLE[q.priority]}`}
                                  >
                                    {q.priority} priority
                                  </span>
                                  <span className="text-[13px] text-slate-500">{q.reason}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setDismissedQuestions(prev => [...prev, q.id])}
                                aria-label="Delete question"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          );
                        })}

                        <div className="flex gap-2 pt-3">
                          <input
                            type="text"
                            value={newQuestion}
                            onChange={e => setNewQuestion(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleAddQuestion();
                            }}
                            placeholder="Add your own client question..."
                            className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[14.5px] focus:border-indigo-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddQuestion}
                            className="rounded-lg bg-slate-900 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-indigo-600"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}

                    {/* -------- EXPORT -------- */}
                    {activeTab === 'export' && (
                      <div className="animate-view space-y-4">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                exportMode === 'email' ? clientEmail : markdownBrief,
                                exportMode === 'email' ? 'Email draft' : 'Markdown brief',
                              )
                            }
                            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-[14px] font-semibold text-white hover:bg-indigo-700"
                          >
                            <Copy className="h-4 w-4" />
                            Copy {exportMode === 'email' ? 'email draft' : 'Markdown brief'}
                          </button>
                        </div>

                        {exportMode === 'email' ? (
                          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                            <div className="border-b border-slate-100 bg-slate-50 px-5 py-3.5 text-[14px] text-slate-600">
                              <span className="font-bold text-slate-900">Subject:</span> Quick questions before I
                              confirm your project brief
                            </div>
                            <pre className="whitespace-pre-wrap p-5 font-sans text-[15px] leading-relaxed text-slate-800">
                              {clientEmail.replace(/^Subject:.*\n\n/, '')}
                            </pre>
                          </div>
                        ) : (
                          <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-950 p-5 font-mono text-[13.5px] leading-relaxed text-slate-100">
                            {markdownBrief}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Print-only summary */}
      {hasAnalyzed && (
        <section className="print-only hidden p-6">
          <h1 className="text-2xl font-bold">BriefReady — Project Brief</h1>
          <p className="mt-1 text-sm text-slate-600">
            {readiness.settled.length} of {FIELDS.length} fields settled
          </p>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-xs leading-relaxed">{markdownBrief}</pre>
        </section>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white shadow-lg"
        >
          <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
