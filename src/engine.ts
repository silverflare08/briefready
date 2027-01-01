export type Status = 'confirmed' | 'excluded' | 'unclear' | 'review';
export type Field = 'deliverable' | 'pages' | 'features' | 'content' | 'deadline' | 'budget' | 'done';
export type Priority = 'high' | 'medium' | 'low';

export interface Finding {
  id: string;
  status: Status;
  field?: Field;
  quote: string;
  start: number;
  end: number;
  rule: string;
  reason: string;
}

export interface ClientQuestion {
  id: string;
  priority: Priority;
  category: Field | 'scope' | 'style' | 'review';
  question: string;
  reason: string;
  sourceQuote?: string;
}

export interface Result {
  findings: Finding[];
  settled: Field[];
  open: Field[];
  missing: Field[];
  unclearFields: Field[];
  questions: ClientQuestion[];
  looksLikeRequest: boolean;
}

export const MAX_INPUT_LENGTH = 20_000;

export const FIELDS: Field[] = ['deliverable', 'pages', 'features', 'content', 'deadline', 'budget', 'done'];

export const FIELD_LABELS: Record<Field, string> = {
  deliverable: 'Deliverable',
  pages: 'Pages or screens',
  features: 'Features',
  content: 'Content owner',
  deadline: 'Deadline',
  budget: 'Budget',
  done: 'Definition of done',
};

export const FIELD_HINTS: Record<Field, string> = {
  deliverable: 'What is being built (website, web app, mobile app, etc.)',
  pages: 'How many pages, views, or screens are included',
  features: 'Core interactions like menu, booking, payments, login',
  content: 'Who supplies final text, photos, logo, and copy',
  deadline: 'Specific launch date or delivery milestone',
  budget: 'Agreed price range or maximum spend',
  done: 'Concrete criteria for when the project is complete',
};

interface RuleDef {
  field?: Field;
  status: Status;
  rule: string;
  reason: string;
  re: RegExp;
}

const NUMBER_WORD = '(?:\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const MONTH_NAME = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const DAY_NAME = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|this week(?:end)?|this month|next week|next month|end of (?:the )?(?:day|week|month)|eod|eow|eom)';

