import { spawn, execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { commandIn, Commands, helpers } from './commands.js';
import { SYSTEM } from './system.js';
import { closeTab, focusTab, pressKey, typeInto } from './terminal.js';
import { describeTool, findSession, readOutput, readSession } from './transcripts.js';

export const PERMISSIONS = { usual: [], plan: ['--permission-mode', 'plan'], edits: ['--permission-mode', 'acceptEdits'], auto: ['--permission-mode', 'auto'] };
const LOG_LIMIT = 500;
const NOT_SHOWN = `The office cannot reach the tab of this session. ${SYSTEM === 'mac' ? 'Open it in Ghostty, or start Claude inside tmux' : 'Start Claude inside tmux'}, then try again.`;
export const NOT_SIMPLE = /^(AskUserQuestion|ExitPlanMode|EnterPlanMode|Agent|Task|Workflow)$/;

const LIB = path.dirname(fileURLToPath(import.meta.url));
const SOURCES = [path.join(LIB, '..', 'server.js'), ...fs.readdirSync(LIB).map((f) => path.join(LIB, f))];

export class UserError extends Error {}

export function childEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k === 'CLAUDECODE' || /^CLAUDE_CODE_(SESSION|ENTRYPOINT|SSE|CHILD)/.test(k)) delete env[k];
  return env;
}

export function onePerSession(list) {
  const best = new Map();
  for (const a of list) {
    const had = best.get(a.sessionId);
    if (!had || (!had.pid && a.pid) || (!!had.pid === !!a.pid && had.kind === 'background')) best.set(a.sessionId, a);
  }
  return list.filter((a) => !a.sessionId || best.get(a.sessionId) === a);
}

const withPictures = (text, pictures) => `${JSON.stringify({ type: 'user', message: { role: 'user', content: [
  ...pictures.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: fs.readFileSync(p.file, 'base64') } })), { type: 'text', text },
] } })}\n`;

const stillGone = (left, w) => left.pid === (w.pid ?? null) && (w.status === 'idle' || w.status === left.status);

export class Office extends EventEmitter {
  constructor({ dataDir, bin = 'claude', pollMs = 2000, type = typeInto, press = pressKey, focus = focusTab, shut = closeTab, confirmMs = 8000 }) {
    super();
    this.bin = bin;
    this.pollMs = pollMs;
    this.type = type;
    this.press = press;
    this.focus = focus;
    this.shut = shut;
    this.openedAt = Date.now();
    this.confirmMs = confirmMs;
    this.typed = new Map();
    this.commands = new Commands({ bin, env: childEnv });
    this.dataDir = dataDir;
    this.rosterFile = path.join(dataDir, 'roster.json');
    this.logFile = path.join(dataDir, 'log.jsonl');
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.staff = new Map();
    this.live = new Map();
    this.reports = new Map();
    this.jobs = new Map();
    this.gone = new Map();
    this.pollError = null;
    this.load();
  }

