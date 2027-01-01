import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SEP = '<|>';
const PANE = ['pane_id', 'pane_tty', 'window_index', '?#{&&:#{window_active},#{pane_active}},1,0', 'session_attached', 'pane_in_mode', 'session_name', 'pane_current_path', 'pane_title'].map((f) => `#{${f}}`).join(SEP);
const KEYS = { digit1: '1', escape: 'Escape' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const run = (bin, args, input) => new Promise((resolve, reject) => {
  const child = execFile(bin, args, { timeout: 15000, maxBuffer: 1 << 24 }, (e, out) => (e ? reject(new Error(bin === 'tmux' ? 'tmux did not respond.' : e.message)) : resolve(out)));
  child.stdin.on('error', () => {});
  child.stdin.end(input);
});

function sockets() {
  const dir = path.join(process.env.TMUX_TMPDIR || '/tmp', `tmux-${process.getuid?.()}`);
  try {
    return fs.readdirSync(dir).sort().map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isSocket());
  } catch {
    return [];
  }
}

const tmux = (socket, args, input) => run('tmux', ['-u', '-S', socket, ...args], input);

async function inFront() {
  const list = [];
  for (const l of (await run('ps', ['-A', '-o', 'pid=,tty=,stat=,comm='])).split('\n')) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(l);
    if (m?.[3].includes('+')) list.push({ pid: Number(m[1]), tty: m[2].replace(/^\/dev\//, ''), program: path.basename(m[4]).replace(/^-/, '') });
  }
  return list;
}

export async function listPanes(pids = []) {
  const all = sockets();
  if (!all.length) return [];
  const [front, ...lists] = await Promise.all([inFront(), ...all.map((s) => tmux(s, ['list-panes', '-a', '-F', PANE]).catch(() => ''))]);
  return lists.flatMap((text, i) => text.split('\n').filter(Boolean).map((l) => {
    const [pane, tty, index, selected, attached, mode, session, cwd, ...title] = l.split(SEP);
    const here = front.filter((p) => p.tty === tty.replace(/^\/dev\//, '')), p = here.find((x) => pids.includes(x.pid)) || here[0];
    return { id: `tmux-${i}-${pane.slice(1)}`, socket: all[i], pane, session, window: `tmux: ${session}`, index: Number(index), selected: selected === '1', attached: attached !== '0', mode: mode === '1', cwd, title: title.join(SEP), pid: p?.pid || null, program: p?.program || '' };
  }));
}

export const findPane = async (pid) => (await listPanes([pid])).find((p) => p.pid === pid) || null;

async function ready(p) {
  const now = await findPane(p.pid);
  if (!now || now.pane !== p.pane || now.socket !== p.socket || !/^(claude|node)/.test(now.program)) return false;
  if (now.mode) await tmux(p.socket, ['send-keys', '-t', p.pane, '-X', 'cancel']);
  return true;
}

async function paste(p, text) {
  const name = `office-${randomBytes(6).toString('hex')}`;
  await tmux(p.socket, ['load-buffer', '-b', name, '-'], text);
  await tmux(p.socket, ['paste-buffer', '-d', '-p', '-r', '-b', name, '-t', p.pane]);
}

export async function typeIn(p, text, pictures = []) {
  if (!(await ready(p))) return 'missing';
  await paste(p, text);
  for (const file of pictures) {
    await wait(300);
    if (!(await ready(p))) return 'missing';
    await paste(p, file);
    await wait(900);
  }
  await wait(400);
  if (!(await ready(p))) return 'missing';
  await tmux(p.socket, ['send-keys', '-t', p.pane, 'Enter']);
  return 'ok';
}

export async function press(p, key) {
  if (!KEYS[key] || !(await ready(p))) return 'missing';
  await tmux(p.socket, ['send-keys', '-t', p.pane, KEYS[key]]);
  return 'ok';
}

export async function close(p) {
  if (!(await ready(p))) return 'missing';
  await tmux(p.socket, ['kill-pane', '-t', p.pane]);
  return 'ok';
}

export async function bringForward(p) {
  await tmux(p.socket, ['select-window', '-t', p.pane]);
  await tmux(p.socket, ['select-pane', '-t', p.pane]);
  const [client] = (await tmux(p.socket, ['list-clients', '-t', p.session, '-F', '#{client_pid}'])).split('\n').filter(Boolean);
  if (!client) throw new Error(`Nobody is looking at this tmux session. Open it with: tmux attach -t '${p.session}'`);
  return Number(client);
}