const RULES: RuleDef[] = [
  {
    field: 'deliverable',
    status: 'confirmed',
    rule: 'deliverable word',
    reason: 'Names what should be built.',
    re: /\b(web ?site|landing page|web app|mobile app|e-?commerce (store|site)|online store|app|dashboard|portfolio|logo|site|brochure|redesign)\b/gi,
  },
  {
    field: 'pages',
    status: 'confirmed',
    rule: 'page count',
    reason: 'States how many pages or screens.',
    re: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)[- ]?(pages?|screens?)\b/gi,
  },
  {
    field: 'features',
    status: 'confirmed',
    rule: 'feature word',
    reason: 'Requested feature or function.',
    re: /\b((online )?menu|blog|log ?in|sign ?up|auth(?:entication)?|payments?|upi|stripe|razorpay|booking|reservations?|reserve|contact form|feedback form|gallery|search|cart|checkout|chat|whatsapp (?:button|integration)|admin panel|cms|notifications?|email alerts?|analytics|map)\b/gi,
  },
  {
    field: 'deadline',
    status: 'confirmed',
    rule: 'dated deadline',
    reason: 'Gives a clear deadline or timeframe.',
    re: new RegExp(
      `\\b(?:by|before|in|within|until|till|on) (?:${DAY_NAME}|${NUMBER_WORD} (?:days?|weeks?|months?|din|haft[ea]|mahin[ea])|\\d{1,2}(?:st|nd|rd|th)? ${MONTH_NAME}|${MONTH_NAME} \\d{1,2}(?:st|nd|rd|th)?)\\b` +
        `|\\b${NUMBER_WORD} (?:din|haft[ea]|mahin[ea])(?: me(?:in)?)?\\b` +
        `|\\b(?:kal|parso|aaj)(?: (?:tak|raat|sham|subah))?\\b` +
        `|\\b(?:agle|is) (?:haft[ea]|mahin[ea])\\b` +
        `|\\b(?:today|tonight|tomorrow|this week(?:end)?|this month|next week|next month|end of (?:the )?(?:day|week|month)|eod|eow|eom)\\b` +
        `|\\b(?:\\d{1,2}(?:st|nd|rd|th)? ${MONTH_NAME}|${MONTH_NAME} \\d{1,2}(?:st|nd|rd|th)?)\\b`,
      'gi',
    ),
  },
  {
    field: 'budget',
    status: 'confirmed',
    rule: 'money amount',
    reason: 'States a budget figure.',
    re: /(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp) ?)\d[\d,]*k?\b|\b\d[\d,]*k? (?:rupees|inr|usd|dollars|euros|pounds)\b|\b(?:budget|cost|price|quote)(?: is| around| of| max| up to| about|:)? \d[\d,]*k?\b|\b\d[\d,]*k? budget\b/gi,
  },
  {
    field: 'content',
    status: 'confirmed',
    rule: 'content owner',
    reason: 'Names who supplies text, photos, or copy.',
    re: /\b(i|we|the client|our team) (?:will|shall|can|'ll) (?:provide|send|share|supply|write|give) [^.,;!?]*?(?:content|text|photos|images|copy|assets|logo)(?:(?:,? (?:and|or|&))? (?:the )?(?:content|text|photos|images|copy|assets|logo))*\b|\b(?:we|i) already have (?:the )?(?:content|text|photos|images|copy|assets|logo)\b/gi,
  },
  {
    field: 'done',
    status: 'confirmed',
    rule: 'completion criteria',
    reason: 'States what counts as finished.',
    re: /\b(?:done|complete|finished|ready|launch ready) (?:when|if|once) [^.;!?]+/gi,
  },
  {
    field: 'deadline',
    status: 'unclear',
    rule: 'vague timing',
    reason: 'Mentions urgency without an exact date.',
    re: /\b(asap|quickly|soon|urgent(?:ly)?|no rush|fast|immediately|right away|jaldi(?: chahiye)?|jald se jald|fatafat|turant|abhi chahiye)\b/gi,
  },
  {
    field: 'budget',
    status: 'unclear',
    rule: 'vague cost',
    reason: 'Mentions cost without a clear range.',
    re: /\b(cheap|affordable|low[- ]budget|budget[- ]friendly|pocket[- ]friendly|reasonable(?: price| rate)?|sasta|kam budget|thoda sasta)\b/gi,
  },
  {
    status: 'unclear',
    rule: 'subjective style',
    reason: 'Style word that can mean different things.',
    re: /\b(modern|simple|clean|nice|cool|professional|premium|attractive|user[- ]friendly|sleek|minimal(?:ist)?|trendy|fresh|polished|badhiya|shaandar|sundar|achha|accha|easy[- ]to[- ]use)\b/gi,
  },
];

// "no rush", "no later than", "no more than", "not sure", and "not only" are not exclusions
const NEGATION =
  /\b(no(?! (?:rush|later|more)\b)|not(?! (?:sure|only)\b)|without|skip|exclude|don['’]?t (?:need|want)|do not (?:need|want)|bina)\b/i;

// Hinglish trailing negation: e.g. "blog nahi chahiye"
const TRAILING_NEGATION = /\b(nahi chahiye|nhi chahiye|nahi banana|mat banana|mat lagana|not required|not needed)\b/i;

const BREAK = /[.!?;,\n]+|\bbut\b|\band(?= (?:a|an|the|we|i)\b)/gi;

export function clauses(text: string) {
  const out: { start: number; end: number; text: string }[] = [];
  let from = 0;
  const push = (to: number) => {
    const raw = text.slice(from, to);
    const t = raw.trim();
    if (t) {
      const start = from + raw.indexOf(t);
      out.push({ start, end: start + t.length, text: t });
    }
  };
  // a dot or comma between digits (2.5, 20,000) or after "Rs" is not a break
  for (const m of text.matchAll(BREAK)) {
    const i = m.index!;
    if (
      /^[.,]$/.test(m[0]) &&
      ((/\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? '')) || /\brs$/i.test(text.slice(0, i)))
    ) {
      continue;
    }
    push(i);
    from = i + m[0].length;
  }
  push(text.length);
  return out;
}

export const verifySpan = (text: string, f: Pick<Finding, 'quote' | 'start' | 'end'>) =>
  f.quote.length > 0 && text.slice(f.start, f.end) === f.quote;

const GREETING_RE = /^(hi|hello|hey|namaste|dear|thanks|thank you|regards|cheers|best)\b.{0,22}$/i;

// Words that are structural filler — used only to decide whether an unmatched leftover phrase carries real meaning
const FILLER_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'with', 'for', 'of', 'to', 'in', 'on', 'at', 'by', 'from', 'as', 'is', 'are',
  'be', 'it', 'this', 'that', 'these', 'those', 'my', 'our', 'your', 'we', 'i', 'me', 'us', 'you', 'want', 'need',
  'needs', 'make', 'build', 'create', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could',
  'can', 'may', 'no', 'not', 'without', 'skip', 'dont', "don't", 'just', 'also', 'very', 'really', 'so', 'if', 'then',
  'launch', 'budget', 'deadline', 'pay', 'using', 'via', 'like', 'some', 'any', 'all', 'up', 'out', 'hai', 'ka', 'ki',
  'ke', 'ko', 'me', 'mein', 'bhi', 'chahiye', 'karna', 'banana', 'bhai', 'actually', 'or', 'maybe', 'probably',
]);

