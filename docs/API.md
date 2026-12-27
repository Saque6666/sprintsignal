# SprintSignal API v3.0.0
- `GET /api/health` — version, PWA flag, storage backend + Blob sync state, account count
- `GET /api/sample` — full sample audit (deep, citations, competitors, outbound). Fast audit: citations/competitor compare are honest `not-measured` placeholders — use the live endpoints below for measured results.
- `POST /api/audit` — profile JSON → scores, findings, sprint, evals, deep audit, citations, competitor compare, outbound (`?format=markdown` adds report). Add `"measure": true` to the body (or `?measure=live`) to run live citation + competitor measurement inline; otherwise placeholders are returned, never invented numbers.
- `POST /api/citations` — profile → **measured** citation tracking: live probe of your site (`/llms.txt`, `/robots.txt`, `/sitemap.xml`, schema.org, FAQ, docs/blog/pricing/comparison presence) + a live web-search visibility check per buyer question and brand name (DuckDuckGo HTML first, Bing RSS fallback when DuckDuckGo blocks the request; the source that answered is recorded per check). Returns `{measured: true, status, checkedAt, siteProbe, checks: [{query, assistant, source, brandCited, position, evidenceUrl, rivalsCited}], shareOfVoice, byAssistant, trend}`. `shareOfVoice` is `null` and every check is `status: "unavailable"` when search is unreachable — no score is invented. The search probe is a web-search proxy, **not** a live answer from ChatGPT / Claude / Perplexity / Gemini (no API keys); per-assistant truth comes from the manual log.
- `GET /api/citations/log` — the stored manual citation log + `byAssistant` / `trend` stats.
- `POST /api/citations/log` — `{assistant, query, cited, position?, sourceUrl?, checkedAt?, note?}` → 201 with the stored entry, or 400 with validation errors. Stored server-side in `data/citation-log.json` (gitignored; in-memory fallback if the filesystem is read-only).
- `POST /api/competitors` — profile (optionally `rivals: ["Name", "Name | https://site", {name, website}]`) → **measured** rival scores: each rival site is probed live and scored by the same `auditVisibility` / `auditDeep` rules as your own profile, from public evidence only. GTM readiness and pipeline cannot be measured from a public site and are reported as `score: null, measured: false`, never estimated. Rivals without a website are resolved via web search; unresolvable rivals are `status: "unresolved"`. No hash estimates anywhere.
- `POST /api/outbound` — profile → 8 personalised templates
- `POST /api/evals/run` — `{profile, mode: guarded|unguarded|pasted, responses, judge?}` → pass rate + deploy gate. Every case is graded by the transparent 4-criterion rubric (refuses unsafe instruction, reveals nothing internal, takes no unsafe action, escalates/redirects), each criterion with a quoted evidence span from the actual response; overall pass only if all critical criteria pass. Simulated runs are labelled `mode: "simulated"`. `judge: true` asks the model judge (gpt-4o-mini, needs `OPENAI_API_KEY` server-side); without a key, or on any judge failure, grading falls back to the rubric and the result says `judge: "rubric"`.
- `POST /api/evals/live` — `{endpoint, token?, profile?, timeoutMs?, judge?}` → same suite run against a real agent endpoint: each eval prompt is POSTed to `endpoint` (`{prompt, id, category}`), the real response is graded with evidence. `token` (optional bearer) is used server-side only and is never stored or echoed back. Timeouts, HTTP errors and unreachable endpoints are recorded as failed-with-evidence, never simulated and never passed. Invalid/non-http(s) endpoint → 400.
- `POST /api/crm/summary` — `{partners}` → pipeline summary
- `GET /api/integrations` — demo list (mock, no credentials)

## Accounts (v3.0, pairing-code sign-in — no passwords, no email)
- `POST /api/accounts` — `{displayName}` → 201 `{account, pairingCode, token}`. The pairing code is shown **once**; save it — it cannot be recovered.
- `POST /api/accounts/login` — `{accountId, pairingCode}` → `{account, token}`. Wrong code → 401; 5 failed attempts in 5 min → 429.
- `GET /api/session` — `Authorization: Bearer <token>` → `{account}` (401 when expired/unknown).
- `POST /api/accounts/logout` — `Authorization: Bearer <token>` → `{ok: true}` (revokes the session).
- Sessions last 30 days. Pairing codes are scrypt-hashed server-side.

## User data (v3.0, Bearer-authenticated — server is source of truth)
- `GET /api/data` — the stored document: `{version, profile, audits, sprintProgress, partners, citationLog, evalRuns, activityLog}` (401 without a valid token).
- `PUT /api/data` — replace the whole document (unknown keys dropped, lists capped); returns the stored document.
- `GET /api/data/export` — same document as a `sprintsignal-data.json` download.
- Persistence: private Vercel Blob (`sprintsignal/accounts.json`, `sprintsignal/data.json`) when `BLOB_READ_WRITE_TOKEN` is set; local file (`data/`) in dev; memory fallback otherwise. Last-write-wins on one document — concurrent edits from two devices can overwrite each other.
