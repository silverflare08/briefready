# BriefReady

Turn a messy client message into a brief you can trust: what was said, what is vague, and what is still undecided. Freelancers and small teams often receive project requests over chat or email that leave out key details, leading to guesswork and rework.
BriefReady keeps the original wording visible while separating Confirmed, Out of scope, Unclear, Needs review, and Missing details with exact quotes, a checklist, and ready-to-send client questions.

## Features

- **Exact quote verification (`verifySpan`)** — original text is never altered; every flagged phrase matches its exact source span.
- **Two-way highlighting & editing** — click a row to highlight its phrase, or click a highlight to relabel or remove it. Brief, Checklist, Email, and Markdown update immediately.
- **7-field Readiness Meter** — tracks `deliverable`, `pages`, `features`, `content`, `deadline`, `budget`, and `done` as a plain count (e.g. `3 of 7 details settled`), with open fields reading `To be confirmed`.
- **Prioritised client questions** — deduplicated High / Medium / Low list with checkboxes, custom questions, and one-click copy.
- **Saved requests history** — up to 50 requests auto-saved in `localStorage`; reopen, edit, or delete past requests anytime.
- **Export Pack** — client email draft, Markdown brief (copy & `.md` download), and print-friendly view.
- **English & common Hinglish rules** — handles bare budgets (`20k`), number-word and everyday deadlines (`in two weeks`, `tomorrow`, `end of week`, `15th August`, `kal`, `parso`, `aaj`, `10 din me`), plain `not` / Hinglish negation (`bina ... ke`, `nahi chahiye`), conflicting values, and non-request detection.
- **Private & local** — zero backend, no login, no external API calls, and no tracking.

## Tech stack

- **Frontend:** React 19, TypeScript, Vite 5, Tailwind CSS v4
- **Testing:** Vitest (34 automated tests)
- **Storage & export:** `localStorage`, Clipboard API, print CSS
- **Hosting:** Vercel

## Project structure

```text
briefready/
├── src/
│   ├── engine.ts
│   ├── samples.ts
│   ├── App.tsx
│   └── components/
│       └── tabs/
├── test/
│   └── engine.test.ts
├── index.html
├── package.json
└── vite.config.ts
```

## How it works

All analysis runs locally in the browser:

```text
Pasted text → Clause splitter → Rules, negation & uncovered text → verifySpan() & looksLikeRequest → Review, Brief, Checklist, Questions & Export
```

## Run locally

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

Live Demo: https://briefready-gamma-seven.vercel.app/

## Known limits

- The quote check guarantees the words exist in the message, not that every label is always right — every item remains editable.
- Budget ranges (e.g. `20k–30k`), named page lists (e.g. `Home, About, Contact`), and Hinglish outside the common phrase list (such as shorthand spellings like `jldi`) fall back to **Needs review**.

## Runtime & privacy

All analysis at runtime is 100% deterministic TypeScript executing locally in the browser with no external AI API calls.