function countMeaningfulWords(segment: string): number {
  const words = segment.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return words.filter(w => w.length >= 3 && !FILLER_WORDS.has(w)).length;
}

function findUncoveredSegments(
  clauseText: string,
  clauseStart: number,
  clauseFindings: { start: number; end: number }[],
) {
  const spans = clauseFindings
    .map(f => ({ start: Math.max(0, f.start - clauseStart), end: Math.min(clauseText.length, f.end - clauseStart) }))
    .filter(s => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const gaps: { start: number; end: number; text: string }[] = [];
  let cursor = 0;

  const pushGap = (from: number, to: number) => {
    const raw = clauseText.slice(from, to);
    const trimmed = raw.replace(/^[\s,.;:!?&–—-]+|[\s,.;:!?&–—-]+$/g, '');
    if (!trimmed) return;
    // Also trim dangling connectors at edges ("and pay by" -> strip)
    const cleaned = trimmed.replace(/\s+(?:and|or|with|by|for|to|of|in|on|pay)$/i, '').replace(/^(?:and|or|with|by|for)\s+/i, '');
    if (cleaned.length < 10) return;
    if (countMeaningfulWords(cleaned) < 2) return;
    const rel = raw.indexOf(cleaned);
    if (rel === -1) return;
    const start = clauseStart + from + rel;
    gaps.push({ start, end: start + cleaned.length, text: cleaned });
  };

  for (const s of spans) {
    if (s.start > cursor) pushGap(cursor, s.start);
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < clauseText.length) pushGap(cursor, clauseText.length);

  return gaps;
}

export function generateQuestions(findings: Finding[], missing: Field[]): ClientQuestion[] {
  const questions: ClientQuestion[] = [];
  const seenKeys = new Set<string>();

  const add = (q: Omit<ClientQuestion, 'id'>) => {
    const key = `${q.category}:${q.question.toLowerCase().trim()}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    questions.push({ ...q, id: `q-${questions.length + 1}` });
  };

  // 1. High-priority conflicts (deadline or budget)
  for (const field of ['deadline', 'budget'] as Field[]) {
    const conflicts = findings.filter(f => f.field === field && f.rule === 'conflicting values');
    if (conflicts.length > 1) {
      const quotes = Array.from(new Set(conflicts.map(c => `"${c.quote}"`))).join(' and ');
      add({
        priority: 'high',
        category: field,
        question: `You mentioned two different ${FIELD_LABELS[field].toLowerCase()}s (${quotes}). Which one should we plan around?`,
        reason: `Conflicting ${field} values detected`,
        sourceQuote: conflicts[0].quote,
      });
    }
  }

  // 2. High-priority ambiguous negation scope
  for (const f of findings.filter(x => x.rule === 'negation may not apply')) {
    add({
      priority: 'high',
      category: 'scope',
      question: `Should "${f.quote}" be included or excluded from the scope?`,
      reason: 'Negation earlier in the sentence may apply to this item',
      sourceQuote: f.quote,
    });
  }

  // 3. Vague timing / deadline
  const vagueDeadline = findings.filter(f => f.field === 'deadline' && f.rule === 'vague timing');
  if (vagueDeadline.length > 0 && !findings.some(f => f.field === 'deadline' && f.rule === 'conflicting values')) {
    const quotes = Array.from(new Set(vagueDeadline.map(v => `"${v.quote}"`))).join(', ');
    add({
      priority: 'high',
      category: 'deadline',
      question: 'What exact date do you need this live or ready for launch?',
      reason: `Timing is vague (${quotes})`,
      sourceQuote: vagueDeadline[0].quote,
    });
  }

  // 4. Vague budget
  const vagueBudget = findings.filter(f => f.field === 'budget' && f.rule === 'vague cost');
  if (vagueBudget.length > 0 && !findings.some(f => f.field === 'budget' && f.rule === 'conflicting values')) {
    const quotes = Array.from(new Set(vagueBudget.map(v => `"${v.quote}"`))).join(', ');
    add({
      priority: 'high',
      category: 'budget',
      question: 'What budget range do you have in mind for this project?',
      reason: `Cost expectation is vague (${quotes})`,
      sourceQuote: vagueBudget[0].quote,
    });
  }

  // 5. Missing fields
  const missingTemplates: Record<Field, { priority: Priority; question: string }> = {
    deliverable: {
      priority: 'high',
      question: 'What exact deliverable do you need built (website, web app, mobile app, redesign, etc.)?',
    },
    pages: {
      priority: 'medium',
      question: 'Roughly how many pages or screens should be included?',
    },
    features: {
      priority: 'high',
      question: 'Which must-have features are needed for the first version?',
    },
    content: {
      priority: 'high',
      question: 'Who will provide the final text, photos, logo, and other content?',
    },
    deadline: {
      priority: 'high',
      question: 'What is your target launch or delivery date?',
    },
    budget: {
      priority: 'high',
      question: 'What is your approximate budget range for this work?',
    },
    done: {
      priority: 'medium',
      question: 'What counts as finished and ready for sign-off?',
    },
  };

  for (const field of missing) {
    const tpl = missingTemplates[field];
    add({
      priority: tpl.priority,
      category: field,
      question: tpl.question,
      reason: `${FIELD_LABELS[field]} was not mentioned in the message`,
    });
  }

  // 6. Clarify confirmed page count (e.g., "5-page" -> "Which 5 pages do you need?")
  const pageFinding = findings.find(f => f.field === 'pages' && f.status === 'confirmed');
  if (pageFinding) {
    const count = pageFinding.quote.replace(/[- ]?(pages?|screens?)/i, '').trim();
    const unit = /screen/i.test(pageFinding.quote) ? 'screens' : 'pages';
    add({
      priority: 'medium',
      category: 'pages',
      question: `Which ${count} ${unit} do you need included?`,
      reason: `You confirmed "${pageFinding.quote}", but not which ones`,
      sourceQuote: pageFinding.quote,
    });
  }

  // 7. Subjective style words grouped into ONE deduplicated question
  const styleWords = Array.from(
    new Set(findings.filter(f => f.rule === 'subjective style').map(f => f.quote.toLowerCase())),
  );
  if (styleWords.length > 0) {
    const quoted = styleWords.map(w => `"${w}"`).join(', ');
    add({
      priority: 'low',
      category: 'style',
      question: 'Can you share 1 or 2 reference sites or apps with the look and feel you like?',
      reason: `Style words like ${quoted} are subjective`,
      sourceQuote: styleWords[0],
    });
  }

  // 8. Unmatched review clauses (cap at 3 so the list stays concise and actionable)
  const reviewItems = findings.filter(f => f.status === 'review').slice(0, 3);
  for (const item of reviewItems) {
    const shortQuote = item.quote.length > 65 ? `${item.quote.slice(0, 62)}...` : item.quote;
    add({
      priority: 'low',
      category: 'review',
      question: `Could you clarify what you expect for: "${shortQuote}"?`,
      reason: 'Unmatched note flagged for your review',
      sourceQuote: item.quote,
    });
  }

  const weight: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return questions.sort((a, b) => weight[a.priority] - weight[b.priority]);
}

export function analyze(text: string): Result {
  const rawFindings: Omit<Finding, 'id'>[] = [];
  if (!text.trim()) {
    return {
      findings: [],
      settled: [],
      open: [...FIELDS],
      missing: [...FIELDS],
      unclearFields: [],
      questions: [],
      looksLikeRequest: false,
    };
  }

  for (const c of clauses(text)) {
    const neg = NEGATION.exec(c.text);
    const trailNeg = TRAILING_NEGATION.exec(c.text);
    let hits = 0;

    for (const r of RULES) {
      for (const m of c.text.matchAll(r.re)) {
        const at = m.index!;
        let status = r.status;
        let rule = r.rule;
        let reason = r.reason;

        if (status === 'confirmed') {
          if (neg && at > neg.index) {
            // "no blog and online menu": we cannot tell how far "no" reaches
            const joined = /\b(and|with|or)\b/i.test(c.text.slice(neg.index, at));
            status = joined ? 'unclear' : 'excluded';
            rule = joined ? 'negation may not apply' : 'negation';
            reason = joined
              ? `Appears after "${neg[0]}" and a conjunction — unclear if it should be excluded.`
              : `Preceded by "${neg[0]}" within the same clause, so marked out of scope.`;
          } else if (trailNeg && at < trailNeg.index) {
            status = 'excluded';
            rule = 'negation';
            reason = `Followed by "${trailNeg[0]}" in the same clause, so marked out of scope.`;
          }
        }

        const start = c.start + at;
        rawFindings.push({
          status,
          field: r.field,
          rule,
          reason,
          quote: m[0],
          start,
          end: start + m[0].length,
        });
        hits++;
      }
    }

    if (!hits && !GREETING_RE.test(c.text)) {
      rawFindings.push({
        status: 'review',
        rule: 'no rule matched',
        reason: 'Needs a quick manual look so nothing is missed.',
        quote: c.text,
        start: c.start,
        end: c.end,
      });
    } else if (hits > 0) {
      const clauseFindings = rawFindings.filter(f => f.start >= c.start && f.end <= c.end);
      for (const gap of findUncoveredSegments(c.text, c.start, clauseFindings)) {
        rawFindings.push({
          status: 'review',
          rule: 'extra nuance in clause',
          reason: 'Part of this sentence was not covered by a rule — check if it needs a note.',
          quote: gap.text,
          start: gap.start,
          end: gap.end,
        });
      }
    }
  }

  // Two different deadlines or budgets are a conflict -> both marked unclear
  for (const field of ['deadline', 'budget'] as Field[]) {
    const stated = rawFindings.filter(f => f.field === field && f.status === 'confirmed');
    if (new Set(stated.map(f => f.quote.toLowerCase())).size > 1) {
      stated.forEach(f => {
        f.status = 'unclear';
        f.rule = 'conflicting values';
        f.reason = `Two different ${field} values appear in the message — confirm which one applies.`;
      });
    }
  }

  // Deduplicate exact identical spans (e.g. "mobile app" vs "app" inside it)
  const deduped = rawFindings
    .filter(f => verifySpan(text, f))
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
    .filter((f, idx, arr) => {
      if (idx === 0) return true;
      // Drop shorter overlapping finding of the exact same field
      return !arr.slice(0, idx).some(prev => {
        const overlaps = f.start >= prev.start && f.end <= prev.end;
        if (!overlaps) return false;
        return f.field === prev.field && f.status === prev.status;
      });
    });

  const safe: Finding[] = deduped.map((f, i) => ({ ...f, id: `f-${i}` }));

  const settled = FIELDS.filter(field => {
    const own = safe.filter(f => f.field === field);
    return own.some(f => f.status === 'confirmed' || f.status === 'excluded') && !own.some(f => f.status === 'unclear');
  });

  const unclearFields = FIELDS.filter(field => {
    const own = safe.filter(f => f.field === field);
    return own.some(f => f.status === 'unclear');
  });

  const missing = FIELDS.filter(field => {
    const own = safe.filter(f => f.field === field);
    return own.length === 0;
  });

  const open = FIELDS.filter(f => !settled.includes(f));
  const looksLikeRequest = safe.some(f => f.status === 'confirmed' || f.status === 'excluded' || f.status === 'unclear');
  const questions = looksLikeRequest ? generateQuestions(safe, missing) : [];

  return { findings: safe, settled, open, missing, unclearFields, questions, looksLikeRequest };
}

export interface BriefDraft {
  fields: Record<Field, string>;
  exclusions: string[];
  manualNotes: string[];
}

export function buildBriefFromFindings(findings: Finding[], manualNotes: string[] = []): BriefDraft {
  const fields = {} as Record<Field, string>;
  for (const field of FIELDS) {
    const confirmed = findings.filter(f => f.field === field && f.status === 'confirmed');
    const unclear = findings.filter(f => f.field === field && f.status === 'unclear');
    if (confirmed.length > 0 && unclear.length === 0) {
      fields[field] = Array.from(new Set(confirmed.map(f => f.quote))).join(', ');
    } else if (unclear.length > 0) {
      fields[field] = `To be confirmed (mentioned: ${Array.from(new Set(unclear.map(f => `"${f.quote}"`))).join(', ')})`;
    } else {
      fields[field] = 'To be confirmed';
    }
  }
  const exclusions = Array.from(
    new Set(findings.filter(f => f.status === 'excluded').map(f => f.quote)),
  );
  return { fields, exclusions, manualNotes };
}

export function buildInitialBrief(result: Result): BriefDraft {
  return buildBriefFromFindings(result.findings, []);
}

export function buildQuestionsText(questions: ClientQuestion[]): string {
  if (questions.length === 0) return 'No open questions — every field looks settled!';
  return questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n');
}

export function buildClientEmail(brief: BriefDraft, questions: ClientQuestion[]): string {
  const lines: string[] = [
    'Subject: Quick questions before I confirm your project brief',
    '',
    'Hi there,',
    '',
    'Thanks for sending over your request! I reviewed it and put together what I understood so far:',
  ];

  const settledEntries = FIELDS.filter(
    f => brief.fields[f] && !brief.fields[f].toLowerCase().startsWith('to be confirmed'),
  );
  if (settledEntries.length > 0) {
    lines.push('');
    for (const f of settledEntries) {
      lines.push(`- ${FIELD_LABELS[f]}: ${brief.fields[f]}`);
    }
  }

  if (brief.exclusions.length > 0) {
    lines.push(`- Out of scope: ${brief.exclusions.join(', ')}`);
  }

  if (questions.length > 0) {
    lines.push('');
    lines.push('Before I share a final quote and timeline, could you clarify a few quick points?');
    lines.push('');
    questions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question}`);
    });
  }

  lines.push('');
  lines.push('Once you reply, I will lock in the brief and send the next steps.');
  lines.push('');
  lines.push('Best regards,');
  lines.push('[Your name]');

  return lines.join('\n');
}