  load() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.rosterFile, 'utf8'));
      const copies = new Set(saved.staff.filter((w) => w.from).map((w) => w.id));
      for (const w of saved.staff) {
        if (copies.has(w.id)) continue;
        if (w.status === 'busy') {
          w.status = 'idle';
          this.reports.set(w.id, { ok: false, task: w.task, text: 'The office closed before this was finished. Give the task again to continue.', at: Date.now() });
        }
        this.staff.set(w.id, w);
      }
      this.gone = new Map((saved.gone || []).map(([id, g]) => [id, typeof g === 'number' ? { pid: g, status: 'idle' } : g]));
      for (const [id, r] of saved.reports) if (!copies.has(id) && !this.reports.has(id)) this.reports.set(id, r);
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Could not read the saved roster:', e.message);
    }
  }

  save() {
    const data = JSON.stringify({ staff: [...this.staff.values()], reports: [...this.reports], gone: [...this.gone] });
    if (data === this.saved) return;
    const tmp = `${this.rosterFile}.tmp`;
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, this.rosterFile);
    this.saved = data;
  }

  changed() {
    this.save();
    this.emit('change');
  }

  async start() {
    const loop = async () => {
      await this.poll();
      if (!this.stopped) this.timer = setTimeout(loop, this.pollMs);
    };
    await loop();
  }

  agents() {
    return new Promise((resolve, reject) =>
      execFile(this.bin, ['agents', '--json', '--all'], { timeout: 10000, maxBuffer: 1 << 24, env: childEnv() }, (err, out) => {
        if (err) return reject(err);
        try {
          resolve(onePerSession(JSON.parse(out)).filter((a) => !helpers.has(a.pid)));
        } catch (e) {
          reject(e);
        }
      }),
    );
  }

  async poll() {
    let list;
    try {
      list = await this.agents();
      this.pollError = null;
    } catch (e) {
      this.pollError = e.code === 'ENOENT' ? 'The claude command was not found on your PATH.' : 'Could not list running sessions.';
      this.emit('change');
      return;
    }
    this.stale = SOURCES.some((f) => (fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0) > this.openedAt);
    const next = new Map();
    for (const a of list) {
      if (!a.sessionId || this.jobs.has(a.sessionId) || (!a.pid && a.state !== 'blocked' && a.state !== 'working')) continue;
      const prev = this.live.get(a.sessionId);
      const status = a.status === 'busy' || (!a.status && a.state === 'working') ? 'busy' : a.state === 'blocked' || a.status === 'waiting' ? 'waiting' : 'idle';
      const w = {
        id: a.sessionId, name: a.name || path.basename(a.cwd), cwd: a.cwd, status, startedAt: a.startedAt,
        pid: a.pid, source: a.kind === 'background' ? 'background' : 'terminal', task: prev?.task || null, activity: null, waitingFor: a.waitingFor || (a.status === 'waiting' ? 'input needed' : null),
      };
      if (this.gone.has(w.id) && !stillGone(this.gone.get(w.id), w)) this.gone.delete(w.id);
      if (status === 'busy') {
        const s = await readSession(w.id, 262144).catch(() => null);
        w.task = s?.lastPrompt || w.task;
        w.activity = s?.activity || 'Thinking';
        this.reports.delete(w.id);
        if (Date.now() - (this.typed.get(w.id)?.at || 0) > 1000) this.typed.delete(w.id);
      } else if (prev?.status === 'busy' || (this.typed.has(w.id) && !this.typed.get(w.id).command)) {
        const s = await readSession(w.id).catch(() => null);
        const last = s?.messages.at(-1);
        const typed = this.typed.get(w.id);
        if (typed && Date.now() - typed.at < 15000 && !(last?.role === 'assistant' && last.at >= typed.at)) {
          next.set(w.id, { ...w, status: 'busy', task: typed.prompt, activity: 'Getting started' });
          continue;
        }
        this.typed.delete(w.id);
        const command = s?.local.findLast((l) => l.kind === 'command');
        const text = command?.at > (last?.at || 0) ? `${command.text.split(' ')[0]} is done.` : last?.role === 'assistant' ? last.text : 'Stopped without a written answer.';
        this.report(w, { ok: status !== 'waiting', needsInput: status === 'waiting', task: s?.lastPrompt || prev.task, text });
      }
      next.set(w.id, w);
    }
    this.live = next;
    for (const id of this.gone.keys()) if (!next.has(id)) this.gone.delete(id);
    for (const id of this.reports.keys()) if (!this.live.has(id) && !this.staff.has(id)) this.reports.delete(id);
    this.changed();
  }

  report(w, r) {
    const entry = { ...r, at: Date.now() };
    this.reports.set(w.id, entry);
    fs.appendFileSync(this.logFile, JSON.stringify({ sessionId: w.id, name: w.name, cwd: w.cwd, source: w.source, ...entry }) + '\n', { mode: 0o600 });
    this.emit('report', w.id, entry);
  }

  snapshot() {
    const merged = new Map([...this.live, ...this.staff]);
    for (const [id, l] of this.live) {
      const s = this.staff.get(id);
      if (s && !this.jobs.has(id)) merged.set(id, l);
    }
    const workers = [...merged.values()].filter((w) => !this.gone.has(w.id)).map((w) => ({ ...w, report: this.reports.get(w.id) || null }));
    return { workers: workers.sort((a, b) => a.startedAt - b.startedAt), error: this.pollError, stale: !!this.stale };
  }

  log() {
    try {
      return fs.readFileSync(this.logFile, 'utf8').trim().split('\n').filter(Boolean).slice(-LOG_LIMIT).map((l) => JSON.parse(l)).reverse();
    } catch {
      return [];
    }
  }

  async deliver(w, prompt, pictures) {
    if (!w.pid) throw new UserError('This session is not open in a terminal.');
    if (this.typed.has(w.id)) throw new UserError('The last message is still being delivered.');
    const queued = w.status === 'busy';
    const at = Date.now(), command = commandIn(prompt);
    this.typed.set(w.id, { at, prompt, command });
    try {
      const { current, target } = await this.locate(w.id);
      if (current.status === 'waiting') throw new UserError('This session is waiting for an answer. Answer that first.');
      const answer = await this.type(target, prompt, pictures.map((p) => p.file)).catch((e) => {
        throw new UserError(`Could not type into the terminal. ${e.message}`);
      });
      if (answer !== 'ok') throw new UserError(NOT_SHOWN);
      const typedAt = Date.now();
      if (command && !queued) {
        const end = await this.ran(w, command, at);
        if (end !== 'busy') {
          this.typed.delete(w.id);
          this.poll();
          return { ...w, command: end };
        }
      }
      while (!queued && !(await this.accepted(w.id, at))) {
        if (Date.now() - typedAt > this.confirmMs) throw new UserError('The task was typed into the terminal but did not start. Check that tab: there may be a question or unsent text there.');
        await new Promise((r) => setTimeout(r, 300));
      }
    } catch (e) {
      this.typed.delete(w.id);
      throw e;
    }
    if (queued || command) this.typed.delete(w.id);
    if (queued) return { ...w, queued };
    const busy = { ...w, status: 'busy', task: prompt, activity: 'Getting started' };
    this.live.set(w.id, busy);
    this.reports.delete(w.id);
    this.changed();
    return busy;
  }

  async locate(id) {
    const agents = await this.agents();
    const current = agents.find((a) => a.sessionId === id);
    if (!current?.pid) throw new UserError('This session was just closed.');
    const otherPids = agents.filter((a) => a.kind !== 'background').map((a) => a.pid);
    return { current, target: { pid: current.pid, name: current.name, background: current.kind === 'background', otherPids } };
  }

  async useTab(action) {
    const answer = await action().catch((e) => {
      throw new UserError(e.message);
    });
    if (answer !== 'ok') throw new UserError(NOT_SHOWN);
  }

  async show(id) {
    const { target } = await this.locate(id);
    await this.useTab(() => this.focus(target));
  }

  async answer(id, { toolId, choice }) {
    const { current, target } = await this.locate(id);
    const o = await readOutput(id);
    const tool = o?.entries.findLast((e) => e.kind === 'call' && e.id === toolId);
    if (current.status !== 'waiting' || !tool || o.pending.length !== 1 || o.pending[0] !== toolId) throw new UserError('That question is no longer open.');
    const key = { yes: 'digit1', no: 'escape' }[choice];
    if (!key || current.waitingFor !== 'permission prompt' || NOT_SIMPLE.test(tool.name)) throw new UserError('Answer this one in its terminal tab.');
    await this.useTab(() => this.press(target, key));
  }

  async ran(w, name, since) {
    const until = Date.now() + this.confirmMs;
    while (Date.now() < until) {
      const agents = await this.agents().catch(() => null), now = agents?.find((a) => a.sessionId === w.id);
      if (now?.status === 'busy') return 'busy';
      if (now?.status === 'waiting') return 'tab';
      if (agents && !now) return agents.some((a) => a.pid === w.pid) ? 'moved' : 'closed';
      const s = await readSession(w.id, 1048576).catch(() => null), rows = s?.local.filter((l) => l.at >= since) || [];
      if (rows.some((l) => l.unknown)) throw new UserError(`Claude Code does not know /${name}.`);
      if (rows.length || s?.messages.some((m) => m.role === 'user' && m.at >= since)) return 'done';
      await new Promise((r) => setTimeout(r, 300));
    }
    return 'quiet';
  }

  async commandsFor(id) {
    const cwd = (this.live.get(id) || this.staff.get(id))?.cwd || (await findSession(id))?.summary.cwd;
    if (!cwd || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new UserError('The folder of this session is gone.');
    const list = await this.commands.in(cwd).catch((e) => {
      throw new UserError(e.message);
    });
    return this.live.get(id)?.pid ? list : list.filter((c) => !c.tab);
  }

  async accepted(id, since) {
    const s = await readSession(id, 4194304).catch(() => null);
    if (s?.messages.some((m) => m.role === 'user' && m.at >= since)) return true;
    return (await this.agents().catch(() => [])).find((a) => a.sessionId === id)?.status === 'busy';
  }

  async assign({ sessionId, prompt, cwd, permission = 'usual', pictures = [] }) {
    prompt = (typeof prompt === 'string' && prompt.trim()) || (pictures.length ? `Look at ${pictures.length === 1 ? 'this picture' : 'these pictures'}.` : '');
    if (!prompt) throw new UserError('Write a task first.');
    if (!Object.hasOwn(PERMISSIONS, permission)) throw new UserError('Unknown permission choice.');
    this.gone.delete(sessionId);
    if (sessionId && !this.jobs.has(sessionId) && this.live.get(sessionId)?.pid) return this.deliver(this.live.get(sessionId), prompt, pictures);
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-prompts', 'none', ...PERMISSIONS[permission], ...(pictures.length ? ['--input-format', 'stream-json'] : [])];
    let id, name;

    if (sessionId) {
      if (this.jobs.has(sessionId)) throw new UserError('This session is still working. Wait for it to finish, or stop it first.');
      const s = await findSession(sessionId);
      if (!s) throw new UserError('That session has no saved history to continue from.');
      cwd = s.summary.cwd;
      name = this.staff.get(sessionId)?.name || this.live.get(sessionId)?.name || s.summary.title;
      id = sessionId;
      args.push('--resume', id);
    } else {
      id = randomUUID();
      name = prompt.split('\n')[0].slice(0, 48);
      args.push('--session-id', id);
    }
    if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw new UserError(`The folder ${cwd || ''} does not exist.`);
    }
    if (this.jobs.has(id)) throw new UserError('This session is still working.');

    const w = {
      id, name, cwd, source: 'office', status: 'busy', task: prompt, activity: 'Getting started',
      permission, startedAt: this.staff.get(id)?.startedAt || Date.now(),
    };
    this.staff.set(id, w);
    this.reports.delete(id);
    this.run(w, args, pictures.length ? withPictures(prompt, pictures) : prompt);
    this.changed();
    return w;
  }

  run(w, args, prompt) {
    const child = spawn(this.bin, args, { cwd: w.cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    this.jobs.set(w.id, child);
    let result = null, lastText = '', stderr = '', done = false;
    const finish = (failure) => {
      if (done) return;
      done = true;
      this.jobs.delete(w.id);
      w.status = 'idle';
      w.activity = null;
      const denied = [...new Set((result?.permission_denials || []).map((d) => describeTool(d.tool_name, d.tool_input)))];
      const ok = !failure && !!result && !result.is_error && !child.stoppedByBoss;
      const text = child.stoppedByBoss ? 'Stopped at your request.' : failure || result?.result || lastText || result?.errors?.join('\n') || stderr.trim().slice(-2000) || 'Finished without a written answer.';
      this.report(w, { ok, task: w.task, text, denied, durationMs: result?.duration_ms, costUsd: result?.total_cost_usd });
      this.changed();
    };
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-8000)));
    child.on('error', (e) => finish(e.code === 'ENOENT' ? 'The claude command was not found on your PATH.' : e.message));
    const lines = readline.createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m.type === 'result') result = m;
      if (m.type !== 'assistant' || m.parent_tool_use_id) return;
      for (const b of m.message?.content || []) {
        if (b.type === 'text') lastText = b.text;
        if (b.type === 'tool_use') w.activity = describeTool(b.name, b.input);
      }
      this.emit('change');
    });
    child.on('close', () => finish());
  }

  async stop(id) {
    const child = this.jobs.get(id);
    if (!child) {
      const { current, target } = await this.locate(id);
      if (current.status !== 'busy' && current.waitingFor !== 'dialog open') throw new UserError('This session is not working right now.');
      return this.useTab(() => this.press(target, 'escape'));
    }
    child.stoppedByBoss = true;
    child.kill('SIGINT');
    setTimeout(() => this.jobs.get(id) === child && child.kill('SIGKILL'), 5000).unref();
  }

  acknowledge(id, { at } = {}) {
    if (at && this.reports.get(id)?.at !== at) return;
    if (this.reports.delete(id)) this.changed();
  }

  async remind(id, note) {
    const w = this.staff.get(id) || this.live.get(id);
    if (this.jobs.has(id) || this.reports.has(id) || this.live.get(id)?.status === 'busy') return false;
    if (!w) {
      const s = await findSession(id);
      if (!s) return true;
      this.staff.set(id, { id, name: s.summary.title, cwd: s.summary.cwd, source: 'office', status: 'idle', task: null, activity: null, startedAt: Date.now() });
    }
    this.gone.delete(id);
    this.reports.set(id, { ok: true, reminder: true, task: null, text: note || 'You asked to come back to this.', at: Date.now() });
    this.changed();
    return true;
  }

  async letGo(id, { closeTab: closing } = {}) {
    if (this.jobs.has(id) || this.typed.has(id)) throw new UserError('This session is still working. Stop it first.');
    if (!this.live.has(id) && !this.staff.has(id)) throw new UserError('This session is not in the office.');
    if (this.live.has(id)) {
      const current = (await this.agents()).find((a) => a.sessionId === id);
      if (current?.status === 'busy' || current?.state === 'working') throw new UserError('This session is still working. Stop it first.');
      if (closing) {
        if (current?.kind === 'background') throw new UserError('A background session has no tab of its own to close.');
        const { target } = await this.locate(id);
        await this.useTab(() => this.shut(target));
      } else if (current?.status === 'waiting' && current.kind !== 'background') throw new UserError('This session is asking you something in its tab. Answer it first, or tick "Also close its Ghostty tab".');
      const w = this.live.get(id);
      this.gone.set(id, { pid: w.pid ?? null, status: current?.status === 'waiting' || current?.state === 'blocked' ? 'waiting' : 'idle' });
    }
    this.staff.delete(id);
    this.reports.delete(id);
    this.changed();
  }

  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const child of this.jobs.values()) child.kill('SIGTERM');
  }
}
