import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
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
import { HeroPreview } from './components/HeroPreview';

const STORAGE_KEY = 'briefready_workspace_v2';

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
  high: 'bg-[#FDE8E8] text-[#9B2020] border-[#F4C2C2]',
  medium: 'bg-[#FEF3D8] text-[#854D0E] border-[#F6D38A]',
  low: 'bg-[#ECEEF0] text-[#4E5964] border-[#D5DBE1]',
};

export default function App() {
  const saved = useMemo(() => loadState(), []);

  const [sourceText, setSourceText] = useState(saved?.sourceText ?? '');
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
          reason: `Manually relabelled from ${STATUS_META[f.status].label} to ${STATUS_META[override].label}.`,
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

  const selectedQuestions = useMemo(
    () => allQuestions.filter(q => !deselectedQuestions.includes(q.id)),
    [allQuestions, deselectedQuestions],
  );

  const filteredQuestions = useMemo(
    () => (priorityFilter === 'all' ? allQuestions : allQuestions.filter(q => q.priority === priorityFilter)),
    [allQuestions, priorityFilter],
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
      // Ignore quota errors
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

  // Keyboard navigation: Escape closes inspector; J/K or Up/Down steps through findings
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
        const next = visibleFindings[(idx + 1) % visibleFindings.length];
        handleSelectFinding(next.id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const idx = visibleFindings.findIndex(f => f.id === activeFindingId);
        const prev = visibleFindings[(idx - 1 + visibleFindings.length) % visibleFindings.length];
        handleSelectFinding(prev.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasAnalyzed, activeTab, visibleFindings, activeFindingId]);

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
  };

  const handleSelectFinding = (id: string, switchTab = false) => {
    setActiveFindingId(id);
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
    }, 70);
  };

  const handleStepFinding = (dir: -1 | 1) => {
    if (visibleFindings.length === 0) return;
    const idx = visibleFindings.findIndex(f => f.id === activeFindingId);
    const nextIdx = idx === -1 ? 0 : (idx + dir + visibleFindings.length) % visibleFindings.length;
    handleSelectFinding(visibleFindings[nextIdx].id);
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
      showToast(`${label} copied`);
    } catch {
      showToast('Copy failed — select text manually');
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdownBrief(sourceText, effectiveBrief, readiness.settled.length, selectedQuestions);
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

  return (
    <div className={`min-h-screen text-[#151B18] ${hasAnalyzed ? 'bg-[#F6F4EE]' : 'bg-desk-grid'}`}>
      {/* Top Navigation */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E3DDD0]/90 bg-[#F6F4EE]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => (hasAnalyzed ? handleReset() : window.scrollTo({ top: 0, behavior: 'smooth' }))}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F4C3A] text-[#FFFDF9] shadow-sm">
              <ClipboardCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-[17px] font-extrabold leading-none tracking-tight text-[#151B18]">
                BriefReady
              </span>
              <span className="mt-0.5 block text-[11px] font-medium text-[#526058]">
                Scope clarity before you quote
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#C9E2D4] bg-[#EDF7F1] px-2.5 py-1 text-[11px] font-semibold text-[#0F4C3A] sm:inline-flex">
              <Lock className="h-3 w-3" aria-hidden="true" />
              100% in-browser · Private
            </span>
            {hasAnalyzed ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8D0C0] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#151B18] shadow-xs transition hover:border-[#0F4C3A]/40 hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                New request
              </button>
            ) : (
              <button
                type="button"
                onClick={() => composerRef.current?.focus()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F4C3A] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0A372A]"
              >
                Start analysing
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
        {!hasAnalyzed ? (
          /* ===================== EDITORIAL LANDING + COMPOSER ===================== */
          <div className="space-y-10 pb-8">
            {/* Split Hero */}
            <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
              <div className="animate-enter lg:col-span-6">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D7CFBE] bg-[#FFFDF9] px-3 py-1 text-[11.5px] font-semibold text-[#0F4C3A] shadow-xs">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Quote or it is not a fact
                </div>

                <h1 className="mt-5 font-serif text-5xl leading-[1.06] tracking-[-0.02em] text-[#141C18] sm:text-6xl">
                  Turn messy client messages into a brief you can <em className="italic text-[#0F4C3A]">trust.</em>
                </h1>

                <p className="mt-4 max-w-lg text-[15.5px] leading-relaxed text-[#4E5C54]">
                  Paste a request from WhatsApp, email, or chat. BriefReady keeps the original text visible, verifies
                  every quote to its exact character span, flags vague terms and exclusions, and builds questions to
                  send before you quote.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white shadow-[0_6px_18px_-6px_rgba(15,76,58,0.55)] transition hover:-translate-y-0.5 hover:bg-[#0A372A]"
                  >
                    Paste a message
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAnalyze(SAMPLE_REQUESTS[0].text)}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#D5CCBA] bg-[#FFFDF9] px-4 py-3 text-sm font-bold text-[#151B18] transition hover:border-[#0F4C3A]/50 hover:bg-white"
                  >
                    Try bakery sample
                  </button>
                </div>

                {/* Crisp 3-step micro-flow */}
                <div className="mt-8 grid max-w-lg grid-cols-3 gap-3 border-t border-[#E3DDD0] pt-5 text-xs">
                  <div>
                    <span className="font-mono text-[10px] font-semibold text-[#0F4C3A]">01</span>
                    <p className="mt-0.5 font-bold text-[#151B18]">Paste request</p>
                    <p className="mt-0.5 text-[11px] text-[#5D6B63]">English or Hinglish</p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] font-semibold text-[#0F4C3A]">02</span>
                    <p className="mt-0.5 font-bold text-[#151B18]">Verify quotes</p>
                    <p className="mt-0.5 text-[11px] text-[#5D6B63]">Two-way highlighting</p>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] font-semibold text-[#0F4C3A]">03</span>
                    <p className="mt-0.5 font-bold text-[#151B18]">Copy questions</p>
                    <p className="mt-0.5 text-[11px] text-[#5D6B63]">Email, Markdown, Print</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <HeroPreview onTrySample={() => handleAnalyze(SAMPLE_REQUESTS[0].text)} />
              </div>
            </div>

            {/* Interactive Composer Card */}
            <section className="animate-enter-delay-2 mx-auto max-w-4xl rounded-3xl border border-[#DDD5C5] bg-[#FFFDF9] p-5 shadow-[0_12px_36px_-22px_rgba(15,44,34,0.2)] sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label htmlFor="client-request-input" className="text-base font-bold text-[#151B18]">
                    Your client message
                  </label>
                  <p className="text-xs text-[#5A6760]">Runs locally with deterministic rules — nothing leaves your device.</p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                    sourceText.length > MAX_INPUT_LENGTH
                      ? 'border-[#F4C2C2] bg-[#FDE8E8] font-semibold text-[#9B2020]'
                      : 'border-[#E6E0D4] bg-[#F8F6F1] text-[#526058]'
                  }`}
                >
                  {sourceText.length.toLocaleString()} / {MAX_INPUT_LENGTH.toLocaleString()}
                </span>
              </div>

              <textarea
                ref={composerRef}
                id="client-request-input"
                rows={5}
                value={sourceText}
                onChange={e => {
                  setSourceText(e.target.value);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={e => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAnalyze();
                }}
                placeholder="Paste a client request here — e.g. Need a simple 5-page bakery site with an online menu, no blog, launch ASAP..."
                className="mt-3 w-full resize-y rounded-2xl border border-[#DFD8C9] bg-[#FAF8F3] p-4 text-[15px] leading-relaxed text-[#151B18] placeholder:text-[#8E9691] focus:border-[#0F4C3A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
              />

              {inputError && (
                <div
                  role="alert"
                  className="mt-3 flex items-center gap-2 rounded-xl border border-[#F4C2C2] bg-[#FFF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#9B2020]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{inputError}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs text-[#647069]">
                  Shortcut:{' '}
                  <kbd className="rounded-md border border-[#DFD8C9] bg-[#F6F4EE] px-1.5 py-0.5 font-mono text-[10px]">
                    Ctrl
                  </kbd>{' '}
                  +{' '}
                  <kbd className="rounded-md border border-[#DFD8C9] bg-[#F6F4EE] px-1.5 py-0.5 font-mono text-[10px]">
                    Enter
                  </kbd>{' '}
                  to analyse immediately.
                </span>
                <button
                  type="button"
                  onClick={() => handleAnalyze()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#0A372A]"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Analyse request
                </button>
              </div>

              {/* Sample Chips */}
              <div className="mt-6 border-t border-[#EFEAE0] pt-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#647069]">Or load a sample request</p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {SAMPLE_REQUESTS.map(sample => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleAnalyze(sample.text)}
                      className="group flex flex-col justify-between rounded-2xl border border-[#E6E0D4] bg-[#FAF8F3] p-3.5 text-left transition hover:-translate-y-0.5 hover:border-[#0F4C3A]/50 hover:bg-white hover:shadow-sm"
                    >
                      <div>
                        <span className="inline-block rounded-full bg-[#ECE7DB] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#4E5C54]">
                          {sample.tag}
                        </span>
                        <h3 className="mt-2 text-sm font-bold text-[#151B18] group-hover:text-[#0F4C3A]">
                          {sample.label}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-[#5D6B63]">
                          {sample.description}
                        </p>
                      </div>
                      <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#0F4C3A] opacity-80 group-hover:opacity-100">
                        Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* ===================== TWO-PANE REVIEW WORKSPACE ===================== */
          <div className="animate-enter space-y-4">
            {/* Live Workspace Filter Strip */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3DDD0] bg-[#FFFDF9] px-3.5 py-2.5 shadow-[0_1px_2px_rgba(21,27,24,0.03)]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All findings', count: statusCounts.all },
                    { id: 'confirmed', label: 'Confirmed', count: statusCounts.confirmed },
                    { id: 'excluded', label: 'Excluded', count: statusCounts.excluded },
                    { id: 'unclear', label: 'Unclear', count: statusCounts.unclear },
                    { id: 'review', label: 'Your review', count: statusCounts.review },
                  ] as { id: Status | 'all'; label: string; count: number }[]
                ).map(pill => {
                  const active = statusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => {
                        setStatusFilter(pill.id);
                        setActiveTab('review');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#0F4C3A] text-white shadow-xs'
                          : 'bg-[#F3EFE6] text-[#4B5850] hover:bg-[#E7E1D4]'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active ? 'bg-white/20 text-white' : 'bg-white/80 text-[#3B4740]'
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="hidden items-center gap-1.5 text-[11px] font-medium text-[#647069] md:flex">
                <span>Step quotes:</span>
                <button
                  type="button"
                  onClick={() => handleStepFinding(-1)}
                  aria-label="Previous finding"
                  className="rounded-lg border border-[#E3DDD0] bg-[#FAF8F3] p-1 text-[#151B18] hover:bg-white"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepFinding(1)}
                  aria-label="Next finding"
                  className="rounded-lg border border-[#E3DDD0] bg-[#FAF8F3] p-1 text-[#151B18] hover:bg-white"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
              {/* LEFT PANE */}
              <div className="no-print space-y-4 lg:sticky lg:top-20 lg:col-span-5">
                {/* Original Request Card */}
                <section className="rounded-2xl border border-[#E3DDD0] bg-[#FFFDF9] p-5 shadow-[0_1px_2px_rgba(21,27,24,0.04)]">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#151B18]">Original request</h2>
                    <button
                      type="button"
                      onClick={() => setEditingSource(v => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E3DDD0] bg-[#FAF8F3] px-2.5 py-1 text-xs font-semibold text-[#4B5850] transition hover:bg-white hover:text-[#151B18]"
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
                        className="w-full resize-y rounded-xl border border-[#DDD5C5] bg-[#FAF8F3] p-3 text-sm leading-relaxed text-[#151B18] focus:border-[#0F4C3A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
                      />
                      <div className="mt-2.5 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleAnalyze(sourceText)}
                          className="rounded-lg bg-[#0F4C3A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0A372A]"
                        >
                          Re-analyse
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-[400px] overflow-y-auto pr-1">
                      <SourceViewer
                        text={sourceText}
                        findings={findings}
                        activeId={activeFindingId}
                        filterStatus={statusFilter}
                        onSelect={id => handleSelectFinding(id, true)}
                      />
                    </div>
                  )}

                  {!editingSource && (
                    <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-[#EFEAE0] pt-3 text-[11px] font-medium text-[#5A6760]">
                      {(['confirmed', 'excluded', 'unclear', 'review'] as Status[]).map(st => (
                        <span key={st} className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${STATUS_META[st].dotClass}`} aria-hidden="true" />
                          {STATUS_META[st].label}
                        </span>
                      ))}
                    </div>
                  )}
                </section>

                {/* Evidence Inspector with Mini Position Ruler */}
                {activeFinding && (
                  <section
                    aria-label="Evidence Inspector"
                    className="rounded-2xl border border-[#0F4C3A]/35 bg-[#FFFDF9] p-4 shadow-[0_8px_24px_-16px_rgba(15,76,58,0.35)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F4C3A]">
                          Evidence Inspector
                        </span>
                        <StatusBadge status={activeFinding.status} compact />
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveFindingId(null)}
                        aria-label="Close evidence inspector"
                        className="rounded-lg p-1 text-[#647069] hover:bg-[#F3EFE6] hover:text-[#151B18]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <p className="mt-2.5 rounded-xl border border-[#EFEAE0] bg-[#FAF8F3] px-3 py-2 text-sm font-semibold text-[#151B18]">
                      “{activeFinding.quote}”
                    </p>

                    {/* Mini source position ruler */}
                    {sourceText.length > 0 && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between font-mono text-[10px] text-[#647069]">
                          <span>Position in message</span>
                          <span className="font-semibold text-[#0F4C3A]">
                            verified [{activeFinding.start}–{activeFinding.end}]
                          </span>
                        </div>
                        <div className="relative mt-1 h-1.5 w-full rounded-full bg-[#ECE6D9]">
                          <div
                            className={`absolute top-0 h-full rounded-full ${STATUS_META[activeFinding.status].dotClass}`}
                            style={{
                              left: `${Math.min(100, (activeFinding.start / sourceText.length) * 100)}%`,
                              width: `${Math.max(4, ((activeFinding.end - activeFinding.start) / sourceText.length) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <dl className="mt-3 space-y-1 text-xs text-[#4B5850]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#6E7A73]">Rule matched</dt>
                        <dd className="font-bold text-[#151B18]">{activeFinding.rule}</dd>
                      </div>
                      {activeFinding.field && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#6E7A73]">Brief field</dt>
                          <dd className="font-bold text-[#151B18]">{FIELD_LABELS[activeFinding.field]}</dd>
                        </div>
                      )}
                      <p className="pt-1 leading-relaxed text-[#4B5850]">{activeFinding.reason}</p>
                    </dl>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#EFEAE0] pt-3">
                      <span className="mr-1 text-[11px] font-semibold text-[#6E7A73]">Relabel:</span>
                      {(['confirmed', 'excluded', 'unclear'] as Status[]).map(st => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleRelabel(activeFinding.id, st)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            activeFinding.status === st
                              ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                              : 'border-[#E3DDD0] bg-[#FAF8F3] text-[#4B5850] hover:bg-white'
                          }`}
                        >
                          {STATUS_META[st].label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleDismissFinding(activeFinding.id)}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#9B2020] hover:bg-[#FDE8E8]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Dismiss
                      </button>
                    </div>
                  </section>
                )}

                {/* Readiness Meter with SVG Ring */}
                <ReadinessMeter
                  settled={readiness.settled}
                  unclearFields={readiness.unclearFields}
                  missing={readiness.missing}
                  onSelectField={handleJumpToField}
                />
              </div>

              {/* RIGHT PANE */}
              <div className="print-container overflow-hidden rounded-2xl border border-[#E3DDD0] bg-[#FFFDF9] shadow-[0_1px_2px_rgba(21,27,24,0.04)] lg:col-span-7">
                {/* Tabs */}
                <nav
                  aria-label="Workspace views"
                  className="no-print flex overflow-x-auto border-b border-[#EFEAE0] bg-[#FAF8F3]/70 px-4 pt-2 sm:px-5"
                >
                  {(
                    [
                      { id: 'review', label: 'Review', count: visibleFindings.length },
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
                        className={`relative mr-5 flex shrink-0 items-center gap-1.5 border-b-2 pb-3 pt-2 text-sm font-bold transition ${
                          active
                            ? 'border-[#0F4C3A] text-[#0F4C3A]'
                            : 'border-transparent text-[#647069] hover:text-[#151B18]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.count !== undefined && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              active ? 'bg-[#E1F3EA] text-[#0F4C3A]' : 'bg-[#ECE6D9] text-[#4B5850]'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="p-4 sm:p-5">
                  {/* ---------- REVIEW TAB ---------- */}
                  {activeTab === 'review' && (
                    <div className="animate-enter space-y-3">
                      {visibleFindings.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[#DDD5C5] p-8 text-center text-sm text-[#5D6B63]">
                          No findings match this filter. Try switching back to <strong>All findings</strong>.
                        </div>
                      ) : (
                        visibleFindings.map(f => (
                          <FindingRow
                            key={f.id}
                            finding={f}
                            active={activeFindingId === f.id}
                            refCb={el => {
                              findingRefs.current[f.id] = el;
                            }}
                            onClick={() => handleSelectFinding(f.id)}
                          />
                        ))
                      )}

                      {statusFilter === 'all' && readiness.missing.length > 0 && (
                        <div className="flex flex-col gap-2 rounded-xl border border-[#F3CCCC] bg-[#FFF5F5] p-3.5 sm:flex-row sm:items-start sm:gap-4">
                          <div className="shrink-0 pt-0.5 sm:w-28">
                            <StatusBadge status="missing" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#151B18]">
                              {readiness.missing.map(f => FIELD_LABELS[f]).join(', ')}
                            </p>
                            <p className="mt-0.5 text-xs text-[#647069]">
                              Not mentioned in the request. Added to your client questions automatically.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ---------- BRIEF TAB ---------- */}
                  {activeTab === 'brief' && (
                    <div className="animate-enter space-y-4">
                      <p className="text-xs text-[#5D6B63]">
                        Open fields stay as <strong>“To be confirmed”</strong> until you edit them — zero silent defaults.
                      </p>

                      <div className="space-y-3">
                        {FIELDS.map(field => {
                          const value = effectiveBrief.fields[field] ?? 'To be confirmed';
                          const isOpen = value.toLowerCase().startsWith('to be confirmed');
                          return (
                            <div key={field} className="rounded-xl border border-[#E8E2D5] bg-[#FAF8F3] p-3.5">
                              <div className="flex items-center justify-between gap-2">
                                <label htmlFor={`brief-${field}`} className="text-xs font-bold text-[#151B18]">
                                  {FIELD_LABELS[field]}
                                </label>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isOpen ? 'bg-[#FEF3D8] text-[#854D0E]' : 'bg-[#E3F5EB] text-[#0D5434]'
                                  }`}
                                >
                                  {isOpen ? 'Open' : 'Settled'}
                                </span>
                              </div>
                              <input
                                ref={el => {
                                  fieldInputRefs.current[field] = el;
                                }}
                                id={`brief-${field}`}
                                type="text"
                                value={value}
                                onChange={e => handleUpdateField(field, e.target.value)}
                                className="mt-1.5 w-full rounded-lg border border-[#DDD5C5] bg-white px-3 py-2 text-sm text-[#151B18] focus:border-[#0F4C3A] focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
                              />
                              <p className="mt-1 text-[11px] text-[#6E7A73]">{FIELD_HINTS[field]}</p>
                            </div>
                          );
                        })}
                      </div>

                      {effectiveBrief.exclusions.length > 0 && (
                        <div className="rounded-xl border border-[#D5DBE1] bg-[#F6F7F8] p-3.5">
                          <h3 className="text-xs font-bold text-[#3B444E]">Out of scope (Excluded)</h3>
                          <ul className="mt-2 flex flex-wrap gap-1.5">
                            {effectiveBrief.exclusions.map(ex => (
                              <li
                                key={ex}
                                className="rounded-full border border-[#CBD2D9] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#3B444E]"
                              >
                                {ex}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="rounded-xl border border-[#E8E2D5] bg-white p-3.5">
                        <h3 className="text-xs font-bold text-[#151B18]">Additional notes</h3>
                        {effectiveBrief.manualNotes.length > 0 && (
                          <ul className="mt-2 space-y-1.5">
                            {effectiveBrief.manualNotes.map((note, idx) => (
                              <li
                                key={`${note}-${idx}`}
                                className="flex items-center justify-between gap-2 rounded-lg bg-[#FAF8F3] px-3 py-2 text-xs text-[#151B18]"
                              >
                                <span className="flex items-center gap-2">
                                  <span>{note}</span>
                                  <span className="rounded bg-[#E3F5EB] px-1.5 py-0.5 text-[10px] font-bold text-[#0D5434]">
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
                                  className="text-[#647069] hover:text-[#9B2020]"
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
                            className="flex-1 rounded-lg border border-[#DDD5C5] px-3 py-1.5 text-xs focus:border-[#0F4C3A] focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
                          />
                          <button
                            type="button"
                            onClick={handleAddNote}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DDD5C5] bg-[#FAF8F3] px-3 py-1.5 text-xs font-bold text-[#151B18] hover:bg-[#F1ECE0]"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ---------- CHECKLIST TAB ---------- */}
                  {activeTab === 'checklist' && (
                    <div className="animate-enter space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-[#5D6B63]">
                          Tick off agreed deliverables, exclusions, and open items before kickoff.
                        </p>
                        <span className="shrink-0 rounded-full bg-[#ECE6D9] px-2.5 py-0.5 text-xs font-bold text-[#151B18]">
                          {completedChecklistCount} of {checklist.length} done
                        </span>
                      </div>

                      <div className="space-y-2">
                        {checklist.map(item => (
                          <label
                            key={item.id}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                              item.checked
                                ? 'border-[#C5E5D3] bg-[#F2FBF6]'
                                : 'border-[#E8E2D5] bg-white hover:border-[#CBC2B0]'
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
                              className="h-4 w-4 rounded border-[#CBC2B0] accent-[#0F4C3A]"
                            />
                            <span
                              className={`flex-1 text-sm font-medium ${
                                item.checked ? 'text-[#6E7A73] line-through' : 'text-[#151B18]'
                              }`}
                            >
                              {item.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                item.source === 'manual'
                                  ? 'bg-[#E3F5EB] text-[#0D5434]'
                                  : item.kind === 'open'
                                    ? 'bg-[#FEF3D8] text-[#854D0E]'
                                    : 'bg-[#F1ECE0] text-[#4B5850]'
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

                      <div className="flex gap-2 border-t border-[#EFEAE0] pt-3">
                        <input
                          type="text"
                          value={newChecklistItem}
                          onChange={e => setNewChecklistItem(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleAddChecklist();
                          }}
                          placeholder="Add custom deliverable or task..."
                          className="flex-1 rounded-xl border border-[#DDD5C5] px-3 py-2 text-sm focus:border-[#0F4C3A] focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
                        />
                        <button
                          type="button"
                          onClick={handleAddChecklist}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#151B18] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F4C3A]"
                        >
                          <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          Add item
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ---------- QUESTIONS TAB ---------- */}
                  {activeTab === 'questions' && (
                    <div className="animate-enter space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(['all', 'high', 'medium', 'low'] as (Priority | 'all')[]).map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setPriorityFilter(p)}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold capitalize transition ${
                                priorityFilter === p
                                  ? 'bg-[#151B18] text-white'
                                  : 'bg-[#F1ECE0] text-[#4B5850] hover:bg-[#E5DEC9]'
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
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0A372A]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy {selectedQuestions.length} selected
                        </button>
                      </div>

                      {filteredQuestions.length === 0 ? (
                        <div className="rounded-xl border border-[#C5E5D3] bg-[#F2FBF6] p-6 text-center text-sm text-[#0D5434]">
                          No questions in this priority view.
                        </div>
                      ) : (
                        <ol className="space-y-2.5">
                          {filteredQuestions.map(q => {
                            const selected = !deselectedQuestions.includes(q.id);
                            return (
                              <li
                                key={q.id}
                                className={`flex items-start gap-3 rounded-xl border p-3.5 transition ${
                                  selected
                                    ? 'border-[#E3DDD0] bg-white'
                                    : 'border-dashed border-[#DFD8C9] bg-[#FAF8F3] opacity-60'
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
                                  className="mt-1 h-4 w-4 rounded border-[#CBC2B0] accent-[#0F4C3A]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${PRIORITY_STYLE[q.priority]}`}
                                    >
                                      {q.priority}
                                    </span>
                                    <span className="text-[11px] text-[#647069]">{q.reason}</span>
                                  </div>
                                  <p className="mt-1.5 text-sm font-semibold text-[#151B18]">{q.question}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDismissedQuestions(prev => [...prev, q.id])}
                                  title="Delete question"
                                  aria-label="Delete question"
                                  className="rounded-lg p-1 text-[#6E7A73] hover:bg-[#FDE8E8] hover:text-[#9B2020]"
                                >
                                  <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      )}

                      <div className="flex gap-2 border-t border-[#EFEAE0] pt-3">
                        <input
                          type="text"
                          value={newQuestion}
                          onChange={e => setNewQuestion(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleAddQuestion();
                          }}
                          placeholder="Add your own question for the client..."
                          className="flex-1 rounded-xl border border-[#DDD5C5] px-3 py-2 text-sm focus:border-[#0F4C3A] focus:outline-none focus:ring-2 focus:ring-[#0F4C3A]/15"
                        />
                        <button
                          type="button"
                          onClick={handleAddQuestion}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DDD5C5] bg-[#FAF8F3] px-4 py-2 text-xs font-bold text-[#151B18] hover:bg-[#F1ECE0]"
                        >
                          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ---------- EXPORT TAB ---------- */}
                  {activeTab === 'export' && (
                    <div className="animate-enter space-y-4">
                      <div className="no-print flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-xl border border-[#E3DDD0] bg-[#FAF8F3] p-1">
                          <button
                            type="button"
                            onClick={() => setExportMode('email')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                              exportMode === 'email'
                                ? 'bg-white text-[#151B18] shadow-xs'
                                : 'text-[#5D6B63] hover:text-[#151B18]'
                            }`}
                          >
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            Email draft
                          </button>
                          <button
                            type="button"
                            onClick={() => setExportMode('markdown')}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                              exportMode === 'markdown'
                                ? 'bg-white text-[#151B18] shadow-xs'
                                : 'text-[#5D6B63] hover:text-[#151B18]'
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
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C3A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0A372A]"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadMarkdown}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD5C5] bg-white px-3 py-1.5 text-xs font-bold text-[#151B18] hover:bg-[#FAF8F3]"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            .md
                          </button>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD5C5] bg-white px-3 py-1.5 text-xs font-bold text-[#151B18] hover:bg-[#FAF8F3]"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            Print
                          </button>
                        </div>
                      </div>

                      {exportMode === 'email' ? (
                        <div className="overflow-hidden rounded-2xl border border-[#E3DDD0] bg-white shadow-xs">
                          <div className="border-b border-[#EFEAE0] bg-[#FAF8F3] px-4 py-2.5 text-xs text-[#526058]">
                            <span className="font-bold text-[#151B18]">Subject:</span> Quick questions before I confirm
                            your project brief
                          </div>
                          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap p-4 font-sans text-[13.5px] leading-relaxed text-[#222B26]">
                            {clientEmail.replace(/^Subject:.*\n\n/, '')}
                          </pre>
                        </div>
                      ) : (
                        <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-2xl border border-[#E3DDD0] bg-[#FAF8F3] p-4 font-mono text-xs leading-relaxed text-[#1E2722]">
                          {markdownBrief}
                        </pre>
                      )}
                    </div>
                  )}
                </div>

                {/* Sticky Footer Bar */}
                <div className="no-print flex flex-wrap items-center gap-2.5 border-t border-[#EFEAE0] bg-[#FAF8F3] px-4 py-3.5 sm:px-5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(buildQuestionsText(selectedQuestions), `${selectedQuestions.length} questions`)
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0F4C3A] px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#0A372A]"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy client questions ({selectedQuestions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('brief')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0F4C3A]/30 bg-white px-4 py-2 text-sm font-bold text-[#0F4C3A] transition hover:bg-[#EDF7F1]"
                  >
                    <Edit3 className="h-4 w-4" aria-hidden="true" />
                    Edit brief
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('export')}
                    className="ml-auto hidden items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-[#4B5850] transition hover:bg-[#ECE6D9] sm:inline-flex"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export pack
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Print-only view */}
      {hasAnalyzed && (
        <section className="print-only hidden p-6">
          <h1 className="text-2xl font-bold">BriefReady — Project Brief</h1>
          <p className="mt-1 text-sm text-slate-600">
            Readiness: {readiness.settled.length} of {FIELDS.length} fields settled
          </p>
          <pre className="mt-4 whitespace-pre-wrap font-sans text-xs leading-relaxed">{markdownBrief}</pre>
        </section>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#151B18] px-4 py-2 text-xs font-bold text-white shadow-lg"
        >
          <Check className="h-3.5 w-3.5 text-[#5BD69B]" aria-hidden="true" />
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
      className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition duration-150 sm:flex-row sm:items-start sm:gap-4 ${
        active
          ? 'border-[#0F4C3A] bg-[#F2FBF6] shadow-xs ring-2 ring-[#0F4C3A]/15'
          : 'border-[#E8E2D5] bg-white hover:border-[#CFC7B5] hover:bg-[#FAF8F3]'
      }`}
    >
      <div className="shrink-0 pt-0.5 sm:w-28">
        <StatusBadge status={finding.status} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-[#151B18]">“{finding.quote}”</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#5D6B63]">
          <span>
            {finding.field ? `${FIELD_LABELS[finding.field]} · ` : ''}
            {finding.rule}
          </span>
          <span className="font-mono text-[10px] text-[#7D8882]">
            [{finding.start}–{finding.end}]
          </span>
        </p>
      </div>
    </div>
  );
}
