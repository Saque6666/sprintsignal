# SprintSignal 📈

**Get found. Get trusted. Get customers.**

GTM + AI-visibility sprint and agent eval/guardrail audit for seed startups — the top-ranked
solution new startups are looking for (Dec 2026 research: distribution crisis, AI-answer
citations, agent reliability). By **SAQUE**.

## What's new in v2.0.0
- **Deeper audit**: proof, pipeline and trust-surface sub-scores, quick wins, 30-60-90 roadmap.
- **Citation tracking**: buyer questions across ChatGPT/Claude/Perplexity/Gemini, mock share-of-voice baseline + real manual log with CSV.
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
- **Reports**: Markdown/JSON/print export. Installable PWA, offline, no account.

## Run
```bash
npm start   # http://localhost:3000
npm test
```
API: see [docs/API.md](docs/API.md) — health, sample, audit, citations, competitors, outbound, eval runner, CRM summary.

## Honest limits
Scores are a structured self-audit, not a guarantee of revenue or citations. Citation baseline and rival scores are mock/editable estimates — verify manually. Integrations are demo-only. Eval cases are a starter suite — add your real failure cases. Data stays in
the browser (localStorage); the API does not store profiles.

© 2026 SprintSignal · SAQUE. All rights reserved.
