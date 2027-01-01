import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PERMISSIONS, UserError } from './office.js';
import { isSessionId, readSession } from './transcripts.js';
import { today } from './wiki.js';

const text = (v, message) => {
  if (typeof v !== 'string' || !v.trim()) throw new UserError(message);
  return v.trim();
};
const GRACE = 3 * 60;

export class Planner {
  constructor({ dataDir, office }) {
    this.office = office;
    this.file = path.join(dataDir, 'planner.json');
    Object.assign(this, { reminders: [], chains: [], schedules: [] });
    try {
      Object.assign(this, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        console.error('Could not read the saved plans:', e.message);
        fs.copyFileSync(this.file, `${this.file}.broken`);
      }
    }
    office.on('report', (id, r) => {
      const mine = this.chains.filter((c) => c.state === 'waiting' && c.from === id);
      if (!mine.length || r.needsInput) return;
      for (const c of mine) Object.assign(c, r.ok ? { state: 'ready', result: r.text } : { state: 'paused', error: 'The session before this step did not finish its work.' });
      this.save();
    });
  }

  save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ reminders: this.reminders, chains: this.chains, schedules: this.schedules }), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    this.office.emit('change');
  }

  view() {
    return { reminders: this.reminders, chains: this.chains.map(({ result, ...c }) => c), schedules: this.schedules };
  }

  drop(list, id) {
    const i = this[list].findIndex((x) => x.id === id);
    if (i < 0) throw new UserError('That was already removed.');
    this[list].splice(i, 1);
    this.save();
  }

  remind({ sessionId, at, note }) {
    if (!isSessionId(sessionId)) throw new UserError('That session could not be found.');
    if (!Number.isFinite(at) || at <= Date.now()) throw new UserError('Choose a time in the future.');
    this.reminders.push({ id: randomUUID(), sessionId, at, note: typeof note === 'string' ? note.trim().slice(0, 500) : '' });
    this.save();
  }

  async chain({ sessionId, steps }) {
    if (!isSessionId(sessionId)) throw new UserError('That session could not be found.');
    if (!Array.isArray(steps) || !steps.length || steps.length > 8) throw new UserError('Add at least one step.');
    const clean = steps.map((s) => {
      if (s.sessionId ? !isSessionId(s.sessionId) : typeof s.cwd !== 'string' || !path.isAbsolute(s.cwd)) throw new UserError('Choose who should do each step.');
      const permission = s.permission || 'usual';
      if (!Object.hasOwn(PERMISSIONS, permission)) throw new UserError('Unknown permission choice.');
      return { ...(s.sessionId ? { sessionId: s.sessionId } : { cwd: s.cwd }), permission, prompt: text(s.prompt, 'Write what each step should do.') };
    });
    if (clean[0].sessionId === sessionId) throw new UserError('Choose a different session for the first step.');
    const w = this.office.snapshot().workers.find((x) => x.id === sessionId);
    const c = { id: randomUUID(), from: sessionId, steps: clean, state: 'waiting', step: 1, total: clean.length };
    if (w?.status !== 'busy') {
      const last = (await readSession(sessionId))?.messages.at(-1);
      if (last?.role !== 'assistant') throw new UserError('This session has no finished answer to pass on yet.');
      Object.assign(c, { state: 'ready', result: last.text });
    }
    this.chains.push(c);
    this.save();
  }

  retry(id) {
    const c = this.chains.find((x) => x.id === id);
    if (!c) throw new UserError('That was already removed.');
    Object.assign(c, { state: c.result ? 'ready' : 'waiting', error: null });
    this.save();
  }

  schedule({ name, prompt, cwd, permission = 'usual', days, time }) {
    if (!Array.isArray(days) || !days.length || !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) throw new UserError('Choose at least one day.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) throw new UserError('Choose a time.');
    if (!Object.hasOwn(PERMISSIONS, permission)) throw new UserError('Unknown permission choice.');
    if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new UserError(`The folder ${cwd || ''} does not exist.`);
    const now = new Date();
    const s = { id: randomUUID(), prompt: text(prompt, 'Write a task first.'), name: '', cwd, permission, days: [...new Set(days)].sort(), time, on: true };
    s.name = typeof name === 'string' && name.trim() ? name.trim().slice(0, 48) : s.prompt.split('\n')[0].slice(0, 48);
    if (this.late(s, now) >= 0) s.lastDay = today(now);
    this.schedules.push(s);
    this.save();
  }

  toggle(id) {
    const s = this.schedules.find((x) => x.id === id);
    if (!s) throw new UserError('That was already removed.');
    s.on = !s.on;
    if (s.on && this.late(s, new Date()) >= 0) s.lastDay = today();
    this.save();
  }

  late(s, now) {
    const [h, m] = s.time.split(':').map(Number);
    return now.getHours() * 60 + now.getMinutes() - h * 60 - m;
  }

  tick(now = new Date()) {
    this.running ||= this.work(now).finally(() => (this.running = null));
    return this.running;
  }

  async work(now) {
    let changed = false;
    for (const r of [...this.reminders]) {
      if (r.at > now.getTime() || !(await this.office.remind(r.sessionId, r.note))) continue;
      this.reminders.splice(this.reminders.indexOf(r), 1);
      changed = true;
    }
    for (const c of this.chains.filter((x) => x.state === 'ready')) {
      const workers = this.office.snapshot().workers, step = c.steps[0];
      const target = workers.find((w) => w.id === step.sessionId);
      if (target && target.status !== 'idle') continue;
      const name = workers.find((w) => w.id === c.from)?.name || 'the previous session';
      try {
        const w = await this.office.assign({ ...step, prompt: `${step.prompt}\n\nThis is the result from "${name}":\n\n${c.result.slice(0, 6000)}` });
        c.steps.shift();
        Object.assign(c, { from: w.id, state: 'waiting', result: null, step: c.step + 1 });
        if (!c.steps.length && this.chains.includes(c)) this.chains.splice(this.chains.indexOf(c), 1);
      } catch (e) {
        Object.assign(c, { state: 'paused', error: e instanceof UserError ? e.message : 'Something went wrong while handing this over.' });
      }
      changed = true;
    }
    for (const s of this.schedules) {
      const late = this.late(s, now);
      if (!s.on || !s.days.includes(now.getDay()) || s.lastDay === today(now) || late < 0 || late > GRACE) continue;
      s.lastDay = today(now);
      changed = true;
      try {
        const w = await this.office.assign({ cwd: s.cwd, permission: s.permission, prompt: s.prompt });
        Object.assign(s, { lastSession: w.id, error: null });
      } catch (e) {
        s.error = e instanceof UserError ? e.message : 'It could not be started.';
      }
    }
    if (changed) this.save();
  }
}
