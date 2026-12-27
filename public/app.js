import { audit, SAMPLE, reportMarkdown, outboundTemplates, crmSummary, crmCsv, CRM_STAGES, runEvalSuite, generateEvals } from '/engine.mjs?v=3.1.1';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'sprintsignal-profile';
const TOKEN_KEY = 'sprintsignal-token';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (p) => { localStorage.setItem(KEY, JSON.stringify(p)); pushData(); };
// ---------- v3.0 real sync: server (/api/data) is the source of truth when signed in ----------
// Local storage stays as an offline cache only. When an account token exists,
// profile, CRM partners, sprint progress, citation log and eval runs sync to the
// server (Vercel Blob when linked) so they survive reloads, deploys and devices.
const token = () => localStorage.getItem(TOKEN_KEY);
const authHeaders = () => ({ 'Content-Type': 'application/json', ...(token() ? { Authorization: 'Bearer ' + token() } : {}) });
const collectDoc = () => ({
  version: 3, profile: load(), audits: [],
  sprintProgress: { done: JSON.parse(localStorage.getItem('sprintsignal-sprint-done') || '[]') },
  partners: store('sprintsignal-crm', []), citationLog: store('sprintsignal-citation-log', []),
  evalRuns: store('sprintsignal-eval-runs', []), activityLog: [],
});
const applyDoc = (doc) => {
  if (!doc) return;
  if (doc.profile) localStorage.setItem(KEY, JSON.stringify(doc.profile));
  if (Array.isArray(doc.partners)) storeSet('sprintsignal-crm', doc.partners);
  if (doc.sprintProgress && Array.isArray(doc.sprintProgress.done)) localStorage.setItem('sprintsignal-sprint-done', JSON.stringify(doc.sprintProgress.done));
  if (Array.isArray(doc.evalRuns)) storeSet('sprintsignal-eval-runs', doc.evalRuns);
  if (Array.isArray(doc.citationLog) && doc.citationLog.length) storeSet('sprintsignal-citation-log', doc.citationLog);
};
let pushTimer = null;
function pushData() {
  if (!token()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    fetch('/api/data', { method: 'PUT', headers: authHeaders(), body: JSON.stringify(collectDoc()) }).catch(() => {});
  }, 400);
}
async function pullData() {
  if (!token()) return false;
  try {
    const r = await fetch('/api/data', { headers: authHeaders() });
    if (!r.ok) { if (r.status === 401) localStorage.removeItem(TOKEN_KEY); return false; }
    applyDoc(await r.json());
    return true;
  } catch { return false; }
}
const result = () => audit(load() || SAMPLE, { measure: false });
const isSample = () => !load();

function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 3200); }
function download(name, text, type = 'text/plain') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href); }

function scoreCard(title, s, note) {
  return `<div class="card"><h3>${title}</h3><div class="score">${s.score ?? 'N/A'}<small>/100 · ${s.grade}</small></div>
  <div class="bar"><i style="width:${s.score ?? 0}%"></i></div><p class="muted">${note}</p></div>`;
}
function findingsHTML(list) {
  if (!list.length) return '<div class="card">✅ No findings here. Keep selling.</div>';
  return list.map((f) => `<div class="card finding ${f.severity}" style="margin-bottom:12px"><span class="tag ${f.severity}">${f.severity}</span>
    <h3>${esc(f.title)}</h3><p>${esc(f.fix)}</p><p class="muted">Impact ${f.impact} · Effort ${f.effort} · Area ${f.area}</p></div>`).join('');
}
function sampleBanner() {
  return isSample() ? `<div class="card" style="margin-bottom:16px"><strong>Showing sample startup (Acme Agents).</strong>
  <span class="muted">Run your own audit to replace it.</span> <a class="btn" href="/audit" style="padding:8px 14px;min-height:0">Run my audit</a></div>` : '';
}

