import { describe, it, expect } from 'vitest';
import {
  analyze,
  buildBriefFromFindings,
  buildClientEmail,
  buildInitialBrief,
  buildMarkdownBrief,
  buildQuestionsText,
  FIELDS,
  verifySpan,
} from '../src/engine';
import { SAMPLE_REQUESTS } from '../src/samples';

const has = (text: string, quote: string, status: string) =>
  expect(analyze(text).findings).toContainEqual(expect.objectContaining({ quote, status }));

describe('BriefReady engine — core extraction', () => {
  const bakery = "Need a simple 5-page bakery site with an online menu, no blog, launch ASAP. Grandma's recipes should feel special.";

  it('extracts bakery example accurately', () => {
    has(bakery, '5-page', 'confirmed');
    has(bakery, 'site', 'confirmed');
    has(bakery, 'online menu', 'confirmed');
    has(bakery, 'blog', 'excluded');
    has(bakery, 'ASAP', 'unclear');
    has(bakery, 'simple', 'unclear');
    expect(analyze(bakery).settled).toEqual(['deliverable', 'pages', 'features']);
    expect(analyze(bakery).missing).toEqual(['content', 'budget', 'done']);
  });

  it('handles exclusion followed by a separate positive clause', () => {
    const t = "We don't need a login, but want a gallery";
    has(t, 'login', 'excluded');
    has(t, 'gallery', 'confirmed');
  });

  it('marks ambiguous negation scope as unclear', () => {
    has('no blog and online menu', 'online menu', 'unclear');
    has('no blog and online menu', 'blog', 'excluded');
  });

  it('handles "without" and "skip" negations', () => {
    has('build a site without chat', 'chat', 'excluded');
    has('portfolio site, skip contact form', 'contact form', 'excluded');
  });

  it('handles money formats without splitting commas or Rs.', () => {
    has('Budget is Rs. 20,000', 'Rs. 20,000', 'confirmed');
    has('Budget ₹15,000 for landing page', '₹15,000', 'confirmed');
    has('Around $1,200 total', '$1,200', 'confirmed');
    has('Max 30k rupees', '30k rupees', 'confirmed');
  });

  it('does not treat "no later than" as an exclusion', () => {
    has('no later than... by Friday', 'by Friday', 'confirmed');
  });

  it('does not treat "no rush" as an exclusion', () => {
    has('Need a logo, no rush', 'no rush', 'unclear');
  });

  it('flags conflicting deadlines as unclear', () => {
    const res = analyze('Launch by Friday. Or in 2 weeks.');
    expect(res.findings).toContainEqual(expect.objectContaining({ quote: 'by Friday', status: 'unclear', rule: 'conflicting values' }));
    expect(res.findings).toContainEqual(expect.objectContaining({ quote: 'in 2 weeks', status: 'unclear', rule: 'conflicting values' }));
    expect(res.settled).not.toContain('deadline');
  });

  it('flags conflicting budgets as unclear', () => {
    const res = analyze('Budget is $500. Actually $1,200 is fine.');
    expect(res.findings).toContainEqual(expect.objectContaining({ quote: '$500', status: 'unclear', rule: 'conflicting values' }));
    expect(res.findings).toContainEqual(expect.objectContaining({ quote: '$1,200', status: 'unclear', rule: 'conflicting values' }));
  });

  it('flags unmatched sentences for human review', () => {
    has('Grandma’s recipes should feel special.', 'Grandma’s recipes should feel special', 'review');
  });

  it('ignores pure greetings', () => {
    expect(analyze('Hi! Thanks!').findings).toEqual([]);
    expect(analyze('Namaste!').findings).toEqual([]);
  });

  it('extracts content owner and definition of done', () => {
    const t = 'I will provide the text and photos. Done when all pages work on mobile.';
    has(t, 'I will provide the text and photos', 'confirmed');
    has(t, 'Done when all pages work on mobile', 'confirmed');
    expect(analyze(t).settled).toEqual(['content', 'done']);
  });

  it('extracts budget without currency symbol and deadline with number words', () => {
    const t = 'Budget is 20k. Need it in two weeks.';
    const res = analyze(t);
    expect(res.findings).toContainEqual(expect.objectContaining({ field: 'budget', status: 'confirmed' }));
    expect(res.findings).toContainEqual(expect.objectContaining({ field: 'deadline', status: 'confirmed' }));
    expect(res.settled).toContain('budget');
    expect(res.settled).toContain('deadline');
    res.findings.forEach(f => expect(verifySpan(t, f)).toBe(true));
  });

  it('extracts bare dates and Hinglish durations as confirmed deadlines', () => {
    const bareDate = 'Deadline is 15th August';
    expect(analyze(bareDate).findings).toContainEqual(expect.objectContaining({ field: 'deadline', status: 'confirmed' }));
    expect(analyze(bareDate).settled).toContain('deadline');

    const hinglish = 'Website 10 din me launch karna hai';
    expect(analyze(hinglish).findings).toContainEqual(expect.objectContaining({ field: 'deadline', status: 'confirmed' }));
    expect(analyze(hinglish).settled).toContain('deadline');
  });

  it('handles plain "not" negation for deliverables', () => {
    const t = 'Make an app for my gym, not a website';
    has(t, 'app', 'confirmed');
    has(t, 'website', 'excluded');
  });

  it('does not silently drop meaningful unmatched text in a clause', () => {
    const t = 'I want people to order cakes online and pay by UPI';
    const res = analyze(t);
    const coversOrder = res.findings.some(f => f.quote.toLowerCase().includes('order cakes'));
    expect(coversOrder).toBe(true);
    res.findings.forEach(f => expect(verifySpan(t, f)).toBe(true));
  });
});

