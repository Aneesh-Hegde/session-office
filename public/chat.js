import { h, api, ago, dialog, folder } from './ui.js';
import { markdown } from './markdown.js';
import { patches } from './diff.js';
import { createPictures, hasPictures } from './pictures.js';
import { createSlash } from './slash.js';
import { createCancel, createRecall, prompts, remember } from './recall.js';
import { portrait } from './sprites.js';

const LINES = 4;
const MODES = { default: 'asks before acting', manual: 'asks before acting', acceptEdits: 'may edit files', plan: 'plan mode', auto: 'auto mode', bypassPermissions: 'never asks', dontAsk: 'never asks' };
export const PERMISSIONS = [['usual', 'My usual settings'], ['plan', 'Plan only, change nothing'], ['edits', 'May edit files'], ['auto', 'Auto mode']];
export const statusOf = (w) => (w.waitingFor ? 'waiting' : w.report ? 'report' : w.resting ? 'resting' : w.status);
export const STATUS = { waiting: 'Needs an answer', report: 'Finished', busy: 'Working', idle: 'Free', resting: 'Resting' };
const RANK = { waiting: 0, report: 1, busy: 2, idle: 3, resting: 4 };
export const byUrgency = (a, b) => RANK[statusOf(a)] - RANK[statusOf(b)] || a.name.localeCompare(b.name);

export const savedPermission = () => {
  try {
    return localStorage.permission;
  } catch {
    return 'usual';
  }
};
const drafts = new Map();
export const hasDrafts = () => hasPictures() || [...drafts.values()].some((d) => d.trim());

function folded(text, cls = '') {
  const lines = text.replace(/\n+$/, '').split('\n');
  const long = lines.length > LINES || text.length > 600;
  const short = lines.slice(0, LINES).join('\n').slice(0, 600);
  const pre = h('pre', { class: cls }, long ? short : text);
  if (!long) return [pre];
  const label = lines.length > LINES ? `… +${lines.length - LINES} lines` : '… show all';
  const more = h('button', { class: 'more', type: 'button', 'aria-expanded': 'false', onclick: () => set(more.getAttribute('aria-expanded') === 'false') }, label);
  const set = (open) => {
    pre.textContent = open ? text : short;
    more.textContent = open ? 'Show less' : label;
    more.setAttribute('aria-expanded', String(open));
  };
  more.expand = set;
  return [pre, more];
}