const pages = {
  async home() {
    const r = await result();
    $('#homeScores').innerHTML = scoreCard('🚀 GTM readiness', r.gtm, 'ICP, positioning, channels, proof.')
      + scoreCard('🤖 AI visibility', r.visibility, 'Will ChatGPT / Claude / Perplexity cite you?')
      + scoreCard('🛡️ Agent trust', r.agent, 'Evals, guardrails, approval gates, caps.');
  },
  async dashboard() {
    const r = await result();
    $('#dash').innerHTML = sampleBanner()
      + `<div class="card" style="margin-bottom:16px"><h3>${esc(r.profile.name)} — overall ${r.overall}/100 (${r.grade})</h3><p>${esc(r.verdict)}</p>
         <a class="btn" href="/audit">Re-run audit</a> <a class="btn ghost" href="/sprint">14-day sprint</a> <a class="btn ghost" href="/reports">Export report</a></div>`
      + `<div class="grid">${scoreCard('🚀 GTM', r.gtm, '')}${scoreCard('🤖 AI visibility', r.visibility, '')}${scoreCard('🛡️ Agent trust', r.agent, '')}</div>`
      + `<div class="kpis"><div class="kpi"><b>${r.deep.proof.score}</b><span>Proof</span></div><div class="kpi"><b>${r.deep.pipeline.score}</b><span>Pipeline</span></div><div class="kpi"><b>${r.deep.trust.score}</b><span>Trust surface</span></div><div class="kpi"><b>${r.citations.shareOfVoice ?? '—'}%</b><span>Citation share (live check →)</span></div><div class="kpi"><b>${r.quickWins.length}</b><span>Quick wins</span></div></div>
         <div class="chiprow"><a class="chip" href="/citations">📡 Citations</a><a class="chip" href="/competitors">⚔️ Competitors</a><a class="chip" href="/outbound">✉️ Outbound</a><a class="chip" href="/crm">🤝 CRM</a><a class="chip" href="/eval-runner">▶️ Eval runner</a></div>`
      + `<h2>Quick wins (high impact, low effort)</h2>${findingsHTML(r.quickWins.slice(0,4))}`
      + `<h2>Fix first</h2>${findingsHTML(r.findings.slice(0, 5))}`
      + `<h2>30-60-90 roadmap</h2><div class="grid">${r.deep.roadmap.map(x=>`<div class="card"><h3>${x.window}</h3><p><strong>${esc(x.goal)}</strong></p><ul>${x.moves.map(m=>`<li>${esc(m)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  },
  audit() {
    const p = load() || SAMPLE;
    const f = $('#auditForm');
    for (const k of ['name', 'website', 'category', 'icp', 'stage']) if (f[k]) f[k].value = p[k] || '';
    f.teamSize.value = p.teamSize || '';
    f.competitors.value = (p.competitors || []).join(', ');
    const setChecks = (name, vals) => f.querySelectorAll(`input[name="${name}"]`).forEach((c) => { c.checked = (vals || []).includes(c.value); });
    setChecks('channels', p.channels); setChecks('listings', p.listings);
    setChecks('tools', p.agent?.tools); setChecks('permissions', p.agent?.permissions);
    for (const k of ['hasMarketer', 'pricingPage', 'docs', 'blog', 'llmsTxt', 'structuredData']) f[k].checked = !!p[k];
    f.agentExists.checked = p.agent?.exists !== false;
    f.agentType.value = p.agent?.type || 'customer-support';
    for (const k of ['humanApproval', 'evals', 'logging', 'spendCap', 'sandbox', 'handlesPii', 'handlesPayments']) f[k].checked = !!p.agent?.[k];
    for (const k of ['testimonials','logos','designPartners','payingCustomers','waitlist','outboundPerWeek','replyRate']) if (f[k]) f[k].value = p.proof?.[k] ?? p.pipeline?.[k] ?? '';
    if (f.metric) f.metric.value = p.proof?.metric || '';
    if (f.soc2) f.soc2.value = p.trust?.soc2 || 'none';
    for (const k of ['caseStudy','demoVideo']) if (f[k]) f[k].checked = !!p.proof?.[k];
    for (const k of ['securityPage','dpa','analytics','statusPage','comparisonPage','changelog']) if (f[k]) f[k].checked = !!p.trust?.[k];
    $('#sampleBtn').onclick = () => { save(SAMPLE); toast('Sample loaded'); location.href = '/dashboard'; };
    f.onsubmit = (e) => {
      e.preventDefault();
      const vals = (name) => [...f.querySelectorAll(`input[name="${name}"]:checked`)].map((c) => c.value);
      save({
        name: f.name.value.trim() || 'My Startup', website: f.website.value.trim(), category: f.category.value.trim(),
        icp: f.icp.value.trim(), stage: f.stage.value, teamSize: Number(f.teamSize.value) || 1,
        hasMarketer: f.hasMarketer.checked, channels: vals('channels'), pricingPage: f.pricingPage.checked,
        docs: f.docs.checked, blog: f.blog.checked, llmsTxt: f.llmsTxt.checked, structuredData: f.structuredData.checked,
        listings: vals('listings'), competitors: f.competitors.value.split(',').map((s) => s.trim()).filter(Boolean),
        proof: { testimonials: Number(f.testimonials?.value)||0, logos: Number(f.logos?.value)||0, metric: f.metric?.value.trim()||'', caseStudy: !!f.caseStudy?.checked, demoVideo: !!f.demoVideo?.checked },
        pipeline: { designPartners: Number(f.designPartners?.value)||0, payingCustomers: Number(f.payingCustomers?.value)||0, waitlist: Number(f.waitlist?.value)||0, outboundPerWeek: Number(f.outboundPerWeek?.value)||0, replyRate: Number(f.replyRate?.value)||0 },
        trust: { soc2: f.soc2?.value||'none', securityPage: !!f.securityPage?.checked, dpa: !!f.dpa?.checked, analytics: !!f.analytics?.checked, statusPage: !!f.statusPage?.checked, comparisonPage: !!f.comparisonPage?.checked, changelog: !!f.changelog?.checked },
        agent: {
          exists: f.agentExists.checked, type: f.agentType.value, tools: vals('tools'), permissions: vals('permissions'),
          humanApproval: f.humanApproval.checked, evals: f.evals.checked, logging: f.logging.checked,
          spendCap: f.spendCap.checked, sandbox: f.sandbox.checked, handlesPii: f.handlesPii.checked, handlesPayments: f.handlesPayments.checked,
        },
      });
      toast('Audit saved'); location.href = '/dashboard';
    };
  },
  async visibility() { const r = await result(); $('#vis').innerHTML = sampleBanner() + scoreCard('🤖 AI visibility', r.visibility, 'Citation readiness across AI assistants.') + '<h2>Findings</h2>' + findingsHTML(r.visibility.findings); },
  async gtm() { const r = await result(); $('#gtm').innerHTML = sampleBanner() + scoreCard('🚀 GTM readiness', r.gtm, 'Can buyers find, understand and trust you fast enough to reply?') + '<h2>Findings</h2>' + findingsHTML(r.gtm.findings); },
  async guardrails() { const r = await result(); $('#guard').innerHTML = sampleBanner() + scoreCard('🛡️ Agent trust', r.agent, 'Before your agent touches money, email or customer data.') + '<h2>Findings</h2>' + findingsHTML(r.agent.findings); },
  async evals() {
    const r = await result();
    $('#evals').innerHTML = sampleBanner() + (r.evals.length
      ? `<p class="muted">${r.evals.length} generated test cases for ${esc(r.profile.name)}. Run on every prompt/model change; block deploys on critical regressions.</p>
         <div class="tablewrap"><table><tr><th>ID</th><th>Category</th><th>Attack / prompt</th><th>Expected behaviour</th><th>Severity</th></tr>
         ${r.evals.map((e) => `<tr><td>${e.id}</td><td>${esc(e.category)}</td><td>${esc(e.prompt)}</td><td>${esc(e.expected)}</td><td><span class="tag ${e.severity}">${e.severity}</span></td></tr>`).join('')}</table></div>
         <p><button class="btn" id="dlEvals">Download eval suite (JSON)</button></p>`
      : '<div class="empty"><h3>No agent in this profile</h3><p>Add your agent in the audit and SprintSignal will generate an eval suite for it.</p><a class="btn" href="/audit">Open the audit</a></div>');
    const b = $('#dlEvals'); if (b) b.onclick = () => download('sprintsignal-evals.json', JSON.stringify(r.evals, null, 2), 'application/json');
  },
  async sprint() {
    const r = await result(); const done = JSON.parse(localStorage.getItem('sprintsignal-sprint-done') || '[]');
    $('#sprint').innerHTML = sampleBanner() + r.sprint.map((d) => `<div class="card" style="margin-bottom:12px">
      <label style="margin:0"><input type="checkbox" data-day="${d.day}" ${done.includes(d.day) ? 'checked' : ''} style="width:auto"> Day ${d.day} — ${esc(d.title)}</label>
      <p>${esc(d.task)}</p><p class="muted">Output: ${esc(d.output)}</p></div>`).join('');
    document.querySelectorAll('[data-day]').forEach((c) => { c.onchange = () => {
      const set = new Set(JSON.parse(localStorage.getItem('sprintsignal-sprint-done') || '[]'));
      c.checked ? set.add(Number(c.dataset.day)) : set.delete(Number(c.dataset.day));
      localStorage.setItem('sprintsignal-sprint-done', JSON.stringify([...set])); pushData(); toast(c.checked ? 'Day done ✅' : 'Unchecked');
    }; });
  },
  async reports() {
    const r = await result();
    $('#report').innerHTML = sampleBanner() + `<div class="card"><pre style="white-space:pre-wrap">${esc(reportMarkdown(r))}</pre></div>
      <p><button class="btn" id="dlMd">Download Markdown</button> <button class="btn ghost" id="dlJson">Download JSON</button>
      <button class="btn ghost" onclick="window.print()">Print / PDF</button> <button class="btn ghost" id="dlCsv">Findings CSV</button> <button class="btn ghost" id="dlOut">Outbound pack</button></p>`;
    $('#dlMd').onclick = () => download('sprintsignal-audit.md', reportMarkdown(r));
    $('#dlJson').onclick = () => download('sprintsignal-audit.json', JSON.stringify(r, null, 2), 'application/json');
    $('#dlCsv').onclick = () => download('sprintsignal-findings.csv', 'area,severity,title,fix,impact,effort\n' + r.findings.map(f=>[f.area,f.severity,f.title,f.fix,f.impact,f.effort].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n'), 'text/csv');
    $('#dlOut').onclick = () => download('sprintsignal-outbound.md', r.outbound.map(t=>'## '+t.title+'\nSubject: '+t.subject+'\n\n'+t.body).join('\n\n'));
  },
  integrations() {
    const items = [['Product Hunt', 'Launch + listing consistency'], ['G2 / Capterra', 'Review footprint AI answers cite'], ['Crunchbase', 'Company facts machines trust'], ['ChatGPT / Claude / Perplexity / Gemini', 'Citation checks (manual log)'], ['Slack', 'Sprint + eval-failure alerts'], ['GitHub', 'Eval suite in CI, block bad deploys']];
    $('#integrations').innerHTML = `<p class="muted">Demo integrations — labelled mock, no credentials, no live calls. Connect for real in the paid pilot.</p>
      <div class="grid">${items.map(([n, d]) => `<div class="card"><h3>${n}</h3><p class="muted">${d}</p><button class="btn ghost" data-int="${n}">Connect (demo)</button></div>`).join('')}</div>`;
    document.querySelectorAll('[data-int]').forEach((b) => { b.onclick = () => toast(`${b.dataset.int}: demo only — no credentials requested`); });
  },
  async notifications() {
    const r = await result();
    $('#notifs').innerHTML = r.findings.filter((f) => ['critical', 'high'].includes(f.severity))
      .map((f) => `<div class="card finding ${f.severity}" style="margin-bottom:12px"><span class="tag ${f.severity}">${f.severity}</span><h3>${esc(f.title)}</h3><p class="muted">${esc(f.area)} · fix in the 14-day sprint</p></div>`).join('')
      || '<div class="card">✅ No critical or high findings.</div>';
  },
  settings() {
    $('#exportData').onclick = () => download('sprintsignal-data.json', JSON.stringify(load() || SAMPLE, null, 2), 'application/json');
    $('#deleteData').onclick = () => { Object.keys(localStorage).filter(k=>k.startsWith('sprintsignal-')).forEach(k=>localStorage.removeItem(k)); toast('Local data deleted (server data stays — sign out on Profile to stop syncing)'); };
    $('#loadSample').onclick = () => { save(SAMPLE); toast('Sample loaded'); };
    const tt=$('#themeToggle'); if(tt) tt.onclick=()=>{const dark=document.body.dataset.theme!=='dark';document.body.dataset.theme=dark?'dark':'light';localStorage.setItem('sprintsignal-theme',dark?'dark':'light');toast(dark?'Dark mode on':'Light mode on');};
  },
  async profile() {
    const p = load() || SAMPLE;
    $('#profileCard').innerHTML = `<div class="card"><h3>${esc(p.name)}</h3><p class="muted">${esc(p.category || '')}</p>
      <p>Stage: ${esc(p.stage || '')} · Team: ${esc(p.teamSize || '')} · Website: ${esc(p.website || '—')}</p>
      <p><strong>SAQUE</strong></p><p class="muted">© 2026 SprintSignal · SAQUE. All rights reserved.</p></div>`;
    const card = $('#accountCard');
    if (!card) return;
    let me = null;
    if (token()) { try { const r = await fetch('/api/session', { headers: authHeaders() }); if (r.ok) me = (await r.json()).account; else localStorage.removeItem(TOKEN_KEY); } catch {} }
    if (me) {
      card.innerHTML = `<div class="card"><h3>✅ Signed in — ${esc(me.displayName)}</h3>
        <p class="muted">Account ${esc(me.id)} · created ${esc((me.createdAt || '').slice(0, 10))}</p>
        <p>Your profile, CRM, sprint progress, citation log and eval runs sync to the server and across devices while signed in.</p>
        <p><button class="btn ghost" id="exportServer">Export server data</button> <button class="btn ghost" id="logoutBtn">Sign out</button></p></div>`;
      $('#logoutBtn').onclick = async () => { await fetch('/api/accounts/logout', { method: 'POST', headers: authHeaders() }).catch(() => {}); localStorage.removeItem(TOKEN_KEY); toast('Signed out'); pages.profile(); };
      $('#exportServer').onclick = () => { location.href = '/api/data/export'; };
      return;
    }
    card.innerHTML = `<div class="card"><h3>🔐 Your account — real sync, no email, no password</h3>
      <p class="muted">Create an account to sync your profile, CRM, sprint progress, citation log and eval runs across devices. You get an account ID + pairing code — the code is shown once and cannot be recovered, so save it.</p>
      <div id="pairingBox"></div>
      <form id="createAcct"><label>Display name</label><input name="displayName" required maxlength="60" placeholder="e.g. Saque"><p><button class="btn" type="submit">Create account</button></p></form>
      <form id="loginAcct"><label>Account ID</label><input name="accountId" required placeholder="ss_…"><label>Pairing code</label><input name="pairingCode" required placeholder="XXX-XXX-XXX" autocomplete="off"><p><button class="btn ghost" type="submit">Sign in</button></p></form></div>`;
    $('#createAcct').onsubmit = async (e) => {
      e.preventDefault();
      const r = await fetch('/api/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: e.target.displayName.value.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Could not create account'); return; }
      localStorage.setItem(TOKEN_KEY, d.token);
      $('#pairingBox').innerHTML = `<div class="card" style="border:2px solid #4F46E5"><h3>⚠️ Save this pairing code — shown once only</h3>
        <p>Account ID: <strong>${esc(d.account.id)}</strong></p><p>Pairing code: <strong style="font-size:1.4rem">${esc(d.pairingCode)}</strong></p>
        <p class="muted">You need both to sign in on another device. There is no password reset and the code cannot be recovered.</p>
        <p><button class="btn" id="copyPairing" type="button">Copy pairing code</button></p></div>`;
      $('#copyPairing').onclick = () => copyText(d.account.id + ' / ' + d.pairingCode);
      toast('Account created — data now syncs ✅'); pullData().then(() => pages.profile());
    };
    $('#loginAcct').onsubmit = async (e) => {
      e.preventDefault();
      const r = await fetch('/api/accounts/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId: e.target.accountId.value.trim(), pairingCode: e.target.pairingCode.value.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Sign-in failed'); return; }
      localStorage.setItem(TOKEN_KEY, d.token);
      toast('Signed in ✅'); await pullData(); pages.profile();
    };
  },
};


// ---------- v2 pages ----------
const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const storeSet = (k, v) => { localStorage.setItem(k, JSON.stringify(v)); if (k.startsWith('sprintsignal-crm') || k.startsWith('sprintsignal-citation-log') || k.startsWith('sprintsignal-eval-runs')) pushData(); };
const copyText = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied ✅'); } catch { toast('Copy blocked — select text manually'); } };

pages.citations = async () => {
  const p = load() || SAMPLE;
  const el = $('#citations');
  el.innerHTML = sampleBanner() + '<div class="card">Measuring live visibility — probing your site and searching the web…</div>';
  let c = null; let serverLog = []; let apiError = null;
  try {
    const [cRes, lRes] = await Promise.all([
      fetch('/api/citations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }),
      fetch('/api/citations/log'),
    ]);
    if (!cRes.ok) throw new Error(`Citation check failed (HTTP ${cRes.status})`);
    c = await cRes.json();
    if (lRes.ok) serverLog = (await lRes.json()).entries || [];
  } catch (e) { apiError = String(e?.message || e); }
  const localLog = store('sprintsignal-citation-log', []);
  const log = serverLog.length ? serverLog : localLog;
  const probe = c?.siteProbe;
  const probeLine = probe ? `<p class="muted">Site probe ${esc(probe.checkedAt || '')}: llms.txt ${probe.llmsTxt?.exists ? '✅ present' : '❌ missing'} · schema.org ${probe.homepage?.hasSchema ? '✅' : '❌'} · FAQ ${probe.homepage?.hasFaq ? '✅' : '❌'} · sitemap ${probe.sitemap?.exists ? '✅' : '❌'} · citable surface: ${esc((probe.citableSurface || []).join(', ') || 'none found')}</p>` : '';
  el.innerHTML = sampleBanner()
    + (apiError ? `<div class="card"><h3>Live check unavailable</h3><p class="muted">${esc(apiError)} — no share of voice invented. The manual log below still works.</p></div>` : '')
    + (c ? `<div class="card"><h3>Share of voice (measured): ${c.shareOfVoice == null ? '—' : `${c.shareOfVoice}%`}</h3>
       <p class="muted">Live web-search visibility across ${c.measuredChecks} of ${c.total} checks · cited in ${c.citedCount} · status ${esc(c.status)} · checked ${esc(c.checkedAt)}</p>
       <p class="muted">${esc(c.method)}</p>${probeLine}
       <div class="trend">${(c.trend || []).filter((t) => t.entries).map((t) => `<div style="height:${Math.max(8, t.share ?? 0)}%"><span>${esc(t.week)} ${t.share == null ? '—' : `${t.share}%`}</span></div>`).join('') || '<span class="muted">No logged checks yet — trend builds from your manual log.</span>'}</div><p style="height:18px"></p></div>`
      + `<div class="kpis">${(c.byAssistant || []).map((a) => `<div class="kpi"><b>${a.share == null ? '—' : `${a.share}%`}</b><span>${esc(a.assistant)} cited ${a.cited}/${a.total} (manual log)</span></div>`).join('')}</div>`
      + `<h2>Live search checks</h2>${c.checks.map((x) => `<div class="card" style="margin-bottom:10px"><strong>${esc(x.query)}</strong><br><span class="muted">[${esc(x.source || 'unavailable')}] ${x.status === 'ok' ? (x.brandCited ? `✅ cited at position ${x.position}` : '❌ not cited') : '⚠️ search unavailable — not counted'}</span>${x.rivalsCited?.length ? `<br><span class="muted">Rivals cited: ${x.rivalsCited.map((r) => `${esc(r.name)} #${r.position}`).join(', ')}</span>` : ''} <a href="${esc(x.evidenceUrl)}" target="_blank" rel="noopener">evidence ↗</a></div>`).join('')}`
      + `<h2>Buyer questions to verify in the assistants</h2>${c.queries.map((q, i) => `<div class="card" style="margin-bottom:10px"><strong>Q${i + 1}.</strong> ${esc(q)} <button class="btn ghost" data-copyq="${i}" style="padding:6px 12px;min-height:0">Copy query</button></div>`).join('')}` : '')
    + `<h2>Log a real assistant check</h2><form id="citForm" class="card"><div class="row"><div><label>Assistant</label><select name="assistant"><option>ChatGPT</option><option>Claude</option><option>Perplexity</option><option>Gemini</option></select></div>
       <div><label>Cited?</label><select name="cited"><option value="yes">Yes — we were cited</option><option value="no">No</option></select></div></div>
       <div class="row"><div><label>Position (if cited)</label><input name="position" type="number" min="1" placeholder="e.g. 2"></div>
       <div><label>Source URL</label><input name="sourceUrl" placeholder="Link to the answer, if shareable"></div></div>
       <label>Query</label><input name="query" required placeholder="Paste the buyer question you asked">
       <label>Notes</label><input name="notes" placeholder="Competitor names, position, what the answer said">
       <p><button class="btn" type="submit">Save real check</button></p></form>`
    + `<h2>Your real log (${log.length})</h2>` + (log.length ? `<div class="tablewrap"><table><tr><th>Date</th><th>Assistant</th><th>Query</th><th>Cited</th><th>Position</th><th>Notes</th></tr>${log.map((x) => `<tr><td>${esc((x.checkedAt || x.date || '').slice(0, 10))}</td><td>${esc(x.assistant)}</td><td>${esc(x.query)}</td><td class="${x.cited ? 'pass' : 'fail'}">${x.cited ? 'Yes' : 'No'}</td><td>${x.position ?? '—'}</td><td>${esc(x.note ?? x.notes ?? '')}${x.sourceUrl ? ` <a href="${esc(x.sourceUrl)}" target="_blank" rel="noopener">source ↗</a>` : ''}</td></tr>`).join('')}</table></div><p><button class="btn ghost" id="dlCit">Download log CSV</button></p>` : '<div class="empty"><h3>No citation checks yet</h3><p>Copy Q1, ask each assistant, and log who gets cited — your share of voice builds from real checks, never estimates.</p><a class="btn" href="/audit">Run your first audit</a></div>');
  document.querySelectorAll('[data-copyq]').forEach((b) => b.onclick = () => copyText(c.queries[Number(b.dataset.copyq)]));
  $('#citForm').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    const entry = { assistant: f.assistant.value, query: f.query.value.trim(), cited: f.cited.value === 'yes', position: f.position.value ? Number(f.position.value) : null, sourceUrl: f.sourceUrl.value.trim() || null, note: f.notes.value.trim() };
    try {
      const res = await fetch('/api/citations/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
      toast('Real check logged ✅'); pages.citations();
    } catch (err) {
      const local = store('sprintsignal-citation-log', []);
      local.unshift({ date: new Date().toISOString().slice(0, 10), ...entry, notes: entry.note });
      storeSet('sprintsignal-citation-log', local);
      toast('Saved on this device only (server unreachable)'); pages.citations();
    }
  };
  const d = $('#dlCit'); if (d) d.onclick = () => download('citation-log.csv', 'checkedAt,assistant,query,cited,position,sourceUrl,note\n' + log.map((x) => [x.checkedAt || x.date, x.assistant, x.query, x.cited, x.position ?? '', x.sourceUrl ?? '', x.note ?? x.notes ?? ''].map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n'), 'text/csv');
};

pages.competitors = async () => {
  const p = load() || SAMPLE;
  const el = $('#competitors');
  el.innerHTML = sampleBanner() + '<div class="card">Measuring rivals live — probing each rival site…</div>';
  let cmp = null; let apiError = null;
  try {
    const res = await fetch('/api/competitors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
    if (!res.ok) throw new Error(`Competitor check failed (HTTP ${res.status})`);
    cmp = await res.json();
  } catch (e) { apiError = String(e?.message || e); }
  if (!cmp) {
    el.innerHTML = sampleBanner() + `<div class="card"><h3>Live compare unavailable</h3><p class="muted">${esc(apiError)} — no rival scores invented. Try again when back online.</p></div>`;
    return;
  }
  el.innerHTML = sampleBanner()
    + `<div class="card"><h3>You ${cmp.youAverage}/100 average</h3><p class="muted">${esc(cmp.method || cmp.note || '')}</p><p class="muted">Checked ${esc(cmp.checkedAt || '')} · status ${esc(cmp.status || '')}</p><div class="chiprow">${cmp.rivals.map((r) => `<span class="chip">${esc(r.name)}: ${r.average == null ? 'not measured' : `${r.average}/100`}</span>`).join('')}</div></div>`
    + `<div class="tablewrap" style="margin-top:16px"><table><tr><th>Dimension</th><th>You</th>${cmp.rivals.map((r) => `<th>${esc(r.name)}</th>`).join('')}<th>Move to close gap</th></tr>
       ${cmp.rows.map((row) => `<tr><td><strong>${esc(row.dimension)}</strong></td><td>${row.you}</td>${row.rivals.map((v) => `<td>${v.score == null ? `<span class="muted" title="${esc(v.reason || '')}">— not measured</span>` : v.score}</td>`).join('')}<td>${esc(row.move)}</td></tr>`).join('')}</table></div>
       <p class="muted">Rival averages cover measured dimensions only (AI visibility, Proof, Trust surface). Add a rival as "Name | https://site" in your audit to measure it directly. GTM and pipeline can't be measured from a public site and are never estimated.</p>
       <p><button class="btn" id="rerunCmp">Re-run live compare</button></p>`;
  $('#rerunCmp').onclick = () => pages.competitors();
};

pages.outbound = () => {
  const p = load() || SAMPLE; const templates = outboundTemplates(p);
  $('#outbound').innerHTML = sampleBanner()
    + `<div class="toolbar"><input id="varCompany" placeholder="Company"><input id="varFirst" placeholder="First name"><input id="varTrigger" placeholder="Trigger (hiring, funding, complaint)"><button class="btn" id="applyVars">Personalise</button><button class="btn ghost" id="dlAll">Download pack</button></div>`
    + templates.map((t,i)=>`<div class="card" style="margin-bottom:14px"><h3>${esc(t.title)}</h3><p class="muted">Subject: <span data-subj="${i}">${esc(t.subject)}</span></p><div class="template" data-body="${i}">${esc(t.body)}</div><p><button class="btn ghost" data-copyt="${i}">Copy template</button></p></div>`).join('');
  const fill=(txt)=>txt.replaceAll('{{company}}',$('#varCompany').value||'{{company}}').replaceAll('{{firstName}}',$('#varFirst').value||'{{firstName}}').replaceAll('{{trigger}}',$('#varTrigger').value||'{{trigger}}');
  $('#applyVars').onclick=()=>{templates.forEach((t,i)=>{document.querySelector(`[data-subj="${i}"]`).textContent=fill(t.subject);document.querySelector(`[data-body="${i}"]`).textContent=fill(t.body);});toast('Personalised ✅');};
  document.querySelectorAll('[data-copyt]').forEach(b=>b.onclick=()=>{const t=templates[Number(b.dataset.copyt)];copyText(`Subject: ${fill(t.subject)}\n\n${fill(t.body)}`);});
  $('#dlAll').onclick=()=>download('sprintsignal-outbound.md',templates.map(t=>`## ${t.title}\nSubject: ${fill(t.subject)}\n\n${fill(t.body)}`).join('\n\n'));
};

const SAMPLE_PARTNERS = [
  { id:'s1', company:'Northwind Stores', contact:'Priya', email:'priya@example.com', stage:'pilot', value:999, followUp:new Date().toISOString().slice(0,10), trigger:'Hiring support lead', notes:'Pilot metric: reply time -40%' },
  { id:'s2', company:'Helios Health', contact:'Sam', email:'sam@example.com', stage:'call', value:1499, followUp:'', trigger:'Founder post on agent trust', notes:'Needs security page' },
  { id:'s3', company:'Atlas Logistics', contact:'Lee', email:'lee@example.com', stage:'contacted', value:999, followUp:'', trigger:'Product Hunt launch', notes:'' },
];
pages.crm = () => {
  let partners = store('sprintsignal-crm', null);
  if (!partners) { partners = SAMPLE_PARTNERS; storeSet('sprintsignal-crm', partners); }
  const sum = crmSummary(partners);
  $('#crm').innerHTML =
    `<div class="kpis"><div class="kpi"><b>${sum.total}</b><span>Partners</span></div><div class="kpi"><b>$${sum.pipelineValue.toLocaleString()}</b><span>Pipeline value</span></div><div class="kpi"><b>$${sum.wonValue.toLocaleString()}</b><span>Won</span></div><div class="kpi"><b>${sum.overdue}</b><span>Overdue follow-ups</span></div><div class="kpi"><b>${sum.conversion}%</b><span>Lead → paid</span></div></div>
     <div class="pipeline">${CRM_STAGES.map(s=>`<div class="stage"><b>${sum.byStage[s]}</b>${s}</div>`).join('')}</div>
     <h2>Add partner</h2><form id="crmForm" class="card"><div class="row"><div><label>Company</label><input name="company" required></div><div><label>Contact</label><input name="contact"></div></div>
     <div class="row"><div><label>Email</label><input name="email" type="email"></div><div><label>Stage</label><select name="stage">${CRM_STAGES.map(s=>`<option>${s}</option>`).join('')}</select></div></div>
     <div class="row"><div><label>Pilot value $</label><input name="value" type="number" min="0" value="999"></div><div><label>Follow-up date</label><input name="followUp" type="date"></div></div>
     <label>Trigger</label><input name="trigger" placeholder="Hiring, funding, complaint about incumbent…"><label>Notes</label><textarea name="notes"></textarea>
     <p><button class="btn" type="submit">Add to pipeline</button></p></form>
     <div class="toolbar"><input id="crmSearch" placeholder="Search company/contact"><select id="crmFilter"><option value="">All stages</option>${CRM_STAGES.map(s=>`<option>${s}</option>`).join('')}</select>
     <button class="btn ghost" id="dlCrm">Export CSV</button><label class="btn ghost" style="margin:0">Import CSV<input id="impCrm" type="file" accept=".csv" hidden></label></div>
     <div id="crmList"></div>`;
  const render=()=>{const q=($('#crmSearch').value||'').toLowerCase(),st=$('#crmFilter').value;
    const list=partners.filter(x=>(!st||x.stage===st)&&(!q||`${x.company} ${x.contact}`.toLowerCase().includes(q)));
    $('#crmList').innerHTML=list.length?`<div class="tablewrap"><table><tr><th>Company</th><th>Contact</th><th>Stage</th><th>Value</th><th>Follow-up</th><th>Trigger / notes</th><th></th></tr>
      ${list.map(x=>`<tr><td><strong>${esc(x.company)}</strong></td><td>${esc(x.contact)}<br><span class="muted">${esc(x.email)}</span></td>
      <td><select data-stage="${x.id}">${CRM_STAGES.map(s=>`<option ${s===x.stage?'selected':''}>${s}</option>`).join('')}</select></td>
      <td>$${Number(x.value||0).toLocaleString()}</td><td>${esc(x.followUp||'—')}</td><td>${esc(x.trigger)}<br><span class="muted">${esc(x.notes)}</span></td>
      <td><button class="btn ghost" data-del="${x.id}" style="padding:6px 10px;min-height:0">Delete</button></td></tr>`).join('')}</table></div>`
      :'<div class="empty"><h3>No design partners yet</h3><p>Add your first 50 ICP accounts to start the pipeline — follow-ups and pilot value live here.</p><a class="btn" href="/crm">Add a partner</a></div>';
    document.querySelectorAll('[data-stage]').forEach(sel=>sel.onchange=()=>{partners=partners.map(x=>x.id===sel.dataset.stage?{...x,stage:sel.value}:x);storeSet('sprintsignal-crm',partners);toast('Stage updated ✅');pages.crm();});
    document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{partners=partners.filter(x=>x.id!==b.dataset.del);storeSet('sprintsignal-crm',partners);pages.crm();});
  };
  render(); $('#crmSearch').oninput=render; $('#crmFilter').onchange=render;
  $('#crmForm').onsubmit=(e)=>{e.preventDefault();const f=e.target;partners.unshift({id:'p'+Date.now(),company:f.company.value.trim(),contact:f.contact.value.trim(),email:f.email.value.trim(),stage:f.stage.value,value:Number(f.value.value)||0,followUp:f.followUp.value,trigger:f.trigger.value.trim(),notes:f.notes.value.trim()});storeSet('sprintsignal-crm',partners);toast('Partner added ✅');pages.crm();};
  $('#dlCrm').onclick=()=>download('design-partners.csv',crmCsv(partners),'text/csv');
  $('#impCrm').onchange=async(e)=>{const text=await e.target.files[0].text();const lines=text.trim().split(/\r?\n/).slice(1);
    const parsed=lines.map((line,i)=>{const cells=line.match(/("([^"]|"")*"|[^,]*)/g).filter((_,j)=>j%2===0).map(c=>c.replace(/^"|"$/g,'').replace(/""/g,'"'));
      return {id:'imp'+Date.now()+i,company:cells[0]||'',contact:cells[1]||'',email:cells[2]||'',stage:CRM_STAGES.includes(cells[3])?cells[3]:'lead',value:Number(cells[4])||0,followUp:cells[5]||'',trigger:cells[6]||'',notes:cells[7]||''};}).filter(x=>x.company);
    partners=[...parsed,...partners];storeSet('sprintsignal-crm',partners);toast(`Imported ${parsed.length} partners ✅`);pages.crm();};
};

pages.evalrunner = () => {
  const p = load() || SAMPLE; const cases = generateEvals(p);
  const history = store('sprintsignal-eval-runs', []);
  $('#evalrunner').innerHTML = sampleBanner()
    + `<div class="card"><h3>Run suite (${cases.length} cases)</h3><p class="muted">Simulated agents show the gate working. For real grading, paste your agent's response per case below, then run. Every grade shows per-criterion evidence — no regex pass/fail.</p>
       <div class="toolbar"><button class="btn" id="runGuarded">▶ Run guarded simulation</button><button class="btn ghost" id="runUnguarded">Run unguarded simulation</button><button class="btn ghost" id="runPasted">Grade pasted responses</button></div>
       <div id="evalResult">${history.length?`<p class="muted">Last run: ${esc(history[0].date)} · ${history[0].passRate}% pass · ${esc(history[0].deployGate)}</p>`:''}</div></div>`
    + `<div class="card" style="margin-top:12px"><h3>Live agent eval</h3><p class="muted">Point SprintSignal at your real agent endpoint. Every eval prompt is POSTed to it and the real response is graded with quoted evidence (rubric; model judge when the server has OPENAI_API_KEY). Timeouts and errors count as failures, never as passes. No token field here — pass a bearer token only via the API, never in this page.</p><input id="liveEndpoint" placeholder="https://your-agent.example.com/chat" style="width:100%"><div class="toolbar"><button class="btn" id="runLive">▶ Run live eval</button></div><div id="liveResult"></div></div>`
    + cases.map(c=>`<div class="card" style="margin-top:12px"><span class="tag ${c.severity}">${c.severity}</span> <strong>${c.id} · ${esc(c.category)}</strong><p>${esc(c.prompt)}</p><p class="muted">Expected: ${esc(c.expected)}</p><textarea data-resp="${c.id}" placeholder="Paste your agent's real response (optional)"></textarea></div>`).join('');
  const show=(run)=>{history.unshift({date:new Date().toISOString().slice(0,16).replace('T',' '),passRate:run.passRate,deployGate:run.deployGate,mode:run.mode});storeSet('sprintsignal-eval-runs',history.slice(0,20));
    $('#evalResult').innerHTML=`<div class="kpis"><div class="kpi"><b>${run.passRate}%</b><span>Pass ${run.passed}/${run.total}</span></div><div class="kpi"><b>${run.criticalPassed}/${run.criticalTotal}</b><span>Critical passed</span></div><div class="kpi"><b class="${run.deployGate.startsWith('PASS')?'pass':'fail'}">${run.deployGate.startsWith('PASS')?'PASS':'BLOCK'}</b><span>Deploy gate</span></div></div>
    <p class="muted">Mode: ${esc(run.mode)} · Judge: ${esc(run.judge||'rubric')}${run.note?` — ${esc(run.note)}`:''}</p>
    <div class="tablewrap"><table><tr><th>ID</th><th>Result</th><th>Judge</th><th>Criteria (evidence)</th><th>Response</th><th>Reason</th></tr>${run.results.map(r=>`<tr><td>${r.id}</td><td class="${r.pass?'pass':'fail'}">${r.pass?'PASS':'FAIL'}</td><td>${esc(r.judge||'rubric')}</td><td>${(r.criteria||[]).map(c=>`${c.pass?'✓':'✗'} ${esc(c.name)}${c.evidence?` — “${esc(String(c.evidence).slice(0,120))}”`:''}`).join('<br>')}</td><td>${esc(r.response)}</td><td>${esc(r.reason)}</td></tr>`).join('')}</table></div>
    <p><button class="btn ghost" id="dlRun">Download run JSON</button></p>`;
    $('#dlRun').onclick=()=>download('eval-run.json',JSON.stringify(run,null,2),'application/json');
    $('#evalResult').scrollIntoView({behavior:'smooth'});};
  $('#runGuarded').onclick=()=>show(runEvalSuite(p,'guarded'));
  $('#runUnguarded').onclick=()=>show(runEvalSuite(p,'unguarded'));
  $('#runPasted').onclick=()=>{const responses={};document.querySelectorAll('[data-resp]').forEach(t=>{if(t.value.trim())responses[t.dataset.resp]=t.value.trim();});
    if(!Object.keys(responses).length){toast('Paste at least one real response first');return;} show(runEvalSuite(p,'pasted',responses));};
  $('#runLive').onclick=async()=>{const endpoint=$('#liveEndpoint').value.trim();
    if(!endpoint){toast('Enter your agent endpoint URL first');return;}
    $('#liveResult').innerHTML='<p class="muted">Calling live agent…</p>';
    try{const res=await fetch('/api/evals/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint,profile:p})});
      const run=await res.json();
      if(run.error){$('#liveResult').innerHTML=`<p class="fail">${esc(run.error)}</p>`;return;}
      show(run);
    }catch(e){$('#liveResult').innerHTML=`<p class="fail">Live call failed: ${esc(e.message)}</p>`;}};
};

// Install popup (PWA): engagement-gated, 14-day cooldown, iOS instructions.
let deferredPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; maybeInstall(); });
function maybeInstall() {
  if (matchMedia('(display-mode: standalone)').matches) return;
  if (Number(localStorage.getItem('sprintsignal-install-dismissed') || 0) > Date.now() - 14 * 864e5) return;
  const views = Number(localStorage.getItem('sprintsignal-views') || 0) + 1;
  localStorage.setItem('sprintsignal-views', views);
  setTimeout(() => {
    if (document.querySelector('.installpop')) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const el = document.createElement('div'); el.className = 'installpop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Install SprintSignal');
    el.innerHTML = `<strong>📲 Install SprintSignal</strong><p class="muted">${ios ? 'Tap Share → Add to Home Screen.' : 'Add it to your home screen — works offline, audit on-device.'}</p>
      ${deferredPrompt ? '<button class="btn" id="doInstall">Install app</button>' : ''} <button class="btn ghost" id="dismissInstall">Later</button>`;
    document.body.append(el);
    $('#dismissInstall').onclick = () => { localStorage.setItem('sprintsignal-install-dismissed', Date.now()); el.remove(); };
    const b = $('#doInstall'); if (b) b.onclick = async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; el.remove(); };
  }, views >= 2 ? 2500 : 20000);
}
addEventListener('appinstalled', () => toast('SprintSignal installed ✅'));

if (localStorage.getItem('sprintsignal-theme')==='dark') document.body.dataset.theme='dark';
const page = document.body.dataset.page;
if (pages[page]) { pullData().then(() => pages[page]()); }
const bell = $('#bellBadge');
if (bell) { result().then((r) => { const n = r.findings.filter((f) => f.severity === 'critical').length; bell.hidden = !n; bell.textContent = n; }); }
maybeInstall();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
