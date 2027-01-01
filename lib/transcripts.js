import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const PROJECTS = process.env.OFFICE_PROJECTS || path.join(os.homedir(), '.claude', 'projects');
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const cache = new Map();

export const isSessionId = (s) => typeof s === 'string' && ID.test(s);
const encode = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, '-');

async function readSlice(file, start, length) {
  const h = await fs.open(file);
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await h.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally {
    await h.close();
  }
}

export function parseLines(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue;
    try {
      out.push(JSON.parse(line));
    } catch {}
  }
  return out;
}

export const tail = async (file, size, bytes) => parseLines(await readSlice(file, Math.max(0, size - bytes), Math.min(size, bytes)));

const clean = (s) => s.replace(/<(system-reminder|local-command-\w+|command-\w+)>[\s\S]*?<\/\1>/g, '').trim();

const inTag = (s, tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(s)?.[1].trim() ?? null;
const plain = (s) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, '').replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');

export function commandOf(text) {
  const name = typeof text === 'string' && /^\s*<command-(name|message)>/.test(text) && inTag(text, 'command-name');
  if (!name) return null;
  return { text: [name.startsWith('/') ? name : `/${name}`, inTag(text, 'command-args')].filter(Boolean).join(' '), local: /^\s*<command-name>/.test(text) };
}

function localRow(r) {
  if (r.isSidechain || r.isMeta) return null;
  const text = r.type === 'system' ? r.content : r.type === 'user' ? (typeof r.message?.content === 'string' ? r.message.content : r.message?.content?.[0]?.text) : null;
  if (typeof text !== 'string') return null;
  if (r.type === 'system' && r.subtype === 'informational') return /^Unknown command/.test(text) ? { kind: 'said', text, unknown: true } : null;
  if (r.type === 'system' && r.subtype !== 'local_command') return null;
  const c = commandOf(text);
  if (c?.local) return { kind: 'command', text: c.text };
  const said = /^\s*<local-command-std(out|err)>/.test(text) && plain(inTag(text, 'local-command-stdout') ?? inTag(text, 'local-command-stderr') ?? '');
  return said ? { kind: 'said', text: said } : null;
}

export function messages(rows) {
  const out = [];
  for (const r of rows) {
    if ((r.type !== 'user' && r.type !== 'assistant') || r.isSidechain || r.isMeta || r.isCompactSummary) continue;
    const c = r.message?.content;
    const raw = typeof c === 'string' ? c : (c || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'), command = r.type === 'user' && commandOf(raw);
    const text = command && !command.local ? command.text : clean(raw);
    if (!text) continue;
    out.push({ role: r.type, text, at: Date.parse(r.timestamp) || 0 });
  }
  return out;
}

const VERBS = {
  Bash: 'Running a command', Read: 'Reading', Edit: 'Editing', Write: 'Writing', NotebookEdit: 'Editing',
  Agent: 'Briefing a helper', Task: 'Briefing a helper', WebSearch: 'Searching the web', WebFetch: 'Reading a web page',
  Skill: 'Following a playbook', AskUserQuestion: 'Asking you something',
};

export function describeTool(name, input = {}) {
  if (name === 'Bash' && input.description) return input.description;
  const file = input.file_path || input.notebook_path;
  if (file) return `${VERBS[name] || name} ${path.basename(file)}`;
  if (VERBS[name]) return VERBS[name];
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  return mcp ? `Using ${mcp[1].replace(/^claude_ai_|^plugin_/, '').replace(/[_-]+/g, ' ')}` : `Using ${name}`;
}

export function activity(rows) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.isSidechain) continue;
    if (r.type === 'user' && typeof r.message?.content === 'string') return 'Thinking';
    if (r.type !== 'assistant') continue;
    const tool = (r.message?.content || []).findLast?.((b) => b.type === 'tool_use');
    if (tool) return describeTool(tool.name, tool.input);
  }
  return 'Thinking';
}

const lastOf = (rows, type, key) => rows.findLast((r) => r.type === type && r[key])?.[key];

