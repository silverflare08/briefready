import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  Mail,
  MessageSquareText,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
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

const STORAGE_KEY = 'briefready_workspace_v1';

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
  hasAnalyzed: boolean;
  statusOverrides: Record<string, Status>;
  dismissedFindings: string[];
  brief: BriefDraft | null;
  checklist: ChecklistItem[];
  dismissedQuestions: string[];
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
      const label = `Confirm out of scope: "${f.quote}"`;
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        items.push({ id: `chk-ex-${f.id}`, label, checked: false, source: 'engine', kind: 'excluded' });
      }
    }
  }

  for (const field of openFields) {
    const label = `Clarify ${FIELD_LABELS[field].toLowerCase()}`;
    items.push({ id: `chk-open-${field}`, label, checked: false, source: 'engine', kind: 'open' });
  }

  return items;
}

const PRIORITY_STYLE: Record<Priority, string> = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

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
  const [customQuestions, setCustomQuestions] = useState<ClientQuestion[]>(saved?.customQuestions ?? []);

  const [newNote, setNewNote] = useState('');
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [exportMode, setExportMode] = useState<'email' | 'markdown'>('email');
  const [toast, setToast] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const findingRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Run deterministic in-browser analysis whenever sourceText changes (when analyzed)
  const rawResult = useMemo(() => analyze(sourceText), [sourceText]);

  // Apply user overrides & dismissals cleanly without altering source spans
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
          reason: `Manually relabelled from ${STATUS_META[f.status].label} to ${STATUS_META[override].label}.`,
        };
      });
  }, [rawResult.findings, statusOverrides, dismissedFindings]);

  // Recompute readiness meter based on effective findings + manual brief edits
  const readiness = useMemo(() => {
    const settled = FIELDS.filter(field => {
      const manualVal = brief?.fields[field]?.trim();
      const manuallySettled = manualVal && !manualVal.toLowerCase().startsWith('to be confirmed');
      if (manuallySettled) return true;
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
    const combined = [...rawResult.questions, ...customQuestions];
    return combined.filter(q => !dismissedQuestions.includes(q.id));
  }, [rawResult.questions, customQuestions, dismissedQuestions]);

  const effectiveBrief: BriefDraft = useMemo(() => {
    if (brief) return brief;
    return buildInitialBrief(rawResult);
  }, [brief, rawResult]);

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
      customQuestions,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [sourceText, hasAnalyzed, statusOverrides, dismissedFindings, brief, checklist, dismissedQuestions, customQuestions]);

  // Escape clears active highlight
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveFindingId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Toast auto-hide
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const handleAnalyze = (textToAnalyze?: string) => {
    const target = textToAnalyze ?? sourceText;
    if (!target.trim()) {
      setInputError('Paste a client message or pick a sample request first.');
      return;
    }
    if (target.length > MAX_INPUT_LENGTH) {
      setInputError(`Message is too long (${target.length.toLocaleString()} chars). Maximum is ${MAX_INPUT_LENGTH.toLocaleString()}.`);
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
    setCustomQuestions([]);
    setActiveFindingId(null);
    setBrief(buildInitialBrief(res));
    setChecklist(buildChecklist(res.findings, res.open));
    setActiveTab('review');
  };

  const handleReset = () => {
    if (hasAnalyzed && sourceText.trim().length > 0) {
      const ok = window.confirm('Start a new request? This clears your current message, edits, and local autosave.');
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
    setCustomQuestions([]);
    setInputError(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleSelectFinding = (id: string, switchTab = false) => {
    setActiveFindingId(id);
    if (switchTab) setActiveTab('review');
    setTimeout(() => {
      findingRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleRelabel = (id: string, status: Status) => {
    setStatusOverrides(prev => ({ ...prev, [id]: status }));
    showToast(`Marked as ${STATUS_META[status].label}`);
  };

  const handleDismissFinding = (id: string) => {
    setDismissedFindings(prev => [...prev, id]);
    if (activeFindingId === id) setActiveFindingId(null);
    showToast('Finding dismissed');
  };

  const handleCopy = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showToast(`${label} copied to clipboard`);
    } catch {
      showToast('Copy failed — select the text manually');
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, allQuestions);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'briefready-project-brief.md';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Markdown brief downloaded');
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

  const groupedFindings = useMemo(
    () => ({
      confirmed: findings.filter(f => f.status === 'confirmed'),
      excluded: findings.filter(f => f.status === 'excluded'),
      unclear: findings.filter(f => f.status === 'unclear'),
      review: findings.filter(f => f.status === 'review'),
    }),
    [findings],
  );

  const clientEmail = useMemo(
    () => buildClientEmail(effectiveBrief, allQuestions),
    [effectiveBrief, allQuestions],
  );

  const markdownBrief = useMemo(
    () => buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, allQuestions),
    [sourceText, effectiveBrief, readiness.settled.length, allQuestions],
  );

  const completedChecklistCount = checklist.filter(c => c.checked).length;

  return (
    <div className="min-h-screen bg-[#F5F7F6] text-slate-900">
      {/* Header */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#115E49] text-white shadow-xs">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight tracking-tight text-slate-900">BriefReady</h1>
              <p className="text-xs text-slate-500">See what was said, and what still needs asking.</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-medium text-emerald-800 sm:inline-flex">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Private · Runs locally
            </span>
            {hasAnalyzed && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                New request
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {!hasAnalyzed ? (
          /* ===================== LANDING / PASTE SCREEN ===================== */
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Quote or it is not a fact · Zero AI guesswork
              </div>
              <h2 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Turn a messy client message into a brief you can trust.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Paste a request from WhatsApp, email, or chat. BriefReady keeps every word visible, verifies exact
                quotes, flags vague terms and exclusions, and prepares client questions you can send in under a minute.
              </p>
            </div>

            <div className="mt-8 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="client-request-input" className="text-sm font-semibold text-slate-800">
                  Client message
                </label>
                <span
                  className={`font-mono text-[11px] ${
                    sourceText.length > MAX_INPUT_LENGTH ? 'font-semibold text-rose-600' : 'text-slate-400'
                  }`}
                >
                  {sourceText.length.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()}
                </span>
              </div>

              <textarea
                id="client-request-input"
                rows={6}
                value={sourceText}
                onChange={e => {
                  setSourceText(e.target.value);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={e => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAnalyze();
                }}
                placeholder="Paste a client request here, e.g. Need a simple 5-page bakery site with an online menu, no blog, launch ASAP..."
                className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#115E49] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
              />

              {inputError && (
                <div role="alert" className="mt-2.5 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{inputError}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-500">
                  Tip: Press <kbd className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">Ctrl</kbd> +{' '}
                  <kbd className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">Enter</kbd> to analyse.
                  Nothing leaves your browser.
                </p>
                <button
                  type="button"
                  onClick={() => handleAnalyze()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#115E49] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0D4B3A] focus:outline-none focus:ring-2 focus:ring-[#115E49]/40"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Analyse request
                </button>
              </div>
            </div>

            {/* Sample Requests */}
            <div className="mt-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Or try a sample request</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {SAMPLE_REQUESTS.map(sample => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleAnalyze(sample.text)}
                    className="group rounded-xl border border-slate-200/90 bg-white p-4 text-left shadow-xs transition hover:border-[#115E49]/50 hover:shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 group-hover:text-[#115E49]">
                        {sample.label}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        {sample.tag}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{sample.description}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ===================== TWO-PANE REVIEW WORKSPACE ===================== */
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            {/* LEFT PANE: Original Request + Evidence Inspector + Readiness Meter */}
            <div className="no-print space-y-4 lg:sticky lg:top-20 lg:col-span-5">
              {/* Original Request Card */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">Original request</h2>
                  <button
                    type="button"
                    onClick={() => setEditingSource(v => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                  >
                    {editingSource ? (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View highlights
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit text
                      </>
                    )}
                  </button>
                </div>

                {editingSource ? (
                  <div>
                    <textarea
                      rows={6}
                      value={sourceText}
                      onChange={e => setSourceText(e.target.value)}
                      className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 focus:border-[#115E49] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
                    />
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleAnalyze(sourceText)}
                        className="rounded-lg bg-[#115E49] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D4B3A]"
                      >
                        Re-analyse
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="max-h-[420px] overflow-y-auto pr-1">
                    <SourceViewer
                      text={sourceText}
                      findings={findings}
                      activeId={activeFindingId}
                      onSelect={id => handleSelectFinding(id, true)}
                    />
                  </div>
                )}

                {/* Legend */}
                {!editingSource && (
                  <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    {(['confirmed', 'excluded', 'unclear', 'review'] as Status[]).map(st => (
                      <span key={st} className="inline-flex items-center gap-1">
                        <span className={`h-2 w-2 rounded-full ${STATUS_META[st].dotClass}`} aria-hidden="true" />
                        {STATUS_META[st].label}
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Evidence Inspector Card (appears when a quote is selected) */}
              {activeFinding && (
                <section
                  aria-label="Evidence Inspector"
                  className="rounded-2xl border border-[#115E49]/30 bg-white p-4 shadow-sm ring-1 ring-[#115E49]/10"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#115E49]">
                        Evidence Inspector
                      </span>
                      <StatusBadge status={activeFinding.status} compact />
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveFindingId(null)}
                      aria-label="Close evidence inspector"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 font-medium text-slate-900 text-sm">
                    “{activeFinding.quote}”
                  </p>
                  <dl className="mt-2.5 space-y-1 text-xs text-slate-600">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Rule matched</dt>
                      <dd className="font-medium text-slate-800">{activeFinding.rule}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Source span</dt>
                      <dd className="font-mono text-[11px] text-emerald-700">
                        verified [{activeFinding.start}–{activeFinding.end}]
                      </dd>
                    </div>
                    {activeFinding.field && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-400">Brief field</dt>
                        <dd className="font-medium text-slate-800">{FIELD_LABELS[activeFinding.field]}</dd>
                      </div>
                    )}
                    <div className="pt-1 text-slate-600">{activeFinding.reason}</div>
                  </dl>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                    <span className="mr-1 text-[11px] font-medium text-slate-400">Relabel:</span>
                    {(['confirmed', 'excluded', 'unclear'] as Status[]).map(st => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleRelabel(activeFinding.id, st)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          activeFinding.status === st
                            ? 'border-[#115E49] bg-[#115E49] text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {STATUS_META[st].label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleDismissFinding(activeFinding.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Dismiss
                    </button>
                  </div>
                </section>
              )}

              {/* Readiness Meter Card */}
              <ReadinessMeter
                settled={readiness.settled}
                unclearFields={readiness.unclearFields}
                missing={readiness.missing}
                onSelectField={() => setActiveTab('brief')}
              />

              {/* Autosave footnote */}
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Saved locally in this browser · Never sent to any server
              </p>
            </div>

            {/* RIGHT PANE: Tabbed Review / Brief / Checklist / Questions / Export */}
            <div className="print-container rounded-2xl border border-slate-200/90 bg-white shadow-xs lg:col-span-7">
              {/* Tabs */}
              <nav
                aria-label="Workspace views"
                className="no-print flex overflow-x-auto border-b border-slate-200/80 px-4 pt-2 sm:px-5"
              >
                {(
                  [
                    { id: 'review', label: 'Review', count: findings.length },
                    { id: 'brief', label: 'Brief' },
                    { id: 'checklist', label: 'Checklist', count: `${completedChecklistCount}/${checklist.length}` },
                    { id: 'questions', label: 'Questions', count: allQuestions.length },
                    { id: 'export', label: 'Export' },
                  ] as { id: TabId; label: string; count?: number | string }[]
                ).map(tab => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative mr-5 flex shrink-0 items-center gap-1.5 border-b-2 pb-3 pt-2 text-sm font-semibold transition ${
                        active
                          ? 'border-[#115E49] text-[#115E49]'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.count !== undefined && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            active ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Tab Content */}
              <div className="p-4 sm:p-5">
                {/* ---------- TAB 1: REVIEW ---------- */}
                {activeTab === 'review' && (
                  <div className="space-y-4">
                    <p className="text-xs text-slate-500">
                      Click any finding below to highlight and inspect its exact quote in the original message.
                    </p>

                    {findings.length === 0 && (
                      <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                        No findings yet. Try adding more detail or click <strong>Edit text</strong> to revise the request.
                      </div>
                    )}

                    {/* Confirmed */}
                    {groupedFindings.confirmed.length > 0 && (
                      <div className="space-y-2">
                        {groupedFindings.confirmed.map(f => (
                          <FindingRow
                            key={f.id}
                            finding={f}
                            active={activeFindingId === f.id}
                            refCb={el => {
                              findingRefs.current[f.id] = el;
                            }}
                            onClick={() => handleSelectFinding(f.id)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Excluded */}
                    {groupedFindings.excluded.length > 0 && (
                      <div className="space-y-2">
                        {groupedFindings.excluded.map(f => (
                          <FindingRow
                            key={f.id}
                            finding={f}
                            active={activeFindingId === f.id}
                            refCb={el => {
                              findingRefs.current[f.id] = el;
                            }}
                            onClick={() => handleSelectFinding(f.id)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Unclear */}
                    {groupedFindings.unclear.length > 0 && (
                      <div className="space-y-2">
                        {groupedFindings.unclear.map(f => (
                          <FindingRow
                            key={f.id}
                            finding={f}
                            active={activeFindingId === f.id}
                            refCb={el => {
                              findingRefs.current[f.id] = el;
                            }}
                            onClick={() => handleSelectFinding(f.id)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Missing Fields Summary Row (matching PDF mockup!) */}
                    {readiness.missing.length > 0 && (
                      <div className="flex flex-col gap-2 rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5 sm:flex-row sm:items-start sm:gap-4">
                        <div className="shrink-0 pt-0.5 sm:w-28">
                          <StatusBadge status="missing" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900">
                            {readiness.missing.map(f => FIELD_LABELS[f]).join(', ')}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Not mentioned in the request. Added to your client questions automatically.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Your Review */}
                    {groupedFindings.review.length > 0 && (
                      <div className="space-y-2">
                        {groupedFindings.review.map(f => (
                          <FindingRow
                            key={f.id}
                            finding={f}
                            active={activeFindingId === f.id}
                            refCb={el => {
                              findingRefs.current[f.id] = el;
                            }}
                            onClick={() => handleSelectFinding(f.id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ---------- TAB 2: EDITABLE BRIEF ---------- */}
                {activeTab === 'brief' && (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Open fields stay as <strong>“To be confirmed”</strong> until you edit them — no silent defaults.
                      </p>
                    </div>

                    <div className="space-y-3">
                      {FIELDS.map(field => {
                        const value = effectiveBrief.fields[field] ?? 'To be confirmed';
                        const isOpen = value.toLowerCase().startsWith('to be confirmed');
                        return (
                          <div key={field} className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <label htmlFor={`brief-${field}`} className="text-xs font-semibold text-slate-800">
                                {FIELD_LABELS[field]}
                              </label>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  isOpen ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isOpen ? 'Open' : 'Settled'}
                              </span>
                            </div>
                            <input
                              id={`brief-${field}`}
                              type="text"
                              value={value}
                              onChange={e => handleUpdateField(field, e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#115E49] focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
                            />
                            <p className="mt-1 text-[11px] text-slate-400">{FIELD_HINTS[field]}</p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Exclusions */}
                    {effectiveBrief.exclusions.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <h3 className="text-xs font-semibold text-slate-700">Out of scope (Excluded)</h3>
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                          {effectiveBrief.exclusions.map(ex => (
                            <li
                              key={ex}
                              className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700"
                            >
                              {ex}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Manual Notes ("Added by you") */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <h3 className="text-xs font-semibold text-slate-700">Additional notes</h3>
                      {effectiveBrief.manualNotes.length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {effectiveBrief.manualNotes.map((note, idx) => (
                            <li
                              key={`${note}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-800"
                            >
                              <span className="flex items-center gap-2">
                                <span>{note}</span>
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Added by you
                                </span>
                              </span>
                              <button
                                type="button"
                                aria-label="Remove note"
                                onClick={() =>
                                  setBrief(prev => {
                                    const base = prev ?? buildInitialBrief(rawResult);
                                    return {
                                      ...base,
                                      manualNotes: base.manualNotes.filter((_, i) => i !== idx),
                                    };
                                  })
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={newNote}
                          onChange={e => setNewNote(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleAddNote();
                          }}
                          placeholder="Add an assumption, hosting note, or reminder..."
                          className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-[#115E49] focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
                        />
                        <button
                          type="button"
                          onClick={handleAddNote}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ---------- TAB 3: CHECKLIST ---------- */}
                {activeTab === 'checklist' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Track agreed deliverables, exclusions, and open decisions before starting work.
                      </p>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {completedChecklistCount} of {checklist.length} done
                      </span>
                    </div>

                    <div className="space-y-2">
                      {checklist.map(item => (
                        <label
                          key={item.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                            item.checked
                              ? 'border-emerald-200/80 bg-emerald-50/40'
                              : 'border-slate-200/90 bg-white hover:border-slate-300'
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
                            className="h-4 w-4 rounded border-slate-300 text-[#115E49] focus:ring-[#115E49]"
                          />
                          <span
                            className={`flex-1 text-sm ${
                              item.checked ? 'text-slate-400 line-through' : 'text-slate-800'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.source === 'manual'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.kind === 'open'
                                  ? 'bg-amber-50 text-amber-800'
                                  : item.kind === 'excluded'
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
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
                    </div>

                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={newChecklistItem}
                        onChange={e => setNewChecklistItem(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleAddChecklist();
                        }}
                        placeholder="Add custom deliverable or task..."
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#115E49] focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
                      />
                      <button
                        type="button"
                        onClick={handleAddChecklist}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Add item
                      </button>
                    </div>
                  </div>
                )}

                {/* ---------- TAB 4: QUESTIONS ---------- */}
                {activeTab === 'questions' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Ordered by priority with duplicates removed. Ready to paste into email or WhatsApp.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(buildQuestionsText(allQuestions), 'Client questions')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#115E49] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D4B3A]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy all ({allQuestions.length})
                      </button>
                    </div>

                    {allQuestions.length === 0 ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center text-sm text-emerald-900">
                        Every question has been answered or dismissed. You are ready to send the brief!
                      </div>
                    ) : (
                      <ol className="space-y-2.5">
                        {allQuestions.map((q, idx) => (
                          <li
                            key={q.id}
                            className="flex items-start gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5"
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_STYLE[q.priority]}`}
                                >
                                  {q.priority}
                                </span>
                                <span className="text-[11px] text-slate-400">{q.reason}</span>
                              </div>
                              <p className="mt-1.5 text-sm font-medium text-slate-900">{q.question}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setDismissedQuestions(prev => [...prev, q.id])}
                              title="Remove question"
                              aria-label="Remove question"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}

                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={newQuestion}
                        onChange={e => setNewQuestion(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleAddQuestion();
                        }}
                        placeholder="Add your own question for the client..."
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#115E49] focus:outline-none focus:ring-2 focus:ring-[#115E49]/15"
                      />
                      <button
                        type="button"
                        onClick={handleAddQuestion}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                        Add
                      </button>
                    </div>
                  </div>
                )}

                {/* ---------- TAB 5: EXPORT PACK ---------- */}
                {activeTab === 'export' && (
                  <div className="space-y-4">
                    <div className="no-print flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                        <button
                          type="button"
                          onClick={() => setExportMode('email')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            exportMode === 'email'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          Client email draft
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportMode('markdown')}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            exportMode === 'markdown'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          Markdown brief
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              exportMode === 'email' ? clientEmail : markdownBrief,
                              exportMode === 'email' ? 'Email draft' : 'Markdown brief',
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#115E49] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D4B3A]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadMarkdown}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          .md
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          Print
                        </button>
                      </div>
                    </div>

                    <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-mono text-xs leading-relaxed text-slate-800">
                      {exportMode === 'email' ? clientEmail : markdownBrief}
                    </pre>
                  </div>
                )}
              </div>

              {/* Sticky Footer Action Bar (mirrors PDF mockup!) */}
              <div className="no-print flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 bg-slate-50/60 px-4 py-3.5 sm:px-5 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => handleCopy(buildQuestionsText(allQuestions), 'Client questions')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#115E49] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#0D4B3A]"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy client questions
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('brief')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#115E49]/30 bg-white px-4 py-2 text-sm font-semibold text-[#115E49] transition hover:bg-emerald-50"
                >
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  Edit brief
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('export')}
                  className="ml-auto hidden items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-200/60 sm:inline-flex"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export pack
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Print-only summary */}
      {hasAnalyzed && (
        <section className="print-only hidden p-6">
          <h1 className="text-2xl font-bold">BriefReady — Project Brief</h1>
          <p className="mt-1 text-sm text-slate-600">
            Readiness: {readiness.settled.length} of {FIELDS.length} fields settled
          </p>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-xs leading-relaxed">{markdownBrief}</pre>
        </section>
      )}

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

interface FindingRowProps {
  finding: Finding;
  active: boolean;
  refCb: (el: HTMLDivElement | null) => void;
  onClick: () => void;
}

function FindingRow({ finding, active, refCb, onClick }: FindingRowProps) {
  return (
    <div
      ref={refCb}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition sm:flex-row sm:items-start sm:gap-4 ${
        active
          ? 'border-[#115E49] bg-emerald-50/40 ring-2 ring-[#115E49]/15'
          : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60'
      }`}
    >
      <div className="shrink-0 pt-0.5 sm:w-28">
        <StatusBadge status={finding.status} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">“{finding.quote}”</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span>{finding.field ? `${FIELD_LABELS[finding.field]} · ` : ''}{finding.rule}</span>
          <span className="font-mono text-[10px] text-slate-400">[{finding.start}–{finding.end}]</span>
        </p>
      </div>
    </div>
  );
}