const span = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s` : `${Math.round(ms / 1000)}s`);
const SHOWN = 3;

export function gallery(id, refs) {
  const src = (ref) => `/api/picture/${id}?ref=${encodeURIComponent(ref)}`;
  const big = (at) => {
    const img = h('img', { alt: 'Image from the session' }), count = h('p', {});
    const show = (to) => {
      at = (to + refs.length) % refs.length;
      img.src = src(refs[at]);
      count.textContent = refs.length > 1 ? `${at + 1} of ${refs.length}. Arrow keys move.` : '';
    };
    const d = dialog('Image', img, count, h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => d.close() }, '×'));
    d.classList.add('photo');
    d.onkeydown = (e) => {
      const step = { ArrowRight: 1, l: 1, ArrowLeft: -1, h: -1 }[e.key];
      if (step) show(at + step);
    };
    show(at);
  };
  const photo = (ref, i) => h('button', { type: 'button', class: 'thumb', 'aria-label': `Open image ${i + 1}`, 'data-tip': 'See this image in full size', onclick: () => big(i) }, h('img', { src: src(ref), alt: '', loading: 'lazy' }));
  const box = h('div', { class: 'pics' }, refs.slice(0, SHOWN).map(photo));
  if (refs.length > SHOWN) {
    const rest = refs.length - SHOWN, more = h('button', { type: 'button', class: 'more', onclick: () => more.replaceWith(...refs.slice(SHOWN).map((r, i) => photo(r, i + SHOWN))) }, `… +${rest} image${rest === 1 ? '' : 's'}`);
    box.append(more);
  }
  return box;
}

export const shortPath = (cwd) => (file) => (cwd && file.startsWith(`${cwd}/`) ? file.slice(cwd.length + 1) : file.replace(/^\/(Users|home)\/[^/]+\//, '~/'));

export function summary(name, input = {}) {
  if (name === 'Bash') return input.command || '';
  if (name === 'AskUserQuestion') return (input.questions || []).map((q) => q.question).join('\n');
  if (name === 'ExitPlanMode' && input.plan) return input.plan;
  if (input.file_path || input.notebook_path) return input.file_path || input.notebook_path;
  const main = input.pattern || input.query || input.url || input.skill || input.description;
  if (typeof main === 'string') return main;
  return Object.keys(input).length ? JSON.stringify(input) : '';
}

const NAMES = { AskUserQuestion: '', ExitPlanMode: 'Plan' };
const questions = (input) => (input.questions || []).map((q) => [q.question, ...(q.options || []).map((o, i) => `  ${i + 1}. ${o.label}${o.description ? `: ${o.description}` : ''}`)].join('\n')).join('\n\n');
export function wanted(t) {
  const name = NAMES[t.name] ?? t.name.replace(/^mcp__/, ''), text = (t.name === 'AskUserQuestion' && questions(t.input || {})) || summary(t.name, t.input);
  return h('pre', {}, name && h('b', {}, name), name && text && (text.includes('\n') ? '\n' : '  '), text);
}

export function waitsFor(w, tools, loaded) {
  if (!loaded) return 'is waiting for you. Reading what it wants…';
  if (w.waitingFor === 'permission prompt') return 'needs a permission that has to be given in its terminal tab.';
  if (!tools.length) return 'is asking you something. The question can only be seen in its terminal tab until you answer it.';
  return `${tools.some((t) => t.name === 'AskUserQuestion') ? 'is asking you something' : 'is waiting for you before it goes on'}. Answer it in its terminal tab.`;
}

export function details(name, input = {}) {
  const mark = (sign, s) => String(s).split('\n').map((l) => `${sign} ${l}`).join('\n');
  const edits = name === 'Edit' ? [input] : name === 'MultiEdit' ? input.edits || [] : [];
  if (edits.length) return edits.flatMap((e) => [...folded(mark('-', e.old_string ?? ''), 'del'), ...folded(mark('+', e.new_string ?? ''), 'add')]);
  if (name === 'Write') return folded(mark('+', input.content ?? ''), 'add');
  if (name === 'TodoWrite') return [h('ul', { class: 'todo' }, (input.todos || []).map((t) => h('li', { class: t.status }, t.content)))];
  return [];
}

export function createChat({ actions, state, notice, openChat, openHire, close, onSent, find, loadSessions }) {
  return function chat(id, alive, reading) {
    const rail = h('div', { class: 'rail' });
    const top = h('header');
    const log = h('div', { class: 'log', tabindex: 0, 'aria-label': 'Conversation' });
    const working = h('p', { class: 'working', hidden: true });
    const ask = h('div', { class: 'ask', hidden: true });
    const box = h('textarea', { name: 'prompt', rows: 1, 'aria-label': 'Message', placeholder: 'Type a message' });
    const go = h('button', { class: 'btn main' }, 'Send');
    const permission = h('select', { 'aria-label': 'Permissions', onchange: () => { try { localStorage.permission = permission.value; } catch {} } }, PERMISSIONS.map(([v, t]) => h('option', { value: v, selected: v === savedPermission() }, t)));
    const kinds = h('datalist', { id: 'kinds' });
    const kind = h('input', { class: 'kind', list: 'kinds', 'aria-label': 'Category', maxlength: 24, autocomplete: 'off', onfocus: () => {
      kinds.replaceChildren(...[...new Set(state.sessions.map((s) => s.category))].sort().map((c) => h('option', { value: c })));
      kind.value = '';
    }, onblur: () => showKind(), onchange: async () => {
      const category = kind.value;
      if (!category.trim()) return;
      try {
        await api(`sessions/${id}/category`, { category });
        await loadSessions();
        notice(`Moved to ${state.sessions.find((s) => s.id === id)?.category || category}.`);
      } catch (e) {
        notice(e.message);
      }
      showKind();
    }, onkeydown: (e) => {
      if (e.key === 'Enter') box.focus();
    } });
    const showKind = () => {
      if (document.activeElement !== kind) kind.value = state.sessions.find((s) => s.id === id)?.category || 'Other';
    };
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    let out = null, size = -1, bytes = 4194304, keys = new Set(), calls = new Map(), reads = null, expandAll = false, sending = false, tried = false, pid = 0;
    let railKey = '', topKey = '', askKey = '', askedAt = 0, replies = {};
    const worker = () => state.byId.get(id);
    const attempt = async (path, data = {}) => {
      try {
        await api(path, data);
      } catch (e) {
        notice(e.message);
      }
    };

    const recapBox = h('div', { class: 'recap', hidden: true });
    let recapping = false;
    const recap = async () => {
      if (recapping) return;
      recapping = true;
      recapBox.hidden = false;
      recapBox.replaceChildren(h('p', {}, 'Reading the conversation…'));
      try {
        const { text } = await api(`recap/${id}`, {});
        recapBox.replaceChildren(...text.trim().split(/\n+/).map((l) => h('p', {}, l)), h('button', { class: 'link', type: 'button', onclick: () => (recapBox.hidden = true) }, 'Hide'));
      } catch (e) {
        recapBox.hidden = true;
        notice(e.message);
      }
      recapping = false;
    };
    const flag = h('p', { class: 'flag', hidden: true });
    const review = h('div', { class: 'review', hidden: true });
    let jobsKey = '';

    const markRead = async () => {
      const r = worker()?.report;
      if (!r) return notice('There is no unread answer here.');
      try {
        await api(`workers/${id}/acknowledge`, { at: r.at });
        notice('Marked as read.');
      } catch (e) {
        notice(e.message);
      }
    };

    const grow = () => {
      box.style.height = 'auto';
      box.style.height = `${Math.min(box.scrollHeight + 2, 220)}px`;
    };
    box.value = drafts.get(id) || '';
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const prompt = box.value;
        if ((!prompt.trim() && !pics.count()) || sending || go.disabled) return;
        sending = true;
        error.hidden = true;
        refresh();
        try {
          const { ids, clear } = await pics.upload();
          const w = await api('tasks', { sessionId: id, prompt, permission: permission.value, pictures: ids });
          clear();
          remember(id, prompt);
          drafts.delete(id);
          box.value = '';
          onSent(id);
          const end = { quiet: 'Sent, but nothing has come back yet. Check its tab.', closed: 'That closed the session.' }[w.command];
          if (end) notice(end);
          if (w.queued) notice('Queued. It will be read as soon as the session gets to it.');
        } catch (err) {
          error.textContent = err.message;
          error.hidden = false;
        }
        sending = false;
        if (!alive()) return;
        grow();
        refresh();
        load();
      },
    }, h('span', { class: 'prompt', 'aria-hidden': 'true' }, '>'), box);
    const talk = h('div', { class: 'talk' });
    const pics = createPictures({ key: id, box, target: talk, notice, send: () => (go.disabled ? notice(`${box.placeholder}. Your pictures are kept.`) : form.requestSubmit(go)) });
    form.append(...pics.button, go);
    const changed = () => {
      drafts.set(id, box.value);
      grow();
    };
    const slash = createSlash({ id, box, changed, send: () => form.requestSubmit(go) });
    box.oninput = () => {
      changed();
      slash.draw();
    };
    const edited = () => {
      changed();
      slash.hide();
    };
    const cancel = createCancel({ id, box, worker, changed: edited, notice, stop: () => attempt(`workers/${id}/stop`) });
    const recall = createRecall({ box, past: () => prompts(id, out?.entries), changed: edited });
    box.onkeydown = (e) => {
      if (cancel(e) || slash.key(e) || recall(e)) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit(go);
      }
    };

    const expand = h('button', { class: 'link', type: 'button', 'aria-pressed': 'false', onclick: () => {
      expandAll = !expandAll;
      expand.setAttribute('aria-pressed', String(expandAll));
      expand.textContent = expandAll ? 'Collapse all' : 'Expand all';
      for (const m of log.querySelectorAll('.more')) m.expand?.(expandAll);
    } }, 'Expand all');
    const earlier = h('button', { class: 'link', type: 'button', hidden: true, onclick: () => {
      bytes *= 4;
      size = -1;
      load(true);
    } }, 'Load earlier messages');

    const footer = h('div', { class: 'foot' }, h('span', {}), h('button', { class: 'link', type: 'button', onclick: recap }, 'Catch me up (c)'), h('button', { class: 'link', type: 'button', onclick: () => actions.remind(id) }, 'Remind me'), h('button', { class: 'link', type: 'button', onclick: () => actions.chain(id) }, 'When done…'), h('button', { class: 'link', type: 'button', onclick: () => actions.leads.askFor(id) }, 'Get it reviewed'), h('button', { class: 'link', type: 'button', onclick: () => actions.changes(id) }, 'See changes'), h('button', { class: 'link', type: 'button', onclick: () => actions.handover(id) }, 'Hand over'), h('label', {}, 'Category', kind), kinds, permission, earlier, expand);

    function drawReads(g) {
      const n = g.ids.size;
      g.title.replaceChildren('Read ', h('b', {}, n), n === 1 ? ' file' : ' files');
      if (g.pics.length) g.photos.replaceChildren(gallery(id, g.pics));
    }

    function addRead(e) {
      if (!reads) {
        const list = h('div', { class: 'reads-list', hidden: true }), title = h('span'), photos = h('div');
        const open = h('button', { type: 'button', class: 'reads-title', 'aria-expanded': 'false', 'data-tip': 'Show or hide which files', onclick: () => {
          list.hidden = !list.hidden;
          open.setAttribute('aria-expanded', String(!list.hidden));
        } }, title);
        reads = { ids: new Set(), pics: [], list, title, photos };
        log.append(h('div', { class: 'item reads' }, h('i', {}, '⏺'), h('div', {}, open, list, photos)));
      }
      const result = h('div', { class: 'result' }), el = h('div', { class: 'read call' }, h('p', {}, shortPath(out?.cwd)(summary(e.name, e.input))), result);
      reads.ids.add(e.id);
      reads.list.append(el);
      calls.set(e.id, { el, result, group: reads });
      drawReads(reads);
    }

    function add(e) {
      if (e.kind === 'call' && e.name === 'Read') return addRead(e);
      if (e.kind !== 'result') reads = null;
      if (e.kind === 'picture') return log.append(gallery(id, [e.ref]));
      if (e.kind === 'said') return log.append(h('div', { class: 'result' }, folded(e.text)));
      if (e.kind === 'you' || e.kind === 'command') return log.append(h('div', { class: 'you' }, h('span', { 'aria-hidden': 'true' }, '>'), h('pre', {}, e.text)));
      if (e.kind === 'text') return log.append(h('div', { class: 'item' }, h('i', {}, '⏺'), h('div', { class: 'md', html: markdown(e.text) })));
      if (e.kind === 'call') {
        const result = h('div', { class: 'result' });
        const el = h('div', { class: 'item call', 'data-tool': e.id }, h('i', {}, '⏺'),
          h('div', {}, h('div', { class: 'what' }, h('b', {}, e.name.replace(/^mcp__/, '')), folded(summary(e.name, e.input))), details(e.name, e.input), result));
        calls.set(e.id, { el, result, before: el.querySelectorAll('.what ~ :not(.result)'), wait: e.input?.timeout });
        return log.append(el);
      }
      const call = calls.get(e.id);
      const shown = !!(e.pictures || e.diff);
      const body = [...(e.text || !shown ? folded(e.text || '(no output)') : []), ...(e.diff ? patches(e.diff, shortPath(out?.cwd)) : []), ...(e.pictures && !call?.group ? [gallery(id, e.pictures)] : [])];
      const notes = [call?.wait && `(timeout ${span(call.wait)})`, e.by && `Allowed by ${e.by}`].filter(Boolean);
      if (!call?.group && notes.length) body.push(h('p', { class: 'cut' }, notes.join('\n')));
      if (!call) return log.append(h('div', { class: 'result' }, body));
      if (e.diff) for (const x of call.before || []) x.remove();
      if (call.group && e.pictures) {
        call.group.pics.push(...e.pictures);
        drawReads(call.group);
      }
      call.el.classList.add(e.error ? 'failed' : 'done');
      call.result.replaceChildren(...body);
    }

    async function load(older) {
      try {
        const o = await api(`output/${id}?bytes=${bytes}&seen=${size}`);
        if (!alive() || o.same) return;
        const first = size === -1;
        const below = log.scrollHeight - log.scrollTop;
        const atEnd = below - log.clientHeight < 80;
        size = o.size;
        out = o;
        bytes = Math.max(bytes, o.bytes || 0);
        if (first) {
          log.replaceChildren();
          keys = new Set();
          calls = new Map();
          reads = null;
        }
        for (const e of o.entries) {
          if (keys.has(e.key)) continue;
          keys.add(e.key);
          add(e);
        }
        if (expandAll) for (const m of log.querySelectorAll('.more[aria-expanded=false]')) m.expand?.(true);
        earlier.hidden = !o.more || bytes >= 33554432;
        if (older) log.scrollTop = log.scrollHeight - below;
        else if (first || atEnd) log.scrollTop = log.scrollHeight;
        refresh();
      } catch (e) {
        if (alive() && size === -1) log.replaceChildren(h('p', { class: 'hint' }, worker()?.status === 'busy' ? 'Getting started…' : e.message));
        if (alive() && !tried) {
          tried = true;
          refresh();
        }
      }
    }

    function drawRail() {
      const list = [...state.workers].sort(byUrgency);
      const key = JSON.stringify(list.map((w) => [w.id, w.name, statusOf(w), w.number, w.resting && ago(w.lastUsed)]));
      if (key === railKey) return;
      railKey = key;
      const focused = rail.contains(document.activeElement) && document.activeElement.dataset.id;
      const at = rail.scrollTop;
      rail.replaceChildren(h('div', { class: 'tools' }, h('button', { class: 'btn', onclick: openHire }, 'New'), h('button', { class: 'btn', onclick: find }, 'Search')), ...list.map((w) =>
        h('button', { class: 'who', 'data-id': w.id, 'aria-current': w.id === id ? 'true' : null, onclick: () => openChat(w.id) },
          h('i', { class: `led ${statusOf(w)}` }), h('span', {}, h('strong', {}, w.name), h('small', {}, w.resting ? `Resting, used ${ago(w.lastUsed)}` : STATUS[statusOf(w)])), w.number && h('kbd', {}, w.number))));
      rail.scrollTop = at;
      if (focused) rail.querySelector(`[data-id="${focused}"]`)?.focus();
    }

    function drawTop(w) {
      const name = w?.name || out?.title || state.sessions.find((s) => s.id === id)?.title || 'Session';
      const cwd = w?.cwd || out?.cwd;
      const where = !w ? (out ? `Saved, last used ${ago(out.updatedAt)}` : 'Saved') : { terminal: 'Open in your terminal', background: w.pid ? 'Background session' : 'Background session, not running', office: 'Runs in the office' }[w.source];
      const key = JSON.stringify([name, where, cwd, w?.status, w?.source, w?.pid, w?.report?.at]);
      if (key === topKey) return;
      topKey = key;
      const btn = (text, onclick, cls = '') => h('button', { class: `btn ${cls}`, type: 'button', onclick }, text);
      top.replaceChildren(portrait(id), h('div', {}, h('h2', { tabindex: -1 }, name), h('p', {}, [where, cwd && `in ${folder(cwd)}`].filter(Boolean).join(', '))),
        ...[w?.report && btn('Mark as read (r)', markRead, 'main'), w?.pid && w.source !== 'office' && btn('Show tab', () => attempt(`workers/${id}/show`)),
          w && w.status !== 'busy' && btn('Let go (X)', () => actions.letGo(id)),
          h('button', { class: 'close', 'aria-label': 'Close', onclick: close }, '×')].filter(Boolean));
    }

    function drawAsk(w) {
      const pending = (out?.pending || []).map((p) => out.entries.findLast((e) => e.id === p && e.kind === 'call')).filter(Boolean);
      const tool = pending.length === 1 ? pending[0] : null;
      const r = w?.report;
      const denied = r?.denied?.length;
      const key = JSON.stringify([w?.waitingFor, !!out, pending.map((t) => t.id), r?.at, denied, tried]);
      if (key === askKey) return;
      askKey = key;
      askedAt = Date.now();
      replies = {};
      const reply = (toolId, choice) => async () => {
        for (const b of ask.querySelectorAll('button')) b.disabled = true;
        await attempt(`workers/${id}/answer`, { toolId, choice });
        setTimeout(() => {
          for (const b of ask.querySelectorAll('button')) b.disabled = false;
        }, 2500);
      };
      const btn = (text, onclick, cls = '') => h('button', { class: `btn ${cls}`, type: 'button', onclick }, text);
      const tab = btn('Show tab', () => attempt(`workers/${id}/show`));
      let body = [];
      if (w?.waitingFor) {
        const simple = w.waitingFor === 'permission prompt' && tool && !/^(AskUserQuestion|ExitPlanMode|EnterPlanMode|Agent|Task|Workflow)$/.test(tool.name);
        if (simple) replies = { yes: reply(tool.id, 'yes'), no: reply(tool.id, 'no') };
        if (simple) body = [h('strong', {}, `Allow ${tool.name.replace(/^mcp__/, '')}?`), h('pre', {}, summary(tool.name, tool.input)), h('div', { class: 'actions' }, btn('Yes, once (y)', replies.yes, 'main'), btn('No (x)', replies.no), tab)];
        else if (w.waitingFor === 'dialog open') body = [h('strong', {}, 'A Claude Code screen is open in its terminal tab. Choose there, or close it.'), h('div', { class: 'actions' }, tab, btn('Close it', async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          await attempt(`workers/${id}/stop`);
          setTimeout(() => (b.disabled = false), 2500);
        }))];
        else body = [h('strong', {}, `This session ${waitsFor(w, pending, out || tried)}`), ...pending.map(wanted), h('div', { class: 'actions' }, tab)];
      } else if (r?.reminder) {
        body = [h('strong', {}, `Reminder: ${r.text}`)];
      } else if (r && (!r.ok || denied) && w.source === 'office') {
        body = [!r.ok && h('strong', {}, r.text), denied && h('strong', {}, `Not allowed to: ${r.denied.join(', ')}. Choose wider permissions and ask again if that is fine with you.`)].filter(Boolean);
      }
      ask.replaceChildren(...body);
      ask.hidden = !body.length;
    }

    function drawWorking(w) {
      working.hidden = w?.status !== 'busy';
      if (working.hidden) return;
      const since = out?.entries.findLast((e) => e.kind === 'you' || e.kind === 'command')?.at;
      const s = since ? Math.max(0, Math.round((Date.now() - since) / 1000)) : 0;
      const time = s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
      working.replaceChildren(h('span', {}, `✻ ${w.activity || 'Working'}… (${time})`), h('button', { class: 'link', type: 'button', onclick: () => attempt(`workers/${id}/stop`) }, 'Stop'));
    }

    function refresh() {
      const w = worker();
      const typed = !!w?.pid && w.source !== 'office';
      const follow = !w && pid && state.workers.find((x) => x.pid === pid && x.id !== id);
      if (follow && !sending) {
        pid = 0;
        notice('This tab moved to another conversation. The last one is in the server room.');
        return openChat(follow.id);
      }
      if (typed) pid = w.pid;
      drawRail();
      drawTop(w);
      drawAsk(w);
      drawWorking(w);
      const others = state.clashes.filter((c) => c.sessions.includes(id)).map((c) => `${c.sessions.filter((x) => x !== id).map(actions.nameOf).join(' and ')} ${c.sessions.length > 2 ? 'are' : 'is'} also changing ${c.files.length ? `${c.files.join(', ')} in ` : ''}${c.repo}.`);
      const next = state.chains.filter((c) => c.from === id).map((c) => c.error || (c.state === 'ready' ? 'Its answer is waiting to be passed on.' : `When this finishes, its answer goes to ${c.steps[0].sessionId ? actions.nameOf(c.steps[0].sessionId) : 'a new session'}.`));
      flag.textContent = [state.alerts[id] && `${state.alerts[id].text}.`, ...others, ...next].filter(Boolean).join(' ');
      flag.hidden = !flag.textContent;
      const jobs = actions.leads.of(id), jobsNow = JSON.stringify([jobs, jobs.map(actions.leads.says)]);
      if (jobsNow !== jobsKey) {
        jobsKey = jobsNow;
        review.replaceChildren(...jobs.map((j) => h('div', {}, h('p', {}, actions.leads.says(j)), h('div', { class: 'actions' }, actions.leads.buttons(j)))));
        review.hidden = !jobs.length;
      }
      const blocked = !!w?.waitingFor || (!typed && w?.status === 'busy');
      go.disabled = blocked || sending;
      go.textContent = sending ? 'Sending' : 'Send';
      box.readOnly = sending;
      box.placeholder = w?.waitingFor ? 'Answer the question above first' : blocked ? 'You can send the next message when this is done' : 'Type a message. Enter sends, ↑ brings back old ones, / shows commands';
      permission.hidden = typed;
      const model = out?.model?.replace(/^claude-/, '').replace(/-(\d+)-(\d+).*$/, ' $1.$2');
      const info = [model, typed && MODES[out?.mode]].filter(Boolean).join(', ');
      footer.firstChild.textContent = info;
      showKind();
    }

    talk.append(top, flag, review, recapBox, log, working, ask, error, pics.tray, slash.menu, form, footer);
    refresh();
    log.append(h('p', { class: 'hint' }, 'Loading the conversation…'));
    const loop = async () => {
      if (!alive()) return;
      await load();
      drawWorking(worker());
      setTimeout(loop, 1000);
    };
    loop();
    setTimeout(() => alive() && (grow(), reading || box.focus()));
    return { nodes: [h('div', { class: 'chat' }, rail, talk)], refresh, keys: {
      type: () => box.focus(),
      cancel,
      scroll(to) {
        const page = log.clientHeight / 2;
        if (to === 'top') log.scrollTop = 0;
        else if (to === 'bottom') log.scrollTop = log.scrollHeight;
        else log.scrollTop += { down: 60, up: -60, halfdown: page, halfup: -page }[to];
      },
      answer(choice) {
        if (!replies[choice]) return notice('There is nothing to allow or refuse here.');
        if (Date.now() - askedAt < 700) return notice('That request just appeared. Read it, then press the key again.');
        if (ask.querySelector('button')?.disabled) return;
        replies[choice]();
      },
      read: markRead,
      recap,
      expand: () => expand.click(),
      tab: () => (worker()?.pid ? attempt(`workers/${id}/show`) : notice('This session has no terminal tab.')),
    } };
  };
}