async function summarize(file, id, stat) {
  const hit = cache.get(file);
  if (hit && hit.size === stat.size && hit.mtime === stat.mtimeMs) return hit.summary;
  const head = parseLines(await readSlice(file, 0, Math.min(stat.size, 65536)));
  let rows = await tail(file, stat.size, 262144);
  let msgs = messages(rows);
  if (!msgs.length && stat.size > 262144) {
    rows = await tail(file, stat.size, 2097152);
    msgs = messages(rows);
  }
  const dir = path.basename(path.dirname(file));
  const cwds = [...head, ...rows].map((r) => r.cwd).filter(Boolean);
  const first = messages(head).find((m) => m.role === 'user')?.text;
  const lastPrompt = msgs.findLast((m) => m.role === 'user' && !m.text.startsWith('[Request interrupted'))?.text || lastOf(rows, 'last-prompt', 'lastPrompt') || first || '';
  const title =
    lastOf(rows, 'custom-title', 'customTitle') || lastOf(rows, 'ai-title', 'aiTitle') ||
    lastOf(head, 'ai-title', 'aiTitle') || (first || lastPrompt).split('\n')[0].slice(0, 80) || 'Untitled session';
  const summary = {
    id, title, cwd: cwds.find((c) => encode(c) === dir) || cwds[0] || null,
    lastPrompt: lastPrompt.slice(0, 300), updatedAt: stat.mtimeMs, size: stat.size, empty: !first && !msgs.length,
  };
  cache.set(file, { size: stat.size, mtime: stat.mtimeMs, summary });
  return summary;
}

