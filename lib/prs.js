import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { UserError } from './office.js';
import { isSessionId, PROJECTS } from './transcripts.js';

const QUERY = `{ search(query: "is:pr is:open author:@me archived:false sort:created-desc", type: ISSUE, first: 60) { nodes { ... on PullRequest {
  number title url isDraft createdAt reviewDecision mergeable headRefName repository { nameWithOwner } files(first: 50) { nodes { path } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
  reviewThreads(first: 60) { nodes { isResolved comments(last: 1) { nodes { author { login } } } } } } } } viewer { login } }`;
const run = (bin, args) => new Promise((resolve, reject) => execFile(bin, args, { timeout: 40000, maxBuffer: 1 << 26 }, (err, out) => (err && !out ? reject(err) : resolve(out))));

export function sortPr(p, me) {
  const checks = p.commits.nodes[0]?.commit.statusCheckRollup?.state || 'NONE';
  const comments = p.reviewThreads.nodes.filter((t) => !t.isResolved && t.comments.nodes[0]?.author?.login !== me).length;
  const problems = [/FAILURE|ERROR/.test(checks) && 'Checks failed', p.mergeable === 'CONFLICTING' && 'Has conflicts', p.reviewDecision === 'CHANGES_REQUESTED' && 'Changes requested', comments && `${comments} open ${comments === 1 ? 'comment' : 'comments'}`].filter(Boolean);
  const group = p.isDraft ? 'Drafts' : problems.length ? 'Needs work' : checks === 'PENDING' || checks === 'EXPECTED' || p.mergeable === 'UNKNOWN' ? 'Still checking' : p.reviewDecision === 'REVIEW_REQUIRED' ? 'Waiting for review' : 'Ready to merge';
  return { url: p.url, number: p.number, title: p.title, repo: p.repository.nameWithOwner.split('/')[1], branch: p.headRefName, createdAt: Date.parse(p.createdAt), problems, group, files: (p.files?.nodes || []).map((f) => f.path) };
}

const seen = new Map();
const MENTION = /"type":"pr-link"[^}]*?"prUrl":"([^"]+)"|\b((?:feat|fix|chore|ci|docs|refactor|test|perf|build|style|hotfix)\/[\w.-]{4,})/g;

export function mentions(text, into = new Map()) {
  for (const m of text.matchAll(MENTION)) {
    const k = m[1] || m[2].replace(/\.+$/, '');
    into.set(k, (into.get(k) || 0) + 1);
  }
  return into;
}

async function scan(name) {
  const session = name.split(path.sep)[1]?.replace(/\.jsonl$/, '');
  if (!isSessionId(session)) return;
  const file = path.join(PROJECTS, name), stat = await fs.stat(file).catch(() => null);
  if (!stat) return;
  let known = seen.get(file);
  if (known && known.at === stat.size) return;
  if (!known || known.at > stat.size) seen.set(file, (known = { session, at: 0, found: new Map() }));
  const handle = await fs.open(file);
  try {
    const buf = Buffer.allocUnsafe(8388608);
    while (known.at < stat.size) {
      const { bytesRead } = await handle.read(buf, 0, buf.length, known.at);
      if (!bytesRead) break;
      const end = buf.subarray(0, bytesRead).lastIndexOf(10) + 1;
      const use = end || (bytesRead === buf.length ? bytesRead : 0);
      if (!use) break;
      mentions(buf.latin1Slice(0, use), known.found);
      known.at += use;
    }
  } finally {
    await handle.close();
  }
}

let linking = null, linkedAt = 0;
function link() {
  if (linking || Date.now() - linkedAt < 60000) return;
  linking = (async () => {
    for (const n of await fs.readdir(PROJECTS, { recursive: true })) if (n.endsWith('.jsonl')) await scan(n);
    linkedAt = Date.now();
  })().catch((e) => console.error('Could not match pull requests to sessions:', e.message)).finally(() => (linking = null));
}

export function sessionFor(p, files = seen.values()) {
  const byUrl = new Map(), byBranch = new Map();
  for (const f of files) {
    for (const [by, key] of [[byUrl, p.url], [byBranch, p.branch]]) if (f.found.has(key)) by.set(f.session, (by.get(f.session) || 0) + f.found.get(key));
  }
  const top = (by) => [...by].sort((a, b) => b[1] - a[1])[0];
  return top(byUrl)?.[0] || (top(byBranch)?.[1] >= 3 ? top(byBranch)[0] : null);
}

const MERGED = `{ search(query: "is:pr is:merged author:@me sort:updated-desc", type: ISSUE, first: 10) { nodes { ... on PullRequest { number title url mergedAt repository { name } } } } }`;
export async function lastMerged() {
  const nodes = JSON.parse(await run('gh', ['api', 'graphql', '-f', `query=${MERGED}`])).data.search.nodes;
  const [p] = nodes.filter((n) => n.mergedAt).sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
  return p ? { url: p.url, title: p.title, number: p.number, repo: p.repository.name, at: Date.parse(p.mergedAt) } : null;
}

export async function pullRequest(url) {
  try {
    const p = JSON.parse(await run('gh', ['pr', 'view', url, '--json', 'title,headRefName,files']));
    return { title: p.title, branch: p.headRefName, files: p.files.map((f) => f.path) };
  } catch (e) {
    throw new UserError(e.code === 'ENOENT' ? 'The gh command is not installed.' : 'GitHub could not open that pull request. Check the link, and that gh auth status works.');
  }
}

export function cloneOf(repo, home) {
  const names = (() => {
    try {
      return readdirSync(home);
    } catch {
      return [];
    }
  })();
  const own = repo.split('/')[1].toLowerCase(), url = new RegExp(`^\\s*url = .*[:/]${repo.replace(/\./g, '\\.')}(\\.git)?\\s*$`, 'im');
  names.sort((a, b) => (b.toLowerCase() === own) - (a.toLowerCase() === own));
  for (const n of names) {
    try {
      if (url.test(readFileSync(path.join(home, n, '.git', 'config'), 'utf8'))) return path.join(home, n);
    } catch {}
  }
  return null;
}

let cache = { at: 0 };
export async function openPulls(fresh) {
  if (fresh || Date.now() - cache.at > 60000) {
    let out;
    try {
      out = JSON.parse(await run('gh', ['api', 'graphql', '-f', `query=${QUERY}`]));
      if (!out.data?.search) throw new Error();
    } catch (e) {
      throw new UserError(e.code === 'ENOENT' ? 'The gh command is not installed.' : 'GitHub did not answer. Check that gh auth status works.');
    }
    cache = { at: Date.now(), list: out.data.search.nodes.filter((p) => p.number).map((p) => sortPr(p, out.data.viewer.login)).sort((a, b) => b.createdAt - a.createdAt) };
  }
  return cache.list;
}

export async function pullRequests(fresh) {
  link();
  const list = await openPulls(fresh);
  return { linking: !!linking, list: list.map((p) => ({ ...p, sessionId: sessionFor(p) })) };
}
