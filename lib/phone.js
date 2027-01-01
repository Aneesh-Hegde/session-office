import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { awakeCommand, SYSTEM } from './system.js';
import { commandIn } from './commands.js';
import { NOT_SIMPLE, UserError } from './office.js';
import { readOutput } from './transcripts.js';

const PLACES = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale', '/usr/bin/tailscale'];
const COOKIE = '__Host-office';
const DAYS = 90;
const CODE_FOR = 5 * 60000;
const TRIES = 5;
const ITEMS = 60;
const SHOWN = 20000;
const hash = (s) => createHash('sha256').update(s).digest('hex');
const run = (bin, args) => new Promise((resolve, reject) => execFile(bin, args, { timeout: 8000, maxBuffer: 1 << 24 }, (e, out) => (e ? reject(e) : resolve(out))));

export const cameThrough = (req) => Object.keys(req.headers).some((k) => /^(tailscale-|x-forwarded-|x-real-ip$|forwarded$|via$)/.test(k));

export function condense(entries) {
  const items = [];
  for (const e of entries) {
    const prev = items.at(-1);
    if (e.kind === 'you' || e.kind === 'text') items.push({ kind: e.kind, text: e.text.slice(0, 20000), at: e.at });
    else if (e.kind === 'command') items.push({ kind: 'you', text: e.text.slice(0, 20000), at: e.at });
    else if (e.kind === 'said') items.push({ kind: 'text', text: `\`\`\`\n${e.text.slice(0, 20000).replaceAll('```', "'''")}\n\`\`\``, at: e.at });
    else if (e.kind === 'picture') items.push({ kind: 'pictures', refs: [e.ref] });
    else {
      if (prev?.kind !== 'steps') items.push({ kind: 'steps', n: 0 });
      if (e.kind === 'call') items.at(-1).n++;
      if (e.pictures) items.push({ kind: 'pictures', refs: e.pictures });
    }
  }
  return items.filter((i) => i.kind !== 'steps' || i.n).slice(-ITEMS);
}

export class Phone {
  constructor({ dataDir, office, settings, remember, reviews, replies = () => [], exec = run, start = spawn, find = () => PLACES.find((p) => fs.existsSync(p)), system = SYSTEM, keep = awakeCommand }) {
    Object.assign(this, { office, settings, remember, reviews, replies, exec, start, find, system, keep, code: null, awake: null });
    this.file = path.join(dataDir, 'phones.json');
    try {
      this.phones = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      this.phones = [];
    }
  }

  save() {
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.phones), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }

  async network(port) {
    const bin = this.find();
    if (!bin) return { step: 'install' };
    const s = await this.exec(bin, ['status', '--json']).then(JSON.parse).catch(() => null);
    if (s?.BackendState !== 'Running') return { step: 'signin' };
    const host = String(s.Self?.DNSName || '').replace(/\.$/, '').toLowerCase(), user = s.User?.[s.Self?.UserID]?.LoginName?.toLowerCase();
    if (!host || !user) return { step: 'signin' };
    const cli = bin.startsWith('/Applications') ? bin : this.system === 'mac' ? 'tailscale' : 'sudo tailscale';
    const web = await this.exec(bin, ['serve', 'status', '--json']).then((o) => JSON.parse(o || '{}')).catch(() => ({}));
    if (Object.values(web.AllowFunnel || {}).some(Boolean)) return { step: 'public', host, user, command: `${cli} funnel reset` };
    const to = web.Web?.[`${host}:443`]?.Handlers?.['/']?.Proxy || '';
    if (!new RegExp(`^(http://)?(127\\.0\\.0\\.1|localhost):${port}/?$`).test(to)) return { step: 'serve', host, user, command: `${cli} serve --bg ${port}` };
    return { step: 'ready', host, user, url: `https://${host}/` };
  }

  async state(port) {
    const [net, power] = await Promise.all([this.network(port), this.system === 'mac' ? this.exec('/usr/bin/pmset', ['-g', 'batt']).catch(() => '') : 'AC Power']);
    const { on, host, user } = this.settings().phone || {};
    return {
      ...net, on: !!on, moved: !!on && !!net.host && (net.host !== host || net.user !== user), away: !!this.awake, canStay: !!this.keep(process.pid), system: this.system, plugged: /AC Power/.test(power), code: this.live() ? { text: this.code.text, until: this.code.until } : null,
      phones: this.phones.map(({ id, name, added, seen }) => ({ id, name, added, seen })),
    };
  }

  async turn(on, port) {
    if (!on) {
      this.code = null;
      this.remember({ phone: { ...this.settings().phone, on: false } });
      return;
    }
    const { step, host, user } = await this.network(port);
    if (step !== 'ready') throw new UserError('Finish the Tailscale steps first.');
    this.remember({ phone: { on: true, host, user } });
  }

  live() {
    return this.code && Date.now() < this.code.until;
  }

  newCode() {
    if (!this.settings().phone?.on) throw new UserError('Turn on phone access first.');
    this.code = { text: String(randomInt(1e8)).padStart(8, '0'), until: Date.now() + CODE_FOR, tries: 0 };
  }

  allows(req) {
    const { on, host, user } = this.settings().phone || {};
    const { headers: h } = req;
    return !!(on && host && user) && h.host === host && h['x-forwarded-proto'] === 'https' && h['tailscale-user-login']?.toLowerCase() === user && (!h.origin || h.origin === `https://${host}`);
  }

  pair({ code, name } = {}) {
    if (!this.live()) throw new UserError('No code is open. Press Add a phone on your computer.');
    if (String(code ?? '').replace(/\D/g, '') !== this.code.text) {
      if (++this.code.tries >= TRIES) this.code = null;
      throw new UserError(this.code ? 'That code is not right.' : 'Too many wrong codes. Get a new one on your computer.');
    }
    this.code = null;
    const token = randomBytes(32).toString('base64url');
    this.phones.push({ id: randomUUID(), hash: hash(token), name: String(name || 'Phone').replace(/[^\p{L}\p{N} '-]/gu, '').slice(0, 30) || 'Phone', added: Date.now(), seen: Date.now() });
    this.save();
    return `${COOKIE}=${token}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
  }

  knows(req) {
    const token = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const p = token && this.phones.find((x) => x.hash === hash(token));
    if (!p || Date.now() - p.added > DAYS * 86400000) return false;
    if (Date.now() - p.seen > 60000) {
      p.seen = Date.now();
      this.save();
    }
    return true;
  }

  forget(id) {
    this.phones = this.phones.filter((p) => p.id !== id);
    this.save();
  }

  stayAwake(on) {
    if (!on) {
      this.awake?.kill();
      this.awake = null;
      return;
    }
    if (this.awake) return;
    const command = this.keep(process.pid);
    if (!command) throw new UserError('The office cannot keep this computer awake. Change its sleep settings instead.');
    const child = this.start(command[0], command.slice(1), { stdio: 'ignore' });
    const gone = () => {
      if (this.awake === child) this.awake = null;
    };
    child.on('error', gone);
    child.on('exit', gone);
    this.awake = child;
  }

  async people() {
    const { workers, error } = this.office.snapshot();
    return { error, people: await Promise.all(workers.map(async (w) => {
      const { id, name, status, activity, task, report: r } = w;
      const p = { id, name, status, activity, task: task?.slice(0, 300) || null, folder: path.basename(w.cwd || ''), waitingFor: w.waitingFor || null, report: r && { ok: r.ok, reminder: !!r.reminder, text: r.text.slice(0, 600), at: r.at } };
      if (!p.waitingFor) return p;
      return { ...p, asks: await this.question(w) };
    })), replies: this.replies(), heads: this.heads() };
  }

  async question(w) {
    const o = await readOutput(w.id).catch(() => null), tools = (o?.pending || []).map((p) => o.entries.findLast((e) => e.kind === 'call' && e.id === p)).filter(Boolean), [tool] = tools;
    if (!tool) return null;
    const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));
    const many = tools.length > 1, parts = many ? tools.map((t) => [t.name.replace(/^mcp__/, ''), text(t.input?.command || t.input || {})]) : Object.entries(tool.input || {}).map(([k, v]) => [k.replace(/_/g, ' '), text(v)]);
    const long = parts.reduce((n, [k, v]) => n + k.length + v.length, 0) > SHOWN;
    return { toolId: many ? null : tool.id, tool: many ? `${tools.length} tools` : tool.name.replace(/^mcp__/, ''), parts: long ? [] : parts, long, can: !long && !many && w.waitingFor === 'permission prompt' && !NOT_SIMPLE.test(tool.name) };
  }

  heads() {
    const { leads = [], reviews = [] } = this.reviews?.view() || {};
    return leads.filter((l) => l.head).map(({ id, name }) => ({ id, name, jobs: reviews.filter((j) => j.lead === id && j.state !== 'offered').map((j) => ({ name: j.name, state: j.state })) }));
  }

  worker(id) {
    const w = this.office.snapshot().workers.find((x) => x.id === id);
    if (!w) throw new UserError('That session is not in the office any more.');
    return w;
  }

  async say(id, { prompt, pictures }) {
    const w = this.worker(id), command = commandIn(String(prompt ?? '').trim());
    if (command && !(await this.office.commands.fromPhone(w.cwd, command))) throw new UserError(`/${command} has to be typed on your computer.`);
    const { queued } = await this.office.assign({ sessionId: id, prompt, pictures });
    return { queued: !!queued };
  }

  async answer(id, { toolId, choice } = {}) {
    const q = await this.question(this.worker(id));
    if (!q || q.toolId !== toolId) throw new UserError('That question is no longer open.');
    if (choice === 'yes' && !q.can) throw new UserError('Answer this one on your computer.');
    await this.office.answer(id, { toolId, choice });
  }

  async stop(id) {
    this.worker(id);
    await this.office.stop(id);
  }

  read(id, { at } = {}) {
    this.worker(id);
    if (!Number.isFinite(at)) throw new UserError('Open the answer again.');
    this.office.acknowledge(id, { at });
  }

  ask(id, { link, note } = {}) {
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/.test(String(link ?? '').trim())) throw new UserError('Paste a pull request link from GitHub.');
    if (!this.heads().some((l) => l.id === id)) throw new UserError('That head is not in the office.');
    return this.reviews.give(id, { what: link, note: typeof note === 'string' ? note : '' });
  }

  has(id) {
    return this.office.snapshot().workers.some((w) => w.id === id);
  }

  async talk(id, seen) {
    if (!this.has(id)) throw new UserError('That session is not in the office any more.');
    const o = await readOutput(id, { seen, atLeast: 20 });
    if (!o) throw new UserError('Nothing has been saved for this session yet.');
    return o.same ? { same: true, size: o.size } : { size: o.size, items: condense(o.entries) };
  }

  close() {
    this.stayAwake(false);
  }
}
