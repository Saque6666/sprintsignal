// SprintSignal v3.0 — server-side user data document.
// One JSON document per deployment (single-founder v3 scope): the
// server is the source of truth for profile, audits, sprint progress,
// CRM partners, citation log, eval runs and activity log. Persistence
// is injected ({ load, save }) so the server can back it with Vercel
// Blob (primary) + local file (dev) + memory fallback. This module
// never touches the filesystem or the network itself.
//
// Honest limits: last-write-wins on one document — concurrent edits
// from two devices can overwrite each other. Lists are capped on save
// so a Blob PUT stays a cheap full-document rewrite.
export const DATA_VERSION = 3;

export const DATA_KEYS = ['profile', 'audits', 'sprintProgress', 'partners', 'citationLog', 'evalRuns', 'activityLog'];

const CAPS = { audits: 100, partners: 500, citationLog: 500, evalRuns: 100, activityLog: 200 };

export function emptyData() {
  return {
    version: DATA_VERSION,
    profile: null,
    audits: [],
    sprintProgress: {},
    partners: [],
    citationLog: [],
    evalRuns: [],
    activityLog: [],
  };
}

function asArray(v) { return Array.isArray(v) ? v : []; }
function asObject(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

/** Normalise an unknown document into the v3 shape (unknown keys dropped, lists capped). */
export function sanitizeData(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  const out = emptyData();
  out.profile = d.profile && typeof d.profile === 'object' && !Array.isArray(d.profile) ? d.profile : null;
  out.audits = asArray(d.audits).slice(-CAPS.audits);
  out.sprintProgress = asObject(d.sprintProgress);
  out.partners = asArray(d.partners).slice(-CAPS.partners);
  out.citationLog = asArray(d.citationLog).slice(-CAPS.citationLog);
  out.evalRuns = asArray(d.evalRuns).slice(-CAPS.evalRuns);
  out.activityLog = asArray(d.activityLog).slice(-CAPS.activityLog);
  return out;
}

export class DataStore {
  constructor({ load, save } = {}) {
    this._load = load || (async () => null);
    this._save = save || (async () => {});
    this._dataPromise = null;
  }

  async _data() {
    if (!this._dataPromise) {
      this._dataPromise = this._load()
        .then((d) => sanitizeData(d))
        .catch(() => emptyData());
    }
    return this._dataPromise;
  }

  /** Current document (sanitised). Does not persist. */
  async get() {
    return this._data();
  }

  /**
   * Replace the whole document with `doc` (unknown keys dropped,
   * lists capped), persist it, and return the stored document.
   * Throws on a non-object document.
   */
  async replace(doc) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      throw new Error('data document must be a JSON object');
    }
    const clean = sanitizeData(doc);
    this._dataPromise = Promise.resolve(clean);
    try { await this._save(clean); } catch { /* memory fallback already holds it */ }
    return clean;
  }
}
