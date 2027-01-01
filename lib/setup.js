import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ME, places, readSettings, ROOT, withTools } from './places.js';
import { listTabs } from './ghostty.js';
import { has, install, NAMES, systemOf } from './system.js';

const GHOSTTY = [path.join(os.homedir(), 'Applications/Ghostty.app'), '/Applications/Ghostty.app'];
const run = (bin, args) => new Promise((resolve, reject) => execFile(bin, args, { timeout: 15000, maxBuffer: 1 << 24, env: { ...process.env, PATH: withTools(process.env.PATH) } }, (e, out) => (e ? reject(e) : resolve(out.trim()))));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function ghostty() {
  const app = GHOSTTY.find((p) => fs.existsSync(p));
  if (!app) return { ok: false, text: 'Ghostty is not installed', fix: 'brew install --cask ghostty' };
  const words = path.join(app, 'Contents/Resources/Ghostty.sdef');
  if (!fs.existsSync(words) || !/name="pid"/.test(fs.readFileSync(words, 'utf8'))) return { ok: false, text: 'Ghostty is too old to be typed into', fix: 'brew upgrade --cask ghostty' };
  return { ok: true, text: 'Ghostty is installed' };
}

const WATCH = 'Without one you can watch sessions, but not type into open ones.';

export async function checks({ exec = run, tabs = listTabs, terminal = ghostty, found = has, system = systemOf(), node = process.versions.node, claude = process.env.OFFICE_CLAUDE || 'claude' } = {}) {
  const ok = (bin, args) => exec(bin, args).then(() => true, () => false);
  const get = (what) => install(what, { system, found });
  const mac = system === 'mac', app = mac ? terminal() : null;
  const [version, sessions, gh, signedIn, tmux, open] = await Promise.all([
    exec(claude, ['--version']).catch(() => null), exec(claude, ['agents', '--json', '--all']).then((o) => Array.isArray(JSON.parse(o))).catch(() => false),
    ok('gh', ['--version']), ok('gh', ['auth', 'status', '--hostname', 'github.com']), ok('tmux', ['-V']), app?.ok ? tabs().then(() => null, (e) => e.message) : null,
  ]);
  const fine = ['mac', 'linux', 'wsl'].includes(system);
  return [
    { must: true, ok: fine, text: fine ? `This is ${NAMES[system]}` : system === 'windows' ? 'On Windows the office runs inside WSL. Install it, then run this setup in its terminal' : 'The office runs on a Mac, Linux, or Windows with WSL', fix: system === 'windows' ? 'wsl --install' : null },
    { must: true, ok: Number(node.split('.')[0]) >= 20, text: `Node ${node}`, fix: mac ? 'brew install node' : 'Get version 20 or newer from https://nodejs.org/en/download' },
    { must: true, ok: !!version, text: version ? `Claude Code ${version.split(' ')[0]}` : 'The claude command was not found', fix: 'curl -fsSL https://claude.ai/install.sh | bash' },
    ...(version ? [{ must: true, ok: sessions, text: sessions ? 'Claude Code can list your sessions' : 'This Claude Code cannot list your sessions', fix: 'claude update' }] : []),
    ...(app && (app.ok || !tmux) ? [{ ...app, why: 'Typing into open sessions needs Ghostty or tmux.' }] : []),
    ...(app?.ok ? [{ ok: !open, text: open ? `Ghostty tabs cannot be reached. ${open}` : 'Ghostty tabs can be reached', fix: open ? 'open "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"' : null, why: WATCH }] : []),
    ...(tmux ? [{ ok: true, text: 'tmux is installed. Sessions you start inside it can be typed into' }] : app?.ok ? [] : [{ ok: false, text: 'tmux is not installed', fix: get('tmux'), why: mac ? 'It works in any terminal app.' : WATCH }]),
    { ok: gh && signedIn, text: gh ? (signedIn ? 'GitHub is signed in' : 'GitHub is not signed in') : 'The gh command was not found', fix: gh ? 'gh auth login' : `${get('gh')}\n    gh auth login`, why: 'Without it there are no pull requests.' },
  ];
}

export const report = (list) => list.map((c) => `${c.ok ? '✓' : c.must ? '✗' : '–'} ${c.text}${c.ok ? '' : `${c.must || !c.why ? '' : `. ${c.why}`}${c.fix ? `\n    ${c.fix}` : ''}`}`).join('\n');

export function save({ home, port }, { dataDir } = places()) {
  const more = {};
  if (home !== undefined) {
    const dir = path.resolve(home.trim().replace(/^~(?=\/|$)/, os.homedir()));
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`There is no folder at ${dir}.`);
    more.home = dir;
  }
  if (port !== undefined) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('The port has to be a number from 1024 to 65535.');
    more.port = port;
  }
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, 'settings.json');
  if (fs.existsSync(file) && !Object.keys(readSettings(dataDir)).length && fs.readFileSync(file, 'utf8').trim() !== '{}') throw new Error(`${file} is not valid JSON. Fix it first.`);
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...readSettings(dataDir), ...more }, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

export async function about(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/about`, { signal: AbortSignal.timeout(3000) });
    const a = await res.json().catch(() => null);
    return a?.app === 'session-office' ? a : { other: true };
  } catch (e) {
    return e.name === 'TimeoutError' ? { other: true } : null;
  }
}

const taken = (port) => new Error(`Something else is using port ${port}. If it is an older office, stop it with Ctrl+C in its terminal. Otherwise choose another port: ${ME} setup --port 4600`);

export async function start({ at = places(), root = ROOT, launch = spawn } = {}) {
  const url = `http://localhost:${at.port}`, now = await about(at.port);
  if (now?.other) throw taken(at.port);
  if (now) return { url, was: true, moved: fs.existsSync(now.root) && fs.realpathSync(now.root) === fs.realpathSync(root) ? null : now.root };
  fs.mkdirSync(at.dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(at.dataDir, 'server.log'), log = fs.openSync(file, 'w', 0o600);
  const child = launch(process.execPath, [path.join(root, 'server.js')], { cwd: root, detached: true, stdio: ['ignore', log, log], env: { ...process.env, PATH: withTools(process.env.PATH), OFFICE_DATA: at.dataDir, PORT: String(at.port) } });
  let ended = false;
  child.on('exit', () => (ended = true));
  child.on('error', () => (ended = true));
  child.unref();
  fs.closeSync(log);
  for (let i = 0; i < 60 && !ended; i++) {
    if ((await about(at.port))?.app) return { url, was: false };
    await wait(200);
  }
  throw new Error(`The office did not start. ${fs.readFileSync(file, 'utf8').trim().split('\n').slice(-5).join('\n') || `Look in ${file}.`}`);
}

export async function stop({ at = places(), force = false } = {}) {
  const now = await about(at.port);
  if (!now) return false;
  if (now.other) throw taken(at.port);
  if (now.jobs && !force) throw new Error(`${now.jobs} session${now.jobs === 1 ? ' that the office runs is' : 's that the office runs are'} still working, and would stop too. To stop anyway: ${ME} stop --now`);
  process.kill(now.pid, 'SIGTERM');
  for (let i = 0; i < 50; i++) {
    if (!(await about(at.port))) return true;
    await wait(100);
  }
  throw new Error('The office is still closing. Try again in a moment.');
}
