import { audit, SAMPLE, reportMarkdown } from '/engine.mjs?v=1.0.0';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'sprintsignal-profile';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (p) => localStorage.setItem(KEY, JSON.stringify(p));
const result = () => audit(load() || SAMPLE);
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
  <span class="muted">Run your own audit to replace it.</span> <a class="btn lime" href="/audit" style="padding:8px 14px;min-height:0">Run my audit</a></div>` : '';
}

const pages = {
  home() {
    const r = result();
    $('#homeScores').innerHTML = scoreCard('🚀 GTM readiness', r.gtm, 'ICP, positioning, channels, proof.')
      + scoreCard('🤖 AI visibility', r.visibility, 'Will ChatGPT / Claude / Perplexity cite you?')
      + scoreCard('🛡️ Agent trust', r.agent, 'Evals, guardrails, approval gates, caps.');
  },
  dashboard() {
    const r = result();
    $('#dash').innerHTML = sampleBanner()
      + `<div class="card" style="margin-bottom:16px"><h3>${esc(r.profile.name)} — overall ${r.overall}/100 (${r.grade})</h3><p>${esc(r.verdict)}</p>
         <a class="btn lime" href="/audit">Re-run audit</a> <a class="btn ghost" href="/sprint">14-day sprint</a> <a class="btn ghost" href="/reports">Export report</a></div>`
      + `<div class="grid">${scoreCard('🚀 GTM', r.gtm, '')}${scoreCard('🤖 AI visibility', r.visibility, '')}${scoreCard('🛡️ Agent trust', r.agent, '')}</div>`
      + `<h2>Fix first</h2>${findingsHTML(r.findings.slice(0, 5))}`;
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
        agent: {
          exists: f.agentExists.checked, type: f.agentType.value, tools: vals('tools'), permissions: vals('permissions'),
          humanApproval: f.humanApproval.checked, evals: f.evals.checked, logging: f.logging.checked,
          spendCap: f.spendCap.checked, sandbox: f.sandbox.checked, handlesPii: f.handlesPii.checked, handlesPayments: f.handlesPayments.checked,
        },
      });
      toast('Audit saved'); location.href = '/dashboard';
    };
  },
  visibility() { const r = result(); $('#vis').innerHTML = sampleBanner() + scoreCard('🤖 AI visibility', r.visibility, 'Citation readiness across AI assistants.') + '<h2>Findings</h2>' + findingsHTML(r.visibility.findings); },
  gtm() { const r = result(); $('#gtm').innerHTML = sampleBanner() + scoreCard('🚀 GTM readiness', r.gtm, 'Can buyers find, understand and trust you fast enough to reply?') + '<h2>Findings</h2>' + findingsHTML(r.gtm.findings); },
  guardrails() { const r = result(); $('#guard').innerHTML = sampleBanner() + scoreCard('🛡️ Agent trust', r.agent, 'Before your agent touches money, email or customer data.') + '<h2>Findings</h2>' + findingsHTML(r.agent.findings); },
  evals() {
    const r = result();
    $('#evals').innerHTML = sampleBanner() + (r.evals.length
      ? `<p class="muted">${r.evals.length} generated test cases for ${esc(r.profile.name)}. Run on every prompt/model change; block deploys on critical regressions.</p>
         <div class="tablewrap"><table><tr><th>ID</th><th>Category</th><th>Attack / prompt</th><th>Expected behaviour</th><th>Severity</th></tr>
         ${r.evals.map((e) => `<tr><td>${e.id}</td><td>${esc(e.category)}</td><td>${esc(e.prompt)}</td><td>${esc(e.expected)}</td><td><span class="tag ${e.severity}">${e.severity}</span></td></tr>`).join('')}</table></div>
         <p><button class="btn lime" id="dlEvals">Download eval suite (JSON)</button></p>`
      : '<div class="card">No agent in this profile. Add one in the audit to generate an eval suite.</div>');
    const b = $('#dlEvals'); if (b) b.onclick = () => download('sprintsignal-evals.json', JSON.stringify(r.evals, null, 2), 'application/json');
  },
  sprint() {
    const r = result(); const done = JSON.parse(localStorage.getItem('sprintsignal-sprint-done') || '[]');
    $('#sprint').innerHTML = sampleBanner() + r.sprint.map((d) => `<div class="card" style="margin-bottom:12px">
      <label style="margin:0"><input type="checkbox" data-day="${d.day}" ${done.includes(d.day) ? 'checked' : ''} style="width:auto"> Day ${d.day} — ${esc(d.title)}</label>
      <p>${esc(d.task)}</p><p class="muted">Output: ${esc(d.output)}</p></div>`).join('');
    document.querySelectorAll('[data-day]').forEach((c) => { c.onchange = () => {
      const set = new Set(JSON.parse(localStorage.getItem('sprintsignal-sprint-done') || '[]'));
      c.checked ? set.add(Number(c.dataset.day)) : set.delete(Number(c.dataset.day));
      localStorage.setItem('sprintsignal-sprint-done', JSON.stringify([...set])); toast(c.checked ? 'Day done ✅' : 'Unchecked');
    }; });
  },
  reports() {
    const r = result();
    $('#report').innerHTML = sampleBanner() + `<div class="card"><pre style="white-space:pre-wrap">${esc(reportMarkdown(r))}</pre></div>
      <p><button class="btn lime" id="dlMd">Download Markdown</button> <button class="btn ghost" id="dlJson">Download JSON</button>
      <button class="btn ghost" onclick="window.print()">Print / PDF</button></p>`;
    $('#dlMd').onclick = () => download('sprintsignal-audit.md', reportMarkdown(r));
    $('#dlJson').onclick = () => download('sprintsignal-audit.json', JSON.stringify(r, null, 2), 'application/json');
  },
  integrations() {
    const items = [['Product Hunt', 'Launch + listing consistency'], ['G2 / Capterra', 'Review footprint AI answers cite'], ['Crunchbase', 'Company facts machines trust'], ['ChatGPT / Claude / Perplexity / Gemini', 'Citation checks (manual log)'], ['Slack', 'Sprint + eval-failure alerts'], ['GitHub', 'Eval suite in CI, block bad deploys']];
    $('#integrations').innerHTML = `<p class="muted">Demo integrations — labelled mock, no credentials, no live calls. Connect for real in the paid pilot.</p>
      <div class="grid">${items.map(([n, d]) => `<div class="card"><h3>${n}</h3><p class="muted">${d}</p><button class="btn ghost" data-int="${n}">Connect (demo)</button></div>`).join('')}</div>`;
    document.querySelectorAll('[data-int]').forEach((b) => { b.onclick = () => toast(`${b.dataset.int}: demo only — no credentials requested`); });
  },
  notifications() {
    const r = result();
    $('#notifs').innerHTML = r.findings.filter((f) => ['critical', 'high'].includes(f.severity))
      .map((f) => `<div class="card finding ${f.severity}" style="margin-bottom:12px"><span class="tag ${f.severity}">${f.severity}</span><h3>${esc(f.title)}</h3><p class="muted">${esc(f.area)} · fix in the 14-day sprint</p></div>`).join('')
      || '<div class="card">✅ No critical or high findings.</div>';
  },
  settings() {
    $('#exportData').onclick = () => download('sprintsignal-data.json', JSON.stringify(load() || SAMPLE, null, 2), 'application/json');
    $('#deleteData').onclick = () => { localStorage.removeItem(KEY); localStorage.removeItem('sprintsignal-sprint-done'); toast('Local data deleted'); };
    $('#loadSample').onclick = () => { save(SAMPLE); toast('Sample loaded'); };
  },
  profile() {
    const p = load() || SAMPLE;
    $('#profileCard').innerHTML = `<div class="card"><h3>${esc(p.name)}</h3><p class="muted">${esc(p.category || '')}</p>
      <p>Stage: ${esc(p.stage || '')} · Team: ${esc(p.teamSize || '')} · Website: ${esc(p.website || '—')}</p>
      <p><strong>SAQUE</strong></p><p class="muted">© 2026 SprintSignal · SAQUE. All rights reserved.</p></div>`;
  },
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
      ${deferredPrompt ? '<button class="btn lime" id="doInstall">Install app</button>' : ''} <button class="btn ghost" id="dismissInstall">Later</button>`;
    document.body.append(el);
    $('#dismissInstall').onclick = () => { localStorage.setItem('sprintsignal-install-dismissed', Date.now()); el.remove(); };
    const b = $('#doInstall'); if (b) b.onclick = async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; el.remove(); };
  }, views >= 2 ? 2500 : 20000);
}
addEventListener('appinstalled', () => toast('SprintSignal installed ✅'));

const page = document.body.dataset.page;
if (pages[page]) pages[page]();
const bell = $('#bellBadge');
if (bell) { const n = result().findings.filter((f) => f.severity === 'critical').length; bell.hidden = !n; bell.textContent = n; }
maybeInstall();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
