import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './office.js';
import { isSessionId, readOutput } from './transcripts.js';
import { repoOf } from './watch.js';

const MOST = 80, BIG = 200000;
const EDITS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
const SECRET = /(^|\/)(\.env(\..*)?|credentials.*|.*\.(pem|key|p12)|settings\.local\.json)$/i;

const git = (root, ...args) => new Promise((resolve) =>
  execFile('git', ['-C', root, ...args], { timeout: 10000, maxBuffer: 1 << 25, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }, (err, out) => resolve(err ? null : out)));

const seen = new Map();
async function editedBy(id) {
  const had = seen.get(id);
  const o = await readOutput(id, { bytes: 16777216, seen: had?.size ?? -1 }).catch(() => null);
  if (!o) return { files: [] };
  if (o.same) return had;
  const failed = new Set(o.entries.filter((e) => e.kind === 'result' && e.error).map((e) => e.id));
  const files = [...new Set([...o.entries.flatMap((e) => (e.kind === 'result' && e.files) || []), ...o.entries.filter((e) => e.kind === 'call' && EDITS.test(e.name) && !failed.has(e.id)).map((e) => e.input?.file_path || e.input?.notebook_path)].filter((f) => typeof f === 'string' && path.isAbsolute(f)))];
  const now = { size: o.size, files, title: o.title };
  seen.set(id, now);
  return now;
}

async function dirty(root) {
  const out = await git(root, 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all');
  return (out || '').split('\0').filter(Boolean).map((l) => ({ state: l.slice(0, 2), path: l.slice(3) }));
}

const isVault = (root) => fs.existsSync(path.join(root, '.obsidian'));

function byRepo(files) {
  const repos = new Map();
  for (const f of files) {
    const root = repoOf(path.dirname(f));
    if (root && !isVault(root)) repos.set(root, (repos.get(root) || new Set()).add(path.relative(root, f)));
  }
  return repos;
}

async function diffOf(root, f) {
  if (f.state !== '??') {
    const out = await git(root, 'diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', 'HEAD', '--', f.path);
    if (out) return out.slice(out.search(/^(@@|Binary)/m)).slice(0, BIG);
  }
  const file = path.join(root, f.path), stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return '';
  if (stat.size > BIG) return 'This file is too big to show here.';
  const text = fs.readFileSync(file);
  return text.includes(0) ? 'Binary file' : text.toString().replace(/\n$/, '').split('\n').map((l) => `+${l}`).join('\n');
}

export async function waitingToMerge(workers) {
  const status = new Map(), out = [];
  for (const w of workers) {
    let count = 0;
    const repos = [];
    for (const [root, mine] of byRepo((await editedBy(w.id)).files)) {
      if (!status.has(root)) status.set(root, new Set((await dirty(root)).map((f) => f.path)));
      const n = [...mine].filter((f) => status.get(root).has(f)).length;
      if (n) repos.push(path.basename(root));
      count += n;
    }
    if (count) out.push({ id: w.id, count, repos });
  }
  return out;
}

export async function changesOf(id) {
  if (!isSessionId(id)) throw new UserError('That session could not be found.');
  const { files, title } = await editedBy(id);
  const repos = [];
  for (const [root, mine] of byRepo(files)) {
    const all = await dirty(root);
    const own = (f) => mine.has(f.path);
    if (!all.some(own)) continue;
    all.sort((a, b) => own(b) - own(a) || a.path.localeCompare(b.path));
    const [branch, head] = await Promise.all([git(root, 'symbolic-ref', '--short', 'HEAD'), git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')]);
    const base = head?.trim().replace(/^origin\//, '') || ((await git(root, 'rev-parse', '--verify', '-q', 'master')) && !(await git(root, 'rev-parse', '--verify', '-q', 'main')) ? 'master' : 'main');
    const list = all.slice(0, MOST);
    for (let i = 0; i < list.length; i += 8) {
      await Promise.all(list.slice(i, i + 8).map(async (f) => {
        const secret = SECRET.test(f.path), diff = secret ? 'Hidden, because this file may hold secrets.' : await diffOf(root, f);
        Object.assign(f, { mine: own(f), secret, isNew: f.state === '??' || f.state[0] === 'A', gone: f.state.includes('D'), diff, plus: secret ? 0 : (diff.match(/^\+/gm) || []).length, minus: secret ? 0 : (diff.match(/^-/gm) || []).length });
      }));
    }
    repos.push({ root, repo: path.basename(root), branch: branch?.trim() || null, base, files: list, more: all.length - list.length });
  }
  return { title, repos };
}
