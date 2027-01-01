import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './office.js';

const STATES = ['todo', 'mine', 'done'];
const COLORS = ['yellow', 'cream', 'coral', 'mint', 'blue'];
const same = (a, b) => {
  const flat = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 250);
  return flat(a) === flat(b);
};

export class Tasks {
  constructor({ dataDir, office }) {
    this.file = path.join(dataDir, 'tasks.json');
    this.office = office;
    this.list = [];
    try {
      this.list = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        console.error('Could not read the saved tasks:', e.message);
        fs.copyFileSync(this.file, `${this.file}.broken`);
      }
    }
    office.on('report', (id, r) => {
      const t = this.list.find((x) => x.status === 'doing' && x.sessionId === id && same(x.prompt || x.text, r.task));
      if (!t) return;
      Object.assign(t, { status: 'todo', answered: r.ok, failed: !r.ok, note: r.text.slice(0, 400) });
      this.save();
    });
  }

  save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.list), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    this.office.emit('change');
  }

  get(id) {
    const t = this.list.find((x) => x.id === id);
    if (!t) throw new UserError('That task is not on the board any more.');
    return t;
  }

  visible() {
    return this.list.filter((t) => t.status !== 'hidden');
  }

  bring(items) {
    const known = new Set(this.list.map((t) => t.ref).filter(Boolean));
    const fresh = items.filter((t) => t.text && !known.has(t.ref));
    for (const { ref, source, text, url, priority, due, detail } of fresh) this.list.push({ id: randomUUID(), text, ref, source, url, priority: priority || null, due: due || null, detail, status: 'todo', createdAt: Date.now() });
    if (fresh.length) this.save();
    return fresh.length;
  }

  link(id) {
    this.get(id).updatedSource = true;
    this.save();
  }

  add({ text, color }) {
    if (typeof text !== 'string' || !text.trim()) throw new UserError('Write a task first.');
    this.list.push({ id: randomUUID(), text: text.trim(), ...(COLORS.includes(color) ? { color } : {}), status: 'todo', createdAt: Date.now() });
    this.save();
  }

  edit(id, { text, color, star }) {
    const t = this.get(id);
    if (text !== undefined && (typeof text !== 'string' || !text.trim())) throw new UserError('A note needs some text.');
    if (color !== undefined && !COLORS.includes(color)) throw new UserError('Unknown colour.');
    if (text !== undefined) t.text = text.trim();
    if (color !== undefined) t.color = color;
    if (star !== undefined) t.star = !!star;
    this.save();
  }

  async start(id, { sessionId, cwd, permission }) {
    const t = this.get(id);
    if (t.status !== 'todo' || t.starting) throw new UserError('That task has already been given to someone.');
    t.starting = true;
    try {
      const w = await this.office.assign({ sessionId, cwd, permission, prompt: t.detail ? `${t.text}\n\n${t.detail}` : t.text });
      Object.assign(t, { status: 'doing', prompt: t.detail ? `${t.text}\n\n${t.detail}` : t.text, sessionId: w.id, who: w.name, mine: false, answered: false, failed: false, note: null });
    } finally {
      delete t.starting;
      this.save();
    }
  }

  move(id, { status }) {
    if (!STATES.includes(status)) throw new UserError('Unknown list.');
    const t = this.get(id);
    Object.assign(t, { status: status === 'mine' ? 'todo' : status, mine: status === 'mine', failed: false, answered: false, note: null, doneAt: status === 'done' ? Date.now() : null });
    this.save();
  }

  remove(id) {
    const t = this.get(id);
    if (t.ref) t.status = 'hidden';
    else this.list.splice(this.list.indexOf(t), 1);
    this.save();
  }
}
