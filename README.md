# BriefReady

Turn a messy client message into a brief you can trust: what was said, what is vague, and what is still undecided. Freelancers and small teams often receive project requests over chat or email that skip pages, features, content ownership, deadlines, budget, or what counts as finished — leading to guesswork and rework. BriefReady sits between receiving a message and replying to it, keeping the original wording visible while separating Confirmed, Excluded, Unclear, and Missing details with exact source quotes, a checklist, and ready-to-send client questions.

## What it does

- **Source view with exact quotes (`verifySpan`)** — original text is never altered. Every Confirmed, Excluded, or Unclear finding points to an exact character span in the request.
- **Evidence Inspector (two-way highlighting)** — click any finding to highlight its source phrase; click any highlight in the source to open its rule, character offset, and relabelling controls.
- **Readiness Meter** — shows a plain count of the 7 core brief fields (`deliverable`, `pages`, `features`, `content`, `deadline`, `budget`, `done`), e.g. `"3 of 7 settled"`, instead of an opaque score.
- **Editable brief & checklist** — unresolved fields stay `"To be confirmed"` until you edit them (no silent defaults). Manual items are tagged `"Added by you"`.
- **Prioritised client questions** — generated automatically from conflicts, vague terms, ambiguous negations, missing fields, page counts, and style adjectives; deduplicated with one-click copy.
- **Export Pack** — client email draft, Markdown brief (copy & `.md` download), and print-friendly view (`@media print`).
- **Hinglish & edge-case support** — detects urgency (`jaldi chahiye`, `fatafat`, `turant`), vague budget (`sasta`, `kam budget`), subjective style (`badhiya`, `sundar`), and Hinglish negation (`bina ... ke`, `... nahi chahiye`), while flagging extra nuance left in matched clauses.
- **Private & local** — zero backend, zero paid AI APIs, no tracking. Request text and edits stay in `localStorage` in your browser and can be cleared with **New request**.

## Run locally

```bash
npm install
npm run dev      # start local dev server
npm test         # run Vitest suite
npm run typecheck
npm run build    # production build in dist/
```
## Live Demo: https://briefready-gamma-seven.vercel.app/

## AI disclosure

AI assistance was used for planning documents, mockup formatting, UI scaffolding, the rule-based analysis engine, and automated tests. All analysis at runtime is 100% deterministic TypeScript executing locally in the browser with no external AI API calls.
