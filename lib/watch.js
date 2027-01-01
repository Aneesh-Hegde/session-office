import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findSession, tail } from './transcripts.js';

const RECENT = 3 * 3600000;
const CHANGES = /\bgit\b[^;&|\n]*\b(switch|checkout|commit|stash|reset|merge|rebase|pull|restore)\b/;
const roots = new Map();

export function repoOf(place) {
  let dir = place;
  const seen = [];
  while (dir && dir !== path.dirname(dir)) {
    if (roots.has(dir)) break;
    seen.push(dir);
    if (fs.existsSync(path.join(dir, '.git'))) {
      roots.set(dir, dir);
      break;
    }
    dir = path.dirname(dir);
  }
  const root = roots.get(dir) || null;
  for (const d of seen) roots.set(d, root);
  return root;
}

export function study(rows, now = Date.now()) {
  const edits = [], commands = new Map(), failed = new Map();
  let promptAt = 0, lastAt = 0;
  for (const r of rows) {
    if (r.isSidechain || (r.type !== 'user' && r.type !== 'assistant')) continue;
    const at = Date.parse(r.timestamp) || 0;
    lastAt = Math.max(lastAt, at);
    const blocks = Array.isArray(r.message?.content) ? r.message.content : [{ type: 'text' }];
    if (r.type === 'user' && !r.isMeta && blocks.some((b) => b.type === 'text')) {
      promptAt = at;
      failed.clear();
    }
    for (const b of blocks) {
      if (b.type === 'tool_result' && commands.has(b.tool_use_id)) {
        const c = commands.get(b.tool_use_id);
        if (b.is_error) failed.set(c, (failed.get(c) || 0) + 1);
        else failed.delete(c);
      }
      if (b.type !== 'tool_use') continue;
      const file = /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name) && (b.input?.file_path || b.input?.notebook_path);
      if (file && now - at < RECENT) edits.push({ file, at });
      if (b.name === 'Bash' && b.input?.command) {
        commands.set(b.id, b.input.command);
        if (now - at < RECENT && CHANGES.test(b.input.command)) {
          const to = /\bcd\s+["']?([^\s"'&;|]+)/.exec(b.input.command)?.[1] || /\bgit\s+-C\s+["']?([^\s"'&;|]+)/.exec(b.input.command)?.[1];
          const dir = to ? path.resolve(r.cwd || '/', to.replace(/^~(?=\/|$)/, os.homedir())) : r.cwd;
          if (dir) edits.push({ dir, at });
        }
      }
    }
  }
  return { edits, promptAt, lastAt, repeats: Math.max(0, ...failed.values()) };
}

export function clashesOf(studies, now = Date.now()) {
  const repos = new Map();
  for (const [id, s] of studies) {
    for (const e of s.edits) {
      if (now - e.at > RECENT) continue;
      const root = repoOf(e.dir || path.dirname(e.file));
      if (!root) continue;
      if (!repos.has(root)) repos.set(root, new Map());
      const by = repos.get(root);
      if (!by.has(id)) by.set(id, new Set());
      if (e.file) by.get(id).add(path.relative(root, e.file));
    }
  }
  return [...repos].filter(([, by]) => by.size > 1).map(([root, by]) => {
    const count = new Map();
    for (const files of by.values()) for (const f of files) count.set(f, (count.get(f) || 0) + 1);
    return { root, repo: path.basename(root), sessions: [...by.keys()], files: [...count].filter(([, n]) => n > 1).map(([f]) => f).slice(0, 5) };
  });
}

export function alertOf(w, s, now = Date.now()) {
  if (w.status !== 'busy' || !s) return null;
  const mins = (ms) => Math.floor((now - ms) / 300000) * 5;
  const span = (n) => (n < 120 ? `${n} min` : n < 2880 ? `${Math.floor(n / 60)} hours` : `${Math.floor(n / 1440)} days`);
  if (s.repeats >= 3) return { kind: 'repeat', text: `Same command failed ${s.repeats} times` };
  if (s.lastAt && mins(s.lastAt) >= 10) return { kind: 'quiet', text: `No progress for ${span(mins(s.lastAt))}` };
  if (s.promptAt && mins(s.promptAt) >= 30) return { kind: 'long', text: `Working for ${span(mins(s.promptAt))}` };
  return null;
}

export class Watch {
  constructor({ office }) {
    this.office = office;
    this.studies = new Map();
    this.known = new Map();
    this.alerts = {};
    this.clashes = [];
  }

  async scan() {
    const workers = this.office.snapshot().workers.filter((w) => w.pid || w.status === 'busy');
    for (const id of this.studies.keys()) if (!workers.some((w) => w.id === id)) this.studies.delete(id);
    for (const w of workers) {
      let k = this.known.get(w.id);
      if (!k) {
        const s = await findSession(w.id);
        if (!s) continue;
        this.known.set(w.id, (k = { file: s.file, size: -1 }));
      }
      const stat = fs.statSync(k.file, { throwIfNoEntry: false });
      if (!stat) this.known.delete(w.id);
      else if (stat.size !== k.size) {
        k.size = stat.size;
        this.studies.set(w.id, study(await tail(k.file, stat.size, 2097152)));
      }
    }
    const alerts = {};
    for (const w of workers) {
      const a = alertOf(w, this.studies.get(w.id));
      if (a) alerts[w.id] = a;
    }
    const clashes = clashesOf(this.studies);
    const changed = JSON.stringify([alerts, clashes]) !== JSON.stringify([this.alerts, this.clashes]);
    Object.assign(this, { alerts, clashes });
    if (changed) this.office.emit('change');
  }
}
