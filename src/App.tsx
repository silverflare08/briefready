import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ListChecks,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
  ScanText,
  SlidersHorizontal,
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

const STORAGE_KEY = 'briefready_app_v3';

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

const PRIORITY_DOT: Record<Priority, string> = {
  high: 'bg-red-500',
  medium: 'bg-amber-500',
  low: 'bg-zinc-400',
};

export default function App() {
  const saved = useMemo(() => loadState(), []);

  const [sourceText, setSourceText] = useState(saved?.sourceText ?? '');
  const [docTitle, setDocTitle] = useState(saved?.docTitle ?? 'Untitled request');
  const [hasAnalyzed, setHasAnalyzed] = useState(saved?.hasAnalyzed ?? false);
  const [editingSource, setEditingSource] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('review');
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'all'>('all');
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

  const findingRefs = useRef<Record<string, HTMLDivElement | null>>({});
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

  const visibleFindings = useMemo(
    () => (statusFilter === 'all' ? findings : findings.filter(f => f.status === statusFilter)),
    [findings, statusFilter],
  );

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

  const allQuestions = useMemo(() => {
    return [...rawResult.questions, ...customQuestions].filter(q => !dismissedQuestions.includes(q.id));
  }, [rawResult.questions, customQuestions, dismissedQuestions]);

  const selectedQuestions = useMemo(
    () => allQuestions.filter(q => !deselectedQuestions.includes(q.id)),
    [allQuestions, deselectedQuestions],
  );

  const filteredQuestions = useMemo(
    () => (priorityFilter === 'all' ? allQuestions : allQuestions.filter(q => q.priority === priorityFilter)),
    [allQuestions, priorityFilter],
  );

  const effectiveBrief: BriefDraft = useMemo(() => brief ?? buildInitialBrief(rawResult), [brief, rawResult]);

  // Local autosave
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
      // ignore quota errors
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

  // Keyboard shortcuts
  useEffect(() => {
    if (!hasAnalyzed) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA'].includes(target.tagName);
      if (e.key === 'Escape') {
        setActiveFindingId(null);
        return;
      }
      if (isTyping || activeTab !== 'review' || visibleFindings.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const idx = visibleFindings.findIndex(f => f.id === activeFindingId);
        handleSelectFinding(visibleFindings[(idx + 1) % visibleFindings.length].id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const idx = visibleFindings.findIndex(f => f.id === activeFindingId);
        handleSelectFinding(visibleFindings[(idx - 1 + visibleFindings.length) % visibleFindings.length].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasAnalyzed, activeTab, visibleFindings, activeFindingId]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const handleAnalyze = (textToAnalyze?: string, title?: string) => {
    const target = textToAnalyze ?? sourceText;
    if (!target.trim()) {
      setInputError('Enter a client message to analyse.');
      composerRef.current?.focus();
      return;
    }
    if (target.length > MAX_INPUT_LENGTH) {
      setInputError(`Exceeds ${MAX_INPUT_LENGTH.toLocaleString()} characters.`);
      return;
    }
    setInputError(null);
    const res = analyze(target);
    setSourceText(target);
    if (title) setDocTitle(title);
    else if (!hasAnalyzed && docTitle === 'Untitled request') {
      const snippet = target.trim().replace(/\s+/g, ' ').slice(0, 36);
      setDocTitle(snippet.length < target.trim().length ? `${snippet}…` : snippet);
    }
    setHasAnalyzed(true);
    setEditingSource(false);
    setStatusFilter('all');
    setPriorityFilter('all');
    setStatusOverrides({});
    setDismissedFindings([]);
    setDismissedQuestions([]);
    setDeselectedQuestions([]);
    setCustomQuestions([]);
    setActiveFindingId(res.findings[0]?.id ?? null);
    setBrief(buildInitialBrief(res));
    setChecklist(buildChecklist(res.findings, res.open));
    setActiveTab('review');
  };

  const handleReset = () => {
    if (hasAnalyzed && sourceText.trim().length > 0) {
      const ok = window.confirm('Start a new request? This clears current text and local edits.');
      if (!ok) return;
    }
    setSourceText('');
    setDocTitle('Untitled request');
    setHasAnalyzed(false);
    setEditingSource(false);
    setActiveFindingId(null);
    setStatusFilter('all');
    setPriorityFilter('all');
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
    setTimeout(() => {
      findingRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const handleJumpToField = (field: Field) => {
    setActiveTab('brief');
    setTimeout(() => {
      fieldInputRefs.current[field]?.focus();
      fieldInputRefs.current[field]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleStepFinding = (dir: -1 | 1) => {
    if (visibleFindings.length === 0) return;
    const idx = visibleFindings.findIndex(f => f.id === activeFindingId);
    const nextIdx = idx === -1 ? 0 : (idx + dir + visibleFindings.length) % visibleFindings.length;
    handleSelectFinding(visibleFindings[nextIdx].id);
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
    a.download = 'brief.md';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded brief.md');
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

  const statusCounts = useMemo(
    () => ({
      all: findings.length,
      confirmed: findings.filter(f => f.status === 'confirmed').length,
      excluded: findings.filter(f => f.status === 'excluded').length,
      unclear: findings.filter(f => f.status === 'unclear').length,
      review: findings.filter(f => f.status === 'review').length,
    }),
    [findings],
  );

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

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-zinc-900">
      {/* Top App Toolbar (48px) */}
      <header className="no-print flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 bg-white px-3.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-white">
            <span className="text-[11px] font-bold tracking-tight">B</span>
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-zinc-900">BriefReady</span>
          <span className="text-zinc-300">/</span>
          <span className="truncate text-[13px] text-zinc-500">{docTitle}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1 text-[11.5px] text-zinc-400 sm:inline-flex">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Local
          </span>

          {hasAnalyzed ? (
            <>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-[12px] font-medium text-zinc-700 transition hover:bg-zinc-50 hover:text-zinc-900"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                New
              </button>
              <button
                type="button"
                onClick={() =>
                  handleCopy(buildQuestionsText(selectedQuestions), `${selectedQuestions.length} questions`)
                }
                className="inline-flex h-7 items-center gap-1.5 rounded-md bg-zinc-900 px-2.5 text-[12px] font-medium text-white transition hover:bg-zinc-800"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Copy questions</span>
                <span className="tabular-nums opacity-75">({selectedQuestions.length})</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleAnalyze()}
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-zinc-900 px-3 text-[12px] font-medium text-white transition hover:bg-zinc-800"
            >
              Analyse
            </button>
          )}
        </div>
      </header>

      {/* Main App Shell */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Navigation Rail (desktop) */}
        <aside className="no-print hidden w-56 shrink-0 flex-col justify-between border-r border-zinc-200 bg-zinc-50/70 md:flex">
          <div className="flex-1 overflow-y-auto px-2.5 py-3">
            {hasAnalyzed && (
              <div className="mb-5">
                <p className="mb-1.5 px-2 text-[10.5px] font-medium uppercase tracking-wider text-zinc-400">
                  Workspace
                </p>
                <nav aria-label="Workspace views" className="space-y-0.5">
                  {navItems.map(item => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[13px] transition ${
                          active
                            ? 'bg-zinc-200/70 font-medium text-zinc-900'
                            : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className={`h-3.5 w-3.5 ${active ? 'text-zinc-900' : 'text-zinc-400'}`} />
                          {item.label}
                        </span>
                        {item.count !== undefined && (
                          <span className="tabular-nums text-[11px] text-zinc-400">{item.count}</span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            )}

            <div>
              <p className="mb-1.5 px-2 text-[10.5px] font-medium uppercase tracking-wider text-zinc-400">
                Samples
              </p>
              <div className="space-y-0.5">
                {SAMPLE_REQUESTS.map(sample => {
                  const isCurrent = hasAnalyzed && sourceText === sample.text;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleAnalyze(sample.text, sample.label)}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[12.5px] transition ${
                        isCurrent
                          ? 'bg-zinc-200/70 font-medium text-zinc-900'
                          : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                      }`}
                    >
                      <span className="truncate">{sample.label}</span>
                      <span className="ml-2 shrink-0 text-[10px] text-zinc-400">{sample.tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sidebar footer */}
          <div className="border-t border-zinc-200 p-3">
            {hasAnalyzed ? (
              <ReadinessMeter
                compact
                settled={readiness.settled}
                unclearFields={readiness.unclearFields}
                missing={readiness.missing}
              />
            ) : (
              <p className="text-[11px] leading-relaxed text-zinc-500">
                Deterministic local rules. No request text leaves this browser.
              </p>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {!hasAnalyzed ? (
            /* ===================== FOCUSED NEW REQUEST EDITOR ===================== */
            <div className="flex flex-1 flex-col overflow-y-auto">
              <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-10 sm:py-14">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-zinc-900">New project request</h1>
                  <p className="mt-1 text-[13px] text-zinc-500">
                    Paste a client message to extract confirmed scope, exclusions, vague terms, and follow-up questions.
                  </p>
                </div>

                <div className="mt-6 flex flex-1 flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white focus-within:border-zinc-400">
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
                    placeholder="Need a simple 5-page bakery site with an online menu, no blog, launch ASAP..."
                    className="min-h-[220px] flex-1 resize-none bg-transparent p-4 text-[14px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                    autoFocus
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/60 px-3.5 py-2.5">
                    <div className="flex items-center gap-3 text-[11.5px] text-zinc-500">
                      <span
                        className={`tabular-nums font-mono text-[11px] ${
                          sourceText.length > MAX_INPUT_LENGTH ? 'font-medium text-red-600' : 'text-zinc-400'
                        }`}
                      >
                        {sourceText.length.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()}
                      </span>
                      <span className="hidden sm:inline text-zinc-400">Ctrl+Enter to analyse</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAnalyze()}
                      className="inline-flex h-7 items-center rounded-md bg-zinc-900 px-3 text-[12px] font-medium text-white transition hover:bg-zinc-800"
                    >
                      Analyse request
                    </button>
                  </div>
                </div>

                {inputError && (
                  <div role="alert" className="mt-2.5 flex items-center gap-1.5 text-[12px] font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{inputError}</span>
                  </div>
                )}

                {/* Mobile / quick sample chips */}
                <div className="mt-6">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Open a sample
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {SAMPLE_REQUESTS.map(sample => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleAnalyze(sample.text, sample.label)}
                        className="flex flex-col rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-left transition hover:border-zinc-300 hover:bg-zinc-50/70"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium text-zinc-900">{sample.label}</span>
                          <span className="text-[10.5px] text-zinc-400">{sample.tag}</span>
                        </div>
                        <span className="mt-0.5 line-clamp-1 text-[11.5px] text-zinc-500">{sample.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ===================== SPLIT-PANE APP WORKBENCH ===================== */
            <>
              {/* Mobile tab bar */}
              <nav
                aria-label="Mobile workspace views"
                className="no-print flex shrink-0 overflow-x-auto border-b border-zinc-200 bg-zinc-50 px-2 md:hidden"
              >
                {navItems.map(item => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`shrink-0 border-b-2 px-3 py-2 text-[12.5px] font-medium ${
                        active ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-500'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
                {/* LEFT DOCUMENT PANE: Source + Inspector */}
                <section className="no-print flex min-h-0 flex-col border-b border-zinc-200 lg:col-span-5 lg:border-b-0 lg:border-r">
                  {/* Pane header */}
                  <div className="flex h-10 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
                    <span className="text-[12px] font-medium text-zinc-500">Original request</span>
                    <button
                      type="button"
                      onClick={() => setEditingSource(v => !v)}
                      className="text-[12px] font-medium text-zinc-600 transition hover:text-zinc-900"
                    >
                      {editingSource ? 'Done' : 'Edit text'}
                    </button>
                  </div>

                  {/* Scrollable source text */}
                  <div className="flex-1 overflow-y-auto px-5 py-4">
                    {editingSource ? (
                      <div className="flex h-full flex-col gap-3">
                        <textarea
                          value={sourceText}
                          onChange={e => setSourceText(e.target.value)}
                          className="min-h-[180px] flex-1 resize-none rounded-md border border-zinc-200 p-3 text-[13.5px] leading-relaxed text-zinc-900 focus:border-zinc-400 focus:outline-none"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleAnalyze(sourceText)}
                            className="h-7 rounded-md bg-zinc-900 px-3 text-[12px] font-medium text-white hover:bg-zinc-800"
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
                        filterStatus={statusFilter}
                        onSelect={id => handleSelectFinding(id, true)}
                      />
                    )}
                  </div>

                  {/* Legend */}
                  {!editingSource && (
                    <div className="flex shrink-0 flex-wrap gap-x-3 gap-y-1 border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-500">
                      {(['confirmed', 'excluded', 'unclear', 'review'] as Status[]).map(st => (
                        <span key={st} className="inline-flex items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[st].dotClass}`} aria-hidden="true" />
                          {STATUS_META[st].label}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Docked Evidence Inspector */}
                  {activeFinding && (
                    <div
                      aria-label="Evidence Inspector"
                      className="shrink-0 border-t border-zinc-200 bg-zinc-50/90 px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <StatusBadge status={activeFinding.status} compact />
                          <span className="truncate text-[12px] font-medium text-zinc-900">{activeFinding.rule}</span>
                          <span className="shrink-0 font-mono text-[10.5px] text-zinc-400">
                            [{activeFinding.start}–{activeFinding.end}]
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveFindingId(null)}
                          aria-label="Close inspector"
                          className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <p className="mt-1.5 text-[12px] leading-relaxed text-zinc-600">{activeFinding.reason}</p>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex overflow-hidden rounded-md border border-zinc-200 bg-white">
                          {(['confirmed', 'excluded', 'unclear'] as Status[]).map(st => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setStatusOverrides(prev => ({ ...prev, [activeFinding.id]: st }));
                                showToast(`Marked as ${STATUS_META[st].label}`);
                              }}
                              className={`border-r border-zinc-200 px-2 py-1 text-[11px] font-medium last:border-r-0 transition ${
                                activeFinding.status === st
                                  ? 'bg-zinc-900 text-white'
                                  : 'text-zinc-600 hover:bg-zinc-50'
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
                            showToast('Dismissed');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-red-600"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* RIGHT STRUCTURED PANE */}
                <section className="flex min-h-0 flex-col overflow-hidden bg-white lg:col-span-7">
                  {/* Pane Sub-toolbar */}
                  <div className="no-print flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-100 px-4">
                    {activeTab === 'review' ? (
                      <>
                        <div className="flex items-center gap-1 overflow-x-auto">
                          {(
                            [
                              { id: 'all', label: 'All', count: statusCounts.all },
                              { id: 'confirmed', label: 'Confirmed', count: statusCounts.confirmed },
                              { id: 'excluded', label: 'Excluded', count: statusCounts.excluded },
                              { id: 'unclear', label: 'Unclear', count: statusCounts.unclear },
                              { id: 'review', label: 'Review', count: statusCounts.review },
                            ] as { id: Status | 'all'; label: string; count: number }[]
                          ).map(pill => {
                            const active = statusFilter === pill.id;
                            return (
                              <button
                                key={pill.id}
                                type="button"
                                onClick={() => setStatusFilter(pill.id)}
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-medium transition ${
                                  active
                                    ? 'bg-zinc-900 text-white'
                                    : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800'
                                }`}
                              >
                                {pill.label}{' '}
                                <span className={`tabular-nums ${active ? 'text-zinc-300' : 'text-zinc-400'}`}>
                                  {pill.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="hidden items-center gap-0.5 sm:flex">
                          <button
                            type="button"
                            onClick={() => handleStepFinding(-1)}
                            aria-label="Previous finding"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStepFinding(1)}
                            aria-label="Next finding"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    ) : activeTab === 'brief' ? (
                      <div className="flex w-full items-center justify-between gap-2 overflow-x-auto">
                        <span className="shrink-0 text-[12px] font-medium text-zinc-500">
                          Editable brief · open fields read “To be confirmed”
                        </span>
                        <span className="tabular-nums shrink-0 text-[11.5px] font-medium text-zinc-500">
                          {readiness.settled.length} of 7 settled
                        </span>
                      </div>
                    ) : activeTab === 'checklist' ? (
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-zinc-500">Deliverables & open items</span>
                        <span className="tabular-nums text-[11.5px] text-zinc-500">
                          {completedChecklistCount} of {checklist.length} done
                        </span>
                      </div>
                    ) : activeTab === 'questions' ? (
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {(['all', 'high', 'medium', 'low'] as (Priority | 'all')[]).map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setPriorityFilter(p)}
                              className={`rounded-md px-2 py-0.5 text-[11.5px] font-medium capitalize transition ${
                                priorityFilter === p
                                  ? 'bg-zinc-900 text-white'
                                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800'
                              }`}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(buildQuestionsText(selectedQuestions), `${selectedQuestions.length} questions`)
                          }
                          className="text-[11.5px] font-medium text-zinc-700 hover:text-zinc-900"
                        >
                          Copy {selectedQuestions.length} selected
                        </button>
                      </div>
                    ) : (
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setExportMode('email')}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium ${
                              exportMode === 'email' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100'
                            }`}
                          >
                            <Mail className="h-3 w-3" /> Email
                          </button>
                          <button
                            type="button"
                            onClick={() => setExportMode('markdown')}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium ${
                              exportMode === 'markdown' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100'
                            }`}
                          >
                            <FileText className="h-3 w-3" /> Markdown
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                exportMode === 'email' ? clientEmail : markdownBrief,
                                exportMode === 'email' ? 'Email draft' : 'Markdown brief',
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadMarkdown}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <Download className="h-3 w-3" /> .md
                          </button>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <Printer className="h-3 w-3" /> Print
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Scrollable Right Pane Body */}
                  <div className="flex-1 overflow-y-auto">
                    {/* -------- REVIEW VIEW (hairline table list) -------- */}
                    {activeTab === 'review' && (
                      <div className="divide-y divide-zinc-100">
                        {visibleFindings.length === 0 ? (
                          <p className="px-5 py-10 text-center text-[13px] text-zinc-400">
                            No findings in this filter.
                          </p>
                        ) : (
                          visibleFindings.map(f => {
                            const active = activeFindingId === f.id;
                            return (
                              <div
                                key={f.id}
                                ref={el => {
                                  findingRefs.current[f.id] = el;
                                }}
                                role="button"
                                tabIndex={0}
                                onClick={() => handleSelectFinding(f.id)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleSelectFinding(f.id);
                                  }
                                }}
                                className={`flex items-start gap-4 px-4 py-3 text-left transition ${
                                  active ? 'bg-zinc-100/80' : 'hover:bg-zinc-50'
                                }`}
                              >
                                <div className="w-24 shrink-0 pt-0.5">
                                  <StatusBadge status={f.status} compact />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13.5px] font-medium text-zinc-900">“{f.quote}”</p>
                                  <p className="mt-0.5 text-[12px] text-zinc-500">
                                    {f.field ? `${FIELD_LABELS[f.field]} · ` : ''}
                                    {f.rule}
                                  </p>
                                </div>
                                <span className="hidden shrink-0 pt-0.5 font-mono text-[10.5px] text-zinc-400 sm:inline">
                                  {f.start}–{f.end}
                                </span>
                              </div>
                            );
                          })
                        )}

                        {statusFilter === 'all' && readiness.missing.length > 0 && (
                          <div className="flex items-start gap-4 bg-zinc-50/60 px-4 py-3">
                            <div className="w-24 shrink-0 pt-0.5">
                              <StatusBadge status="missing" compact />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-medium text-zinc-900">
                                {readiness.missing.map(f => FIELD_LABELS[f]).join(', ')}
                              </p>
                              <p className="mt-0.5 text-[12px] text-zinc-500">
                                Not mentioned in request — added to questions
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* -------- BRIEF VIEW (clean settings-style form) -------- */}
                    {activeTab === 'brief' && (
                      <div className="divide-y divide-zinc-100">
                        <div className="px-4 py-3">
                          <ReadinessMeter
                            settled={readiness.settled}
                            unclearFields={readiness.unclearFields}
                            missing={readiness.missing}
                            onSelectField={handleJumpToField}
                          />
                        </div>

                        {FIELDS.map(field => {
                          const value = effectiveBrief.fields[field] ?? 'To be confirmed';
                          const isOpen = value.toLowerCase().startsWith('to be confirmed');
                          return (
                            <div
                              key={field}
                              className="grid gap-1.5 px-4 py-3 sm:grid-cols-12 sm:items-start sm:gap-4"
                            >
                              <div className="sm:col-span-4 sm:pt-1.5">
                                <label
                                  htmlFor={`brief-${field}`}
                                  className="flex items-center gap-1.5 text-[12.5px] font-medium text-zinc-800"
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${isOpen ? 'bg-amber-500' : 'bg-emerald-600'}`}
                                    aria-hidden="true"
                                  />
                                  {FIELD_LABELS[field]}
                                </label>
                                <p className="mt-0.5 text-[11px] text-zinc-400">{FIELD_HINTS[field]}</p>
                              </div>
                              <div className="sm:col-span-8">
                                <input
                                  ref={el => {
                                    fieldInputRefs.current[field] = el;
                                  }}
                                  id={`brief-${field}`}
                                  type="text"
                                  value={value}
                                  onChange={e => handleUpdateField(field, e.target.value)}
                                  className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[13px] text-zinc-900 focus:border-zinc-400 focus:outline-none"
                                />
                              </div>
                            </div>
                          );
                        })}

                        {effectiveBrief.exclusions.length > 0 && (
                          <div className="grid gap-1.5 px-4 py-3 sm:grid-cols-12 sm:gap-4">
                            <span className="text-[12.5px] font-medium text-zinc-800 sm:col-span-4">Out of scope</span>
                            <div className="flex flex-wrap gap-1.5 sm:col-span-8">
                              {effectiveBrief.exclusions.map(ex => (
                                <span
                                  key={ex}
                                  className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[12px] text-zinc-600"
                                >
                                  {ex}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2 px-4 py-3.5">
                          <p className="text-[12.5px] font-medium text-zinc-800">Notes</p>
                          {effectiveBrief.manualNotes.map((note, idx) => (
                            <div
                              key={`${note}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[12.5px] text-zinc-700"
                            >
                              <span className="flex items-center gap-2">
                                <span>{note}</span>
                                <span className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                                  Added by you
                                </span>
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
                                className="text-zinc-400 hover:text-zinc-700"
                              >
                                <X className="h-3.5 w-3.5" />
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
                              placeholder="Add a note or assumption..."
                              className="flex-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-[12.5px] focus:border-zinc-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleAddNote}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                            >
                              <Plus className="h-3 w-3" /> Add
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* -------- CHECKLIST VIEW -------- */}
                    {activeTab === 'checklist' && (
                      <div className="divide-y divide-zinc-100">
                        {checklist.map(item => (
                          <label
                            key={item.id}
                            className="flex cursor-pointer items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50"
                          >
                            <input
                              type="checkbox"
                              checked={item.checked}
                              onChange={() =>
                                setChecklist(prev =>
                                  prev.map(c => (c.id === item.id ? { ...c, checked: !c.checked } : c)),
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900"
                            />
                            <span
                              className={`flex-1 text-[13px] ${
                                item.checked ? 'text-zinc-400 line-through' : 'text-zinc-800'
                              }`}
                            >
                              {item.label}
                            </span>
                            <span className="text-[11px] text-zinc-400">
                              {item.source === 'manual'
                                ? 'Added by you'
                                : item.kind === 'open'
                                  ? 'Open'
                                  : item.kind === 'excluded'
                                    ? 'Excluded'
                                    : 'Deliverable'}
                            </span>
                          </label>
                        ))}

                        <div className="flex gap-2 px-4 py-3">
                          <input
                            type="text"
                            value={newChecklistItem}
                            onChange={e => setNewChecklistItem(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleAddChecklist();
                            }}
                            placeholder="Add checklist item..."
                            className="flex-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-[13px] focus:border-zinc-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddChecklist}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <Plus className="h-3 w-3" /> Add
                          </button>
                        </div>
                      </div>
                    )}

                    {/* -------- QUESTIONS VIEW -------- */}
                    {activeTab === 'questions' && (
                      <div className="divide-y divide-zinc-100">
                        {filteredQuestions.length === 0 ? (
                          <p className="px-5 py-10 text-center text-[13px] text-zinc-400">
                            No questions in this priority.
                          </p>
                        ) : (
                          filteredQuestions.map(q => {
                            const selected = !deselectedQuestions.includes(q.id);
                            return (
                              <div
                                key={q.id}
                                className={`flex items-start gap-3 px-4 py-3 transition ${
                                  selected ? 'hover:bg-zinc-50' : 'opacity-50'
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
                                  className="mt-1 h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13.5px] font-medium text-zinc-900">{q.question}</p>
                                  <p className="mt-0.5 flex items-center gap-2 text-[11.5px] text-zinc-500">
                                    <span className="inline-flex items-center gap-1 capitalize">
                                      <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[q.priority]}`} />
                                      {q.priority}
                                    </span>
                                    <span className="text-zinc-300">·</span>
                                    <span>{q.reason}</span>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDismissedQuestions(prev => [...prev, q.id])}
                                  aria-label="Delete question"
                                  className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}

                        <div className="flex gap-2 px-4 py-3">
                          <input
                            type="text"
                            value={newQuestion}
                            onChange={e => setNewQuestion(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleAddQuestion();
                            }}
                            placeholder="Add a custom question..."
                            className="flex-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-[13px] focus:border-zinc-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddQuestion}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            <Plus className="h-3 w-3" /> Add
                          </button>
                        </div>
                      </div>
                    )}

                    {/* -------- EXPORT VIEW -------- */}
                    {activeTab === 'export' && (
                      <div className="p-4">
                        {exportMode === 'email' ? (
                          <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
                            <div className="border-b border-zinc-100 bg-zinc-50 px-3.5 py-2 text-[12px] text-zinc-500">
                              <span className="font-medium text-zinc-800">Subject:</span> Quick questions before I
                              confirm your project brief
                            </div>
                            <pre className="whitespace-pre-wrap p-4 font-sans text-[13.5px] leading-relaxed text-zinc-800">
                              {clientEmail.replace(/^Subject:.*\n\n/, '')}
                            </pre>
                          </div>
                        ) : (
                          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-4 font-mono text-[12px] leading-relaxed text-zinc-800">
                            {markdownBrief}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}
        </main>
      </div>

      {/* Print-only summary */}
      {hasAnalyzed && (
        <section className="print-only hidden p-6">
          <h1 className="text-xl font-semibold">BriefReady — Project Brief</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {readiness.settled.length} of {FIELDS.length} fields settled
          </p>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-xs leading-relaxed">{markdownBrief}</pre>
        </section>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-[12px] font-medium text-white shadow-sm"
        >
          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