describe('BriefReady engine — Hinglish & multi-meaning clauses', () => {
  it('detects Hinglish urgency phrases', () => {
    has('Bhai website jaldi chahiye', 'jaldi chahiye', 'unclear');
    has('Logo fatafat banado', 'fatafat', 'unclear');
    has('Landing page turant chahiye', 'turant', 'unclear');
  });

  it('detects everyday English and Hinglish relative deadline words', () => {
    const res1 = analyze('Need website kal tak');
    expect(res1.findings).toContainEqual(expect.objectContaining({ field: 'deadline', status: 'confirmed' }));
    expect(res1.settled).toContain('deadline');

    for (const msg of ['Launch parso', 'Send aaj raat', 'Need it tomorrow', 'Finish by end of week', 'Deliver next week']) {
      expect(analyze(msg).settled).toContain('deadline');
    }
  });

  it('detects Hinglish vague budget words', () => {
    has('sasta website chahiye', 'sasta', 'unclear');
    has('kam budget hai abhi', 'kam budget', 'unclear');
  });

  it('detects Hinglish subjective style words', () => {
    has('Make a badhiya portfolio', 'badhiya', 'unclear');
    has('sundar design banana', 'sundar', 'unclear');
  });

  it('detects Hinglish leading negation (bina ... ke)', () => {
    has('website bina blog ke', 'blog', 'excluded');
  });

  it('detects Hinglish trailing negation (nahi chahiye)', () => {
    has('login nahi chahiye', 'login', 'excluded');
  });

  it('flags extra nuance inside a clause that already matched another rule', () => {
    const res = analyze('Build a modern website where customers should feel welcome and happy');
    expect(res.findings.some(f => f.status === 'confirmed' && f.field === 'deliverable')).toBe(true);
    expect(res.findings.some(f => f.status === 'review' && f.rule === 'extra nuance in clause')).toBe(true);
  });
});

describe('BriefReady engine — edge cases & quote integrity', () => {
  it('handles empty and whitespace-only input', () => {
    expect(analyze('').findings).toEqual([]);
    expect(analyze('   \n\t  ').findings).toEqual([]);
    expect(analyze('   ').open).toEqual(FIELDS);
  });

  it('verifies every quote matches the exact source span with emojis & unicode', () => {
    const t = 'Hi! 🚀\n  Make a modern app 🎨, cheap & fast; bhai jaldi chahiye — ₹20,000!';
    const res = analyze(t);
    expect(res.findings.length).toBeGreaterThan(0);
    res.findings.forEach(f => expect(verifySpan(t, f)).toBe(true));
  });

  it('verifies quote integrity for all built-in sample requests', () => {
    for (const sample of SAMPLE_REQUESTS) {
      const res = analyze(sample.text);
      res.findings.forEach(f => expect(verifySpan(sample.text, f)).toBe(true));
    }
  });

  it('handles long multi-paragraph input reliably', () => {
    const long = Array(20).fill('We need a 3-page landing page with contact form.').join('\n') + '\nBudget is $900.';
    const res = analyze(long);
    expect(res.findings.length).toBeGreaterThan(20);
    res.findings.forEach(f => expect(verifySpan(long, f)).toBe(true));
  });
});

