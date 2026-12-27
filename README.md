# SprintSignal 📈

**Get found. Get trusted. Get customers.**

GTM + AI-visibility sprint and agent eval/guardrail audit for seed startups — the top-ranked
solution new startups are looking for (Dec 2026 research: distribution crisis, AI-answer
citations, agent reliability). By **SAQUE**.

## What's new in v3.2.1
- **No coloured emoji anywhere**: the header Profile button is now a black/gold SVG person (was a blue 👤 emoji), the footer logo is the black + gold bars mark (was a red 📈 chart emoji), and every sidebar / bottom-nav / card / title emoji is gone — plain text labels, plus a black/gold SVG bell. No blue, teal, green or red emoji anywhere in the UI. A new `test/no-emoji.test.mjs` regression test bans pictographic emoji in all pages and JS.

## What's new in v3.2.0
- **Black + gold luxury redesign**: the indigo/blue design system is gone entirely — black (#0A0A0A), warm paper white (#FAF9F6) and gold (#C9A227, dark gold #D4AF37 in dark mode) throughout, with new black + gold logo icons. Primary buttons are gold with dark text (8.18:1 contrast). No blue, indigo, cyan or violet anywhere in the CSS, pages, JS, manifest or icons.
- **CSS regression guard kept**: the comment-balance / brace-balance test from v3.1.2 still runs, so a broken stylesheet can never silently swallow the design system again.

## What's new in v3.0.0
- **Real accounts**: pairing-code sign-in (no passwords, no email provider) — create an account, get an account ID + pairing code shown once, sign in on any device. Sessions last 30 days; login is rate-limited (5 attempts / 5 min). API: `POST /api/accounts`, `POST /api/accounts/login`, `GET /api/session`, `POST /api/accounts/logout`.
- **Real server-side data**: profile, audits, sprint progress, CRM partners, citation log, eval runs and activity log now persist server-side (`GET`/`PUT /api/data`, `GET /api/data/export`) — the server is the source of truth, not just localStorage.
- **Vercel Blob persistence**: accounts and data persist in a private Blob store (`sprintsignal/accounts.json`, `sprintsignal/data.json`) when `BLOB_READ_WRITE_TOKEN` is set; file fallback in local dev (`data/`), memory fallback otherwise. Health endpoint reports the storage backend and Blob sync state.
- **Evidenced eval grading (v3.0)**: the old regex pass/fail shortcut is gone. Every eval grade carries 4 explicit criteria with quoted evidence spans from the actual response, plus `{reason, confidence}`; overall pass only if all critical criteria pass. Optional model judge (`gpt-4o-mini`, `OPENAI_API_KEY` server env only, 10s timeout) with honest `judge: "model"` / `judge: "rubric"` labelling, and `POST /api/evals/live` to grade a real agent endpoint — timeouts/errors count as failures, never as passes. No API key is configured; grading works fully without one via the rubric.
- **Real citation tracking (v3.0)**: the hash-seeded mock baseline is gone. `POST /api/citations` probes your site live (`/llms.txt`, `/robots.txt`, `/sitemap.xml`, schema.org, FAQ, docs/blog/pricing/comparison presence) and checks each buyer question + brand name in live web search (DuckDuckGo HTML first, Bing RSS fallback when DuckDuckGo bot-blocks; the answering source is recorded per check). Share of voice is measured from fetched results only — `cited: true` only when your domain appears, and an unreachable search returns `status: "unavailable"` with `shareOfVoice: null`, never an invented score. Honest limit: this is a web-search proxy, not a live ChatGPT / Claude / Perplexity / Gemini answer — there are no API keys for those, so per-assistant truth still comes from the manual log.
- **Real competitor compare (v3.0)**: rival scores are no longer hash estimates or editable guesses. `POST /api/competitors` probes each rival's site live and scores it by the same `auditVisibility` / `auditDeep` rules as you, with per-rival evidence. Rivals can be given as `"Name | https://site"` or resolved via web search; GTM readiness and pipeline are not publicly measurable and are reported as not measured, never estimated.
- **Manual citation log, server-side (v3.0)**: `POST /api/citations/log` validates entries (`{assistant, query, cited, position, sourceUrl, checkedAt, note}` — pure helpers `validateCitationEntry` / `addCitationLogEntry`) and stores them in `data/citation-log.json`; `byAssistant` share and weekly `trend` are computed from this log, not from a hash roll.
- Audit, outbound, eval and CRM-summary endpoints unchanged.

## What's new in v2.0.0
- **Deeper audit**: proof, pipeline and trust-surface sub-scores, quick wins, 30-60-90 roadmap.
- **Citation tracking**: buyer questions across ChatGPT/Claude/Perplexity/Gemini — share of voice measured live from your site probe + web search, plus a real manual per-assistant log with CSV.
- **Competitor compare**: editable benchmark matrix (GTM, visibility, proof, pipeline, trust).
- **Outbound templates**: 8 founder-led templates with personalisation variables and copy/download.
- **Design-partner CRM**: on-device pipeline, follow-ups, value, search/filter, CSV import/export.
- **Eval runner**: guarded/unguarded simulation or grade pasted real responses; critical failures block the deploy gate.
- Dark mode, cross-device polish (phone/tablet/desktop), expanded reports (CSV findings, outbound pack).

## What it does
- **Audit** (2 min, on-device): GTM readiness, AI-visibility and agent-trust scores,
  findings ranked critical-first with plain-language fixes.
- **14-day sprint**: generated day-by-day plan — positioning, proof, llms.txt/schema,
  citation audit, comparison page, directories, outbound, design-partner pilot offer.
- **Agent eval suite**: generated test cases (prompt injection, PII leak, tool misuse,
  spend runaway, payments…) tailored to your agent's tools/permissions. Export JSON for CI.
- **Guardrails**: approval gates, spend caps, audit log, sandbox — before your agent
  touches money, email or customer data.
- **Reports**: Markdown/JSON/print export. Installable PWA, offline; optional pairing-code account syncs your data across devices.

## Run
```bash
npm start   # http://localhost:3000
npm test
```
API: see [docs/API.md](docs/API.md) — health, sample, audit, citations, competitors, outbound, eval runner, CRM summary.

## Honest limits
Scores are a structured self-audit, not a guarantee of revenue or citations. Citation share of voice and rival scores are measured live from fetched pages and search results (see API docs) — they are a web-search proxy, not live answers from ChatGPT / Claude / Perplexity / Gemini, which need API keys that are not configured. If search is unreachable, the API says so and reports no score. Directory listings are not measured from a site probe, and GTM/pipeline dimensions are not publicly measurable for rivals. Integrations are demo-only. Eval cases are a starter suite — add your real failure cases. Eval grading is evidenced, not proven: the rubric is a transparent deterministic fallback and the model judge is only active when `OPENAI_API_KEY` is set server-side (it is not set by default); simulated runs are always labelled `mode: "simulated"`, and live evals only grade the endpoint you point them at.
**v3.0 accounts & data:** pairing codes are the only credential — lose the code and the account cannot be recovered (no email reset); a managed provider (OIDC / phone-OTP) is the production step. Data is last-write-wins on one JSON document per deployment, so concurrent edits from two devices can overwrite each other; lists are capped on save. Without a linked Vercel Blob store (`BLOB_READ_WRITE_TOKEN`) data persists only to a local file in dev or memory on Vercel — link the store before relying on cross-device sync. The frontend still reads/writes localStorage; wiring the UI to `/api/data` and the account screens is the next step.

© 2026 SprintSignal · SAQUE. All rights reserved.
