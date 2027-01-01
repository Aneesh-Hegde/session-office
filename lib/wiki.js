import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './office.js';

export const today = (d = new Date()) => d.toLocaleDateString('sv');
const field = (head, name) => head.match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))?.[1].replace(/^["']|["']$/g, '').trim() || null;
const head = (text) => /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] || '';

export class Wiki {
  constructor(dir) {
    this.dir = dir;
  }

  tasks() {
    const dir = path.join(this.dir, 'tasks');
    if (!fs.existsSync(dir)) throw new UserError(`No wiki was found at ${this.dir}.`);
    return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
      const file = path.join(dir, f), text = fs.readFileSync(file, 'utf8'), h = head(text);
      return { ref: `wiki:${f.slice(0, -3)}`, source: 'Wiki', status: field(h, 'status'), priority: field(h, 'priority'), due: field(h, 'due'), text: /^# (.+)$/m.exec(text)?.[1] || f.slice(0, -3), url: `obsidian://open?path=${encodeURIComponent(file)}`, detail: `The details are in ${file}` };
    }).filter((t) => t.status !== 'done');
  }

  finish(ref) {
    const slug = /^wiki:([\w-]+)$/.exec(ref || '')?.[1];
    const file = slug && path.join(this.dir, 'tasks', `${slug}.md`);
    if (!file || !fs.existsSync(file)) throw new UserError('That wiki page is gone. It may already be archived.');
    const text = fs.readFileSync(file, 'utf8'), h = head(text);
    if (!/^status:/m.test(h)) throw new UserError('That wiki page has no status to change.');
    const next = h.replace(/^status:.*$/m, 'status: done').replace(/^updated:.*$/m, `updated: ${today()}`);
    fs.writeFileSync(file, text.replace(h, () => next));
    this.log(`file | [[${slug}]] marked done from the office`);
  }

  log(line) {
    const file = path.join(this.dir, 'log.md');
    if (fs.existsSync(file)) fs.appendFileSync(file, `\n## [${today()}] ${line}\n`);
  }

  saveDay(text) {
    if (typeof text !== 'string' || !text.trim()) throw new UserError('Write the summary first.');
    const dir = path.join(this.dir, 'notes'), name = `daily-${today()}`, file = path.join(dir, `${name}.md`);
    if (!fs.existsSync(dir)) throw new UserError(`No wiki was found at ${this.dir}.`);
    const fresh = !fs.existsSync(file);
    fs.writeFileSync(file, `---\ntype: note\ncreated: ${today()}\nupdated: ${today()}\ntags: [daily]\n---\n\n# ${today()}\n\n${text.trim()}\n`);
    if (fresh) this.log(`file | Daily wrap-up [[${name}]]`);
    return { url: `obsidian://open?path=${encodeURIComponent(file)}` };
  }

  lastBrief() {
    try {
      const dir = path.join(this.dir, 'briefs');
      const name = fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.md$/.test(f)).sort().at(-1);
      if (!name) return null;
      const file = path.join(dir, name), date = name.slice(0, -3);
      const note = fs.statSync(file).mtimeMs, page = fs.statSync(path.join(dir, `${date}.html`), { throwIfNoEntry: false })?.mtimeMs;
      if (this.read?.file !== file || this.read.note !== note) this.read = { file, note, ...summed(parseBrief(fs.readFileSync(file, 'utf8'))) };
      return { date, isToday: date === today(), headline: this.read.headline, storm: this.read.storm, page: !!page, at: Math.round(Math.max(note, page || 0)) };
    } catch {
      return null;
    }
  }

  lastChecked() {
    const last = this.lastBrief();
    if (!last) return null;
    const file = path.join(this.dir, 'briefs', `${last.date}.md`), { birthtimeMs, mtimeMs } = fs.statSync(file);
    const written = Math.round(Math.min(birthtimeMs || mtimeMs, mtimeMs));
    const [, hour, minute] = /^Window:.*?since (\d\d):(\d\d) IST/m.exec(fs.readFileSync(file, 'utf8')) || [];
    if (!hour) return written;
    let ran = Date.parse(`${last.date}T${hour}:${minute}:00+05:30`);
    if (ran > written) ran -= 86400000;
    return written - ran < 3 * 3600000 ? ran : written;
  }

  brief() {
    const last = this.lastBrief();
    if (!last) return null;
    const file = path.join(this.dir, 'briefs', `${last.date}.md`), text = fs.readFileSync(file, 'utf8');
    return { ...parseBrief(text), ...last, text: text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^> ?/gm, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1'), url: `obsidian://open?path=${encodeURIComponent(file)}` };
  }

  frontPage(date) {
    const file = /^\d{4}-\d\d-\d\d$/.test(date || '') && path.join(this.dir, 'briefs', `${date}.html`);
    if (!file || !fs.existsSync(file)) return null;
    return fs.readFileSync(file, 'utf8').replace(/<head>/i, '<head><base target="_blank">');
  }
}

const summed = ({ headline, issues }) => ({ headline, storm: issues.filter((i) => i.severity === 'S1' && /new|rising/i.test(i.status)).length });
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
const plain = (s = '') => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').trim();

export function parseBrief(text) {
  const part = text.split(/^## /m).find((p) => p.startsWith('Inventory')) || '';
  const [top, , ...rows] = part.split('\n').filter((l) => l.startsWith('|')).map(cells);
  const at = (re) => (top || []).findIndex((c) => re.test(c));
  const col = { issue: at(/^issue/i), service: at(/^service/i), count: at(/^count/i), users: at(/^users/i), severity: at(/^sev/i), status: at(/^status/i), link: at(/^link/i) };
  return {
    headline: plain(/\*\*Headline:\*\*\s*(.+)/.exec(text)?.[1]),
    issues: rows.map((r) => ({ issue: plain(r[col.issue]), service: plain(r[col.service]), count: plain(r[col.count]), users: plain(r[col.users]), severity: plain(r[col.severity]).slice(0, 2), status: plain(r[col.status]), url: /\((https:\/\/[^)\s]+)\)/.exec(r[col.link] || '')?.[1] || null })).filter((r) => r.issue && /^S\d$/.test(r.severity)),
  };
}