describe('BriefReady engine — questions & exports', () => {
  it('generates prioritised, deduplicated client questions', () => {
    const res = analyze('Build a modern, simple, clean 5-page website ASAP');
    const styleQuestions = res.questions.filter(q => q.category === 'style');
    expect(styleQuestions).toHaveLength(1); // deduplicated into one style question
    expect(res.questions.some(q => q.question.includes('Which 5 pages'))).toBe(true);
    expect(res.questions[0].priority).toBe('high');
  });

  it('generates conflict question when deadlines conflict', () => {
    const res = analyze('Website launch by Friday. Actually within 3 weeks.');
    expect(res.questions.some(q => q.question.includes('two different deadlines'))).toBe(true);
  });

  it('generates disambiguation question for ambiguous negation', () => {
    const res = analyze('no blog and online menu');
    expect(res.questions.some(q => q.question.includes('"online menu"'))).toBe(true);
  });

  it('sets unresolved fields to "To be confirmed" with no silent defaults', () => {
    const res = analyze('Need a website');
    const brief = buildInitialBrief(res);
    expect(brief.fields.deliverable).toBe('website');
    expect(brief.fields.pages).toBe('To be confirmed');
    expect(brief.fields.budget).toBe('To be confirmed');
    expect(brief.fields.deadline).toBe('To be confirmed');
    expect(brief.fields.content).toBe('To be confirmed');
    expect(brief.fields.done).toBe('To be confirmed');
  });

  it('formats questions text, client email draft, and markdown brief cleanly', () => {
    const text = 'Need a simple 5-page bakery site with online menu, no blog, launch ASAP.';
    const res = analyze(text);
    const brief = buildInitialBrief(res);
    const qText = buildQuestionsText(res.questions);
    const email = buildClientEmail(brief, res.questions);
    const md = buildMarkdownBrief(text, brief, res.settled.length, res.questions);

    expect(qText).toContain('1. ');
    expect(email).toContain('Subject:');
    expect(email).toContain('Out of scope: blog');
    expect(md).toContain('# Project Brief Draft');
    expect(md).toContain('3 of 7 fields settled');
  });

  it('flags random or empty text as not looking like a project request', () => {
    const random = analyze('asdf qwer 12345');
    expect(random.looksLikeRequest).toBe(false);
    expect(random.questions).toEqual([]);

    const empty = analyze('   ');
    expect(empty.looksLikeRequest).toBe(false);
    expect(empty.questions).toEqual([]);

    const greeting = analyze('Hi there!');
    expect(greeting.looksLikeRequest).toBe(false);
    expect(greeting.questions).toEqual([]);

    const real = analyze('Need a website');
    expect(real.looksLikeRequest).toBe(true);
    expect(real.questions.length).toBeGreaterThan(0);
  });

  it('recomputes brief and email when a finding is relabelled', () => {
    const res = analyze('Need a 5-page site, no blog');
    const relabelled = res.findings.map(f =>
      f.quote === 'blog' ? { ...f, status: 'confirmed' as const } : f,
    );
    const updatedBrief = buildBriefFromFindings(relabelled, ['Existing note']);
    expect(updatedBrief.exclusions).not.toContain('blog');
    expect(updatedBrief.fields.features).toContain('blog');
    expect(updatedBrief.manualNotes).toEqual(['Existing note']);

    const email = buildClientEmail(updatedBrief, res.questions);
    expect(email).toContain('Features: blog');
    expect(email).not.toContain('Out of scope: blog');
  });
});
