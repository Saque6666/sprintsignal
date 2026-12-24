# SprintSignal API v2.0.0
- `GET /api/health` — version, PWA flag
- `GET /api/sample` — full sample audit (deep, citations, competitors, outbound)
- `POST /api/audit` — profile JSON → scores, findings, sprint, evals, deep audit, citations, competitor compare, outbound (`?format=markdown` adds report)
- `POST /api/citations` — profile → mock citation baseline (20 checks, share of voice, trend). Mock: verify manually.
- `POST /api/competitors` — profile + optional `overrides` → editable benchmark matrix
- `POST /api/outbound` — profile → 8 personalised templates
- `POST /api/evals/run` — `{profile, mode: guarded|unguarded|pasted, responses}` → pass rate + deploy gate
- `POST /api/crm/summary` — `{partners}` → pipeline summary
- `GET /api/integrations` — demo list (mock, no credentials)
No profile data is stored server-side.