export function buildMarkdownBrief(
  sourceText: string,
  brief: BriefDraft,
  settledCount: number,
  questions: ClientQuestion[],
): string {
  const lines: string[] = [
    '# Project Brief Draft',
    '',
    `> Readiness: **${settledCount} of ${FIELDS.length} fields settled**`,
    '',
    '## Summary Fields',
    '',
    '| Field | Status | Details |',
    '| --- | --- | --- |',
  ];

  for (const field of FIELDS) {
    const val = brief.fields[field] || 'To be confirmed';
    const isOpen = val.toLowerCase().startsWith('to be confirmed');
    lines.push(`| ${FIELD_LABELS[field]} | ${isOpen ? 'Open' : 'Settled'} | ${val} |`);
  }

  if (brief.exclusions.length > 0) {
    lines.push('');
    lines.push('## Out of Scope (Excluded)');
    brief.exclusions.forEach(item => lines.push(`- ${item}`));
  }

  if (brief.manualNotes.length > 0) {
    lines.push('');
    lines.push('## Additional Notes (Added by you)');
    brief.manualNotes.forEach(note => lines.push(`- ${note}`));
  }

  if (questions.length > 0) {
    lines.push('');
    lines.push('## Client Questions');
    questions.forEach((q, i) => lines.push(`${i + 1}. [${q.priority.toUpperCase()}] ${q.question}`));
  }

  lines.push('');
  lines.push('## Original Request');
  lines.push('');
  lines.push('```text');
  lines.push(sourceText.trim());
  lines.push('```');

  return lines.join('\n');
}