async function files() {
  const out = [];
  for (const d of await fs.readdir(PROJECTS, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    for (const f of await fs.readdir(path.join(PROJECTS, d.name))) {
      const id = f.slice(0, -6);
      if (f.endsWith('.jsonl') && isSessionId(id)) out.push({ id, file: path.join(PROJECTS, d.name, f) });
    }
  }
  return out;
}

export async function listSessions() {
  const all = await files();
  const out = [];
  for (let i = 0; i < all.length; i += 16) {
    const batch = await Promise.all(
      all.slice(i, i + 16).map(async ({ id, file }) => {
        try {
          return await summarize(file, id, await fs.stat(file));
        } catch {
          return null;
        }
      }),
    );
    out.push(...batch.filter((s) => s && !s.empty));
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function findSession(id) {
  if (!isSessionId(id)) return null;
  const hit = (await files()).find((f) => f.id === id);
  if (!hit) return null;
  const stat = await fs.stat(hit.file);
  return { file: hit.file, size: stat.size, summary: await summarize(hit.file, id, stat) };
}

export async function readSession(id, bytes = 1048576) {
  const s = await findSession(id);
  if (!s) return null;
  const rows = await tail(s.file, s.size, bytes);
  return { ...s.summary, messages: messages(rows), activity: activity(rows), local: rows.map((r) => ({ ...localRow(r), at: Date.parse(r.timestamp) || 0 })).filter((r) => r.kind) };
}

const blockText = (c) => (typeof c === 'string' ? c : (c || []).map((b) => (b.type === 'text' ? b.text : `[${b.type}]`)).join('\n'));

const PICTURE = /^image\/(png|jpeg|gif|webp)$/;
const LINES = 400;
const isPicture = (b) => b?.type === 'image' && b.source?.type === 'base64' && PICTURE.test(b.source.media_type);

function pictures(r) {
  const c = r.message?.content, out = [];
  (Array.isArray(c) ? c : []).forEach((b, i) => {
    if (isPicture(b)) out.push({ ref: `${r.uuid}:${i}`, source: b.source });
    else if (b.type === 'tool_result' && Array.isArray(b.content)) b.content.forEach((x, k) => isPicture(x) && out.push({ ref: `${r.uuid}:${i}:${k}`, source: x.source }));
  });
  return out;
}

export function diffOf(t) {
  if (!t || typeof t !== 'object') return null;
  const list = Array.isArray(t.structuredPatch) && t.structuredPatch.length ? [{ filePath: t.filePath, hunks: t.structuredPatch }] : t.bashEditDiff?.files;
  if (!Array.isArray(list) || !list.length) return null;
  const files = list.filter((f) => typeof f.filePath === 'string').map((f) => {
    let left = LINES;
    const all = Array.isArray(f.hunks) ? f.hunks : [], hunks = [];
    for (const x of all) {
      if (left <= 0) break;
      hunks.push({ oldStart: x.oldStart, newStart: x.newStart, lines: (x.lines || []).slice(0, left) });
      left -= x.lines?.length || 0;
    }
    return { path: f.filePath, hunks, isNew: !!f.created, gone: !!f.deleted, cut: left < 0 || hunks.length < all.length };
  });
  return { files, more: t.bashEditDiff?.moreFiles || 0 };
}

const shellFiles = (t) => {
  const d = t?.bashEditDiff;
  return d && !d.shared ? [...new Set([...(d.changedFiles || []), ...(d.files || []).map((f) => f.filePath)])].filter((f) => typeof f === 'string') : [];
};

export async function readPicture(id, ref) {
  if (!/^[\w-]{8,64}:\d+(:\d+)?$/.test(ref || '')) return null;
  const s = await findSession(id);
  if (!s) return null;
  const key = Buffer.from(`"uuid":"${ref.split(':')[0]}"`), handle = await fs.open(s.file);
  try {
    let end = s.size, rest = Buffer.alloc(0);
    while (end > 0) {
      const start = Math.max(0, end - 8388608), buf = Buffer.alloc(end - start);
      await handle.read(buf, 0, buf.length, start);
      const all = Buffer.concat([buf, rest]), cut = start ? all.indexOf(10) + 1 : 0;
      if (start && !cut) {
        rest = all;
        end = start;
        if (rest.length > 67108864) return null;
        continue;
      }
      for (let at = all.indexOf(key, cut); at >= 0; at = all.indexOf(key, at + 1)) {
        const from = all.lastIndexOf(10, at) + 1, to = all.indexOf(10, at);
        const [row] = parseLines(all.toString('utf8', from, to < 0 ? all.length : to));
        const hit = row && !row.isSidechain && pictures(row).find((p) => p.ref === ref);
        if (hit) return { type: hit.source.media_type, data: Buffer.from(hit.source.data, 'base64') };
      }
      rest = all.subarray(0, cut);
      end = start;
    }
  } finally {
    await handle.close();
  }
  return null;
}

export function outputEntries(rows) {
  const out = [];
  for (const r of rows) {
    const local = localRow(r);
    if (local) {
      out.push({ key: `${r.uuid}:0`, kind: local.kind, text: local.text, at: Date.parse(r.timestamp) || 0 });
      continue;
    }
    if ((r.type !== 'user' && r.type !== 'assistant') || r.isSidechain || r.isMeta) continue;
    const c = r.message?.content;
    const pics = pictures(r);
    const blocks = typeof c === 'string' ? [{ type: 'text', text: c }] : c || [];
    blocks.forEach((b, i) => {
      const add = (kind, text, extra) => out.push({ key: `${r.uuid}:${i}`, kind, text, at: Date.parse(r.timestamp) || 0, ...extra });
      if (b.type === 'text') {
        const text = r.type === 'user' ? commandOf(b.text)?.text || clean(b.text) : b.text;
        if (text.trim()) add(r.type === 'user' ? 'you' : 'text', text);
      } else if (isPicture(b)) {
        add('picture', '', { ref: `${r.uuid}:${i}` });
      } else if (b.type === 'tool_use') {
        add('call', b.name === 'Bash' ? b.input?.command || '' : JSON.stringify(b.input, null, 2), { name: b.name, id: b.id, input: b.input });
      } else if (b.type === 'tool_result') {
        const mine = pics.filter((p) => p.ref.startsWith(`${r.uuid}:${i}:`)).map((p) => p.ref), diff = diffOf(r.toolUseResult), files = shellFiles(r.toolUseResult);
        const d = r.permissionDecision, by = d?.decision === 'accept' && (/^user/.test(d.source) ? 'you' : d.reasonType === 'classifier' ? 'auto mode' : null);
        add('result', blockText(mine.length ? b.content.filter((x) => !isPicture(x)) : b.content), { id: b.tool_use_id, error: !!b.is_error, ...(mine.length && { pictures: mine }), ...(diff && { diff }), ...(files.length && { files }), ...(by && { by }) });
      }
    });
  }
  return out;
}

export function pendingTools(entries) {
  const done = new Set(entries.filter((e) => e.kind === 'result').map((e) => e.id));
  const from = entries.findLastIndex((e) => e.kind === 'you');
  return entries.slice(from + 1).filter((e) => e.kind === 'call' && !done.has(e.id));
}

export async function readOutput(id, { bytes = 1048576, seen = -1, atLeast = 0 } = {}) {
  const s = await findSession(id);
  if (!s) return null;
  if (s.size === seen) return { size: s.size, same: true };
  let rows = await tail(s.file, s.size, bytes), entries = outputEntries(rows);
  while (atLeast && s.size > bytes && bytes < 33554432 && entries.filter((e) => e.kind === 'you' || e.kind === 'text').length < atLeast) {
    bytes = Math.min(bytes * 3, 33554432);
    rows = await tail(s.file, s.size, bytes);
    entries = outputEntries(rows);
  }
  return {
    size: s.size, bytes, more: s.size > bytes, title: s.summary.title, cwd: s.summary.cwd, updatedAt: s.summary.updatedAt, entries,
    pending: pendingTools(entries).map((e) => e.id), model: rows.findLast((r) => r.type === 'assistant' && r.message?.model)?.message.model || null,
    mode: lastOf(rows, 'permission-mode', 'permissionMode') || null,
  };
}
