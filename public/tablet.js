import { createPictures } from './pictures.js';
import { h, api, ago, dialog, folder } from './ui.js';
import { markdown } from './markdown.js';
import { portrait } from './sprites.js';
import { diffTable, parseHunks, patches } from './diff.js';
import { byUrgency, details, gallery, savedPermission, shortPath, STATUS, statusOf, summary, waitsFor, wanted } from './chat.js';
import { createCancel, createRecall, prompts, remember } from './recall.js';
import { firstBranch, firstMessage, leaders, mergeCommands } from './merge.js';

const SPECIAL = /^(AskUserQuestion|ExitPlanMode|EnterPlanMode|Agent|Task|Workflow)$/;
const PAUSE = 400;
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const btn = (text, onclick, cls = '', extra = {}) => h('button', { type: 'button', class: `tb ${cls}`, onclick, ...extra }, text);
export const monthName = (m) => new Date(`${m}-15T12:00`).toLocaleDateString(undefined, { month: 'long' });

export function createTablet({ state, notice, actions, openChat }) {
  let d = null, live = null;

  const attempt = async (path, data = {}) => {
    try {
      return (await api(path, data)) || {};
    } catch (e) {
      notice(e.message);
      return null;
    }
  };

  function open(channel = 'approvals', id = null) {
    if (d?.open) return live.go(channel, id);
    const side = h('nav', { 'aria-label': 'Channels' }), title = h('header', { class: 'bar' }), body = h('div', { class: 'feed', tabindex: -1 }), foot = h('div', { class: 'compose' });
    const outs = new Map(), sent = new Set();
    let now = { channel, id }, token = 0, at = 0, cards = [], shownAt = 0, shownKey = '', sideKey = '', merging = [], halt = null, refresh = () => {};
    const talk = (sid) => {
      d.close();
      openChat(sid);
    };

    const asking = () => state.workers.filter((w) => w.waitingFor);
    const unread = () => state.workers.filter((w) => w.report && !w.waitingFor).sort((a, b) => a.report.at - b.report.at);
    const toolsOf = (w) => {
      const o = outs.get(w.id);
      return (o?.pending || []).map((p) => o.entries.findLast((e) => e.kind === 'call' && e.id === p)).filter(Boolean);
    };
    const toolOf = (w) => {
      const tools = toolsOf(w);
      return tools.length === 1 ? tools[0] : null;
    };

    async function read(sid) {
      const had = outs.get(sid);
      const o = await api(`output/${sid}?bytes=1048576&seen=${had?.size ?? -1}`).catch(() => null);
      if (!o && !outs.has(sid)) return outs.set(sid, null), true;
      if (!o || o.same) return false;
      outs.set(sid, o);
      return true;
    }

    function select(i) {
      if (!cards.length) return;
      at = Math.max(0, Math.min(cards.length - 1, i));
      const card = cards[at];
      if (card.key !== shownKey) {
        shownKey = card.key;
        shownAt = Date.now();
      }
      for (const c of cards) c.el.setAttribute('aria-current', String(c === card));
      card.el.scrollIntoView({ block: 'nearest' });
    }

    function deal(list, empty) {
      const old = shownKey, was = at;
      cards = list;
      body.replaceChildren(...(list.length ? list.map((c) => c.el) : [empty]));
      if (!list.length) return (shownKey = '');
      const same = list.findIndex((c) => c.key === old);
      select(same < 0 ? was : same);
    }

    async function say(sid, text, pictures) {
      const w = state.byId.get(sid), name = w?.name || actions.nameOf(sid);
      if (w?.waitingFor) return notice(`${name} is waiting for an answer to its question first.`), false;
      if (sent.has(sid)) return false;
      sent.add(sid);
      const r = await attempt('tasks', { sessionId: sid, prompt: text, permission: savedPermission(), pictures });
      sent.delete(sid);
      if (r) notice(r.queued ? `Queued for ${name}.` : `Sent to ${name}.`);
      return !!r;
    }

    const chips = (sid) => h('div', { class: 'quick' }, state.replies.map((t, i) => h('button', { type: 'button', class: 'chip-reply', 'data-tip': `Send this now (${i + 1})`, onclick: () => say(sid, t) }, h('kbd', {}, i + 1), h('span', {}, t))));
    const empty = (head, text) => h('div', { class: 'none' }, h('h3', {}, head), h('p', {}, text));
    const who = (w, note, ...right) => h('header', {}, portrait(w.id, 3), h('div', {}, h('strong', {}, w.name), h('span', {}, note)), ...right);

    function approval(w) {
      const tool = toolOf(w), why = waitsFor(w, toolsOf(w), outs.has(w.id)), simple = w.waitingFor === 'permission prompt' && tool && !SPECIAL.test(tool.name), screen = w.waitingFor === 'dialog open';
      const answer = (choice) => async () => {
        for (const b of el.querySelectorAll('button')) b.disabled = true;
        if (await attempt(`workers/${w.id}/answer`, { toolId: tool.id, choice })) notice(choice === 'yes' ? `Allowed for ${w.name}.` : `Refused for ${w.name}.`);
        setTimeout(() => {
          for (const b of el.querySelectorAll('button')) b.disabled = false;
        }, 2500);
      };
      const tab = btn('Show tab', () => attempt(`workers/${w.id}/show`));
      const el = h('article', { class: 'card' }, who(w, `in ${folder(w.cwd)}`),
        simple ? [h('p', {}, `Wants to use `, h('b', {}, tool.name.replace(/^mcp__/, ''))), h('pre', {}, summary(tool.name, tool.input)), h('div', { class: 'more-of' }, details(tool.name, tool.input))] : h('p', {}, screen ? 'Has a Claude Code screen open in its terminal tab. Choose there, or close it.' : why[0].toUpperCase() + why.slice(1)), !simple && !screen && toolsOf(w).map((t) => [wanted(t), h('div', { class: 'more-of' }, details(t.name, t.input))]),
        h('footer', {}, simple && btn('Allow once (y)', answer('yes'), 'main'), simple && btn('Refuse (x)', answer('no')), tab, screen && btn('Close it', async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          await attempt(`workers/${w.id}/stop`);
          setTimeout(() => (b.disabled = false), 2500);
        }), btn('Open chat', () => go('dm', w.id))));
      return { key: `${w.id}:${tool?.id}`, id: w.id, el, keys: simple ? { y: answer('yes'), x: answer('no') } : {} };
    }

    function reply(w) {
      const r = w.report, read = () => attempt(`workers/${w.id}/acknowledge`, { at: r.at });
      const el = h('article', { class: 'card' }, who(w, `${r.reminder ? 'Reminder' : r.ok ? 'Finished' : 'Got stuck'} ${ago(r.at)}`), h('div', { class: 'md clip', html: markdown(r.text) }), chips(w.id),
        h('footer', {}, btn('Open chat', () => go('dm', w.id), 'main'), merging.some((m) => m.id === w.id) && btn('See changes', () => go('merge', w.id)), btn('Mark as read (r)', read)));
      return { key: `${w.id}:${r.at}`, id: w.id, el, quick: true, keys: { r: read } };
    }

    const channels = {
      approvals: {
        name: 'Approvals', about: 'Permission prompts from every session. j and k move, y allows, x refuses.', count: () => asking().length,
        show() {
          let key = '';
          const draw = () => {
            const k = JSON.stringify(asking().map((w) => [w.id, w.waitingFor, outs.has(w.id), toolsOf(w).map((t) => t.id)]));
            if (k === key) return;
            key = k;
            deal(asking().map(approval), empty('Nothing to approve', 'When a session needs a permission, it shows up here.'));
          };
          return { draw, poll: async () => (await Promise.all(asking().map((w) => read(w.id)))).some(Boolean) && draw() };
        },
      },
      replies: {
        name: 'Unread answers', about: 'Finished work you have not read. j and k move, a number sends that reply, r marks it as read.', count: () => unread().length,
        show() {
          let key = '';
          return { draw() {
            const k = JSON.stringify([unread().map((w) => [w.id, w.report.at]), state.replies, merging.map((m) => m.id)]);
            if (k === key) return;
            key = k;
            deal(unread().map(reply), empty('You are all caught up', 'Answers you have not read wait here.'));
          }, extra: btn('Edit quick replies', editReplies) };
        },
      },
      merge: { name: 'Merge desk', about: 'Finished work that is not committed yet. Nothing here runs git for you.', count: () => merging.length, show: mergeDesk },
      leaders: { name: 'Leaderboard', about: 'Sessions in the office, today.', show: board },
      month: { name: "Month's biggest task", about: 'What you spent the most days on. Its portrait hangs on the wall.', show: biggest },
      memory: { name: 'Team memory', about: 'Mistakes that keep coming back in reviews become rules for that repo.', count: () => state.memory.rules.length, show: memory },
    };

    function mergeDesk(sid) {
      const mine = token;
      let key = '', loaded = null;
      const wrap = h('div');
      body.replaceChildren(wrap);
      const list = () => {
        const rows = merging.map((m) => ({ ...m, name: actions.nameOf(m.id) }));
        wrap.replaceChildren(...(rows.length ? rows.map((m) => h('button', { type: 'button', class: 'line', onclick: () => go('merge', m.id) }, portrait(m.id, 3), h('strong', {}, m.name), h('span', {}, `${m.count} changed file${m.count === 1 ? '' : 's'} in ${m.repos.join(' and ')}`))) : [empty('Nothing to merge', 'When a free session has changed files that are not committed, it is listed here.')]));
      };
      const repo = (r, title) => {
        const picked = new Set(r.files.filter((f) => f.mine && !f.secret).map((f) => f.path));
        const branch = h('input', { type: 'text', 'aria-label': 'Branch', value: firstBranch(r, title), spellcheck: 'false' }), message = h('input', { type: 'text', 'aria-label': 'Commit message', value: firstMessage(title) });
        const commands = h('pre', { class: 'commands' }), copy = btn('Copy commands', () => navigator.clipboard.writeText(commands.textContent).then(() => notice('Copied. Paste it into a terminal.'), () => notice('The browser did not allow copying.')), 'main');
        const draw = () => {
          const files = r.files.filter((f) => picked.has(f.path)).map((f) => f.path), ready = files.length && branch.value.trim() && message.value.trim();
          copy.disabled = !ready;
          commands.textContent = ready ? mergeCommands(r, files, branch.value.trim(), message.value.trim()) : 'Tick at least one file, and write a branch and a message.';
        };
        branch.oninput = message.oninput = draw;
        const lines = (f) => {
          const hunks = parseHunks(f.diff.split('\n').slice(0, 1500).join('\n'));
          return hunks.length ? diffTable(hunks, f.path) : h('pre', {}, f.diff || 'Nothing to show for this file.');
        };
        const file = (f) => {
          const see = h('details', {}, h('summary', {}, h('span', {}, f.path), f.isNew && h('em', {}, 'new'), f.gone && h('em', {}, 'deleted'), !f.mine && h('em', { 'data-tip': 'Changed by something else: another session, a command or you' }, 'not by this session'), h('b', { class: 'add' }, `+${f.plus}`), h('b', { class: 'del' }, `-${f.minus}`)));
          see.ontoggle = () => see.open && !see.querySelector('.patch, pre') && see.append(lines(f));
          return h('div', { class: 'file' }, h('input', { type: 'checkbox', checked: picked.has(f.path), 'aria-label': `Include ${f.path}`, onchange: (e) => {
            picked[e.target.checked ? 'add' : 'delete'](f.path);
            draw();
          } }), see);
        };
        draw();
        return h('section', { class: 'repo' }, h('h3', {}, r.repo, h('span', {}, r.branch ? `on ${r.branch}` : 'not on a branch')), r.files.map(file), r.more > 0 && h('p', {}, `${r.more} more files are not shown.`),
          h('div', { class: 'two' }, h('label', {}, 'Branch', branch), h('label', {}, 'Commit message', message)), commands, copy);
      };
      const load = async () => {
        wrap.replaceChildren(h('p', { class: 'wait' }, 'Reading the changes…'));
        try {
          loaded = await api(`changes/${sid}`);
        } catch (e) {
          loaded = { repos: [] };
          notice(e.message);
        }
        if (mine !== token) return;
        const name = actions.nameOf(sid);
        wrap.replaceChildren(h('div', { class: 'back' }, btn('All changes', () => go('merge')), btn('Open chat', () => go('dm', sid)), btn('Refresh', load), loaded.repos.length > 0 && actions.leads.forSession(sid), h('strong', {}, name)), ...(loaded.repos.length ? loaded.repos.map((r) => repo(r, name)) : [empty('Everything is committed', 'No file this session edited is waiting for a commit.')]));
      };
      if (sid) load();
      return { draw() {
        if (sid || key === JSON.stringify(merging)) return;
        key = JSON.stringify(merging);
        list();
      } };
    }

    function board() {
      const mine = token;
      let by = 'written', usage = null, log = [];
      const draw = () => {
        if (!usage) return body.replaceChildren(h('p', { class: 'wait' }, 'Counting…'));
        const list = leaders(state.workers, usage, log, by), most = list[0]?.[by] || 1;
        const pick = (v, t, tip) => h('button', { type: 'button', class: 'tb', 'aria-pressed': String(by === v), 'data-tip': tip, onclick: () => {
          by = v;
          draw();
        } }, t);
        body.replaceChildren(h('div', { class: 'back' }, pick('written', 'Tokens written', 'Rank by tokens written today'), pick('done', 'Answers finished', 'Rank by answers finished today')),
          ...(list.length ? list.map((s, i) => h('button', { type: 'button', class: `line rank ${i < 3 ? 'top' : ''}`, onclick: () => go('dm', s.id) }, h('b', {}, i + 1), portrait(s.id, 3), h('strong', {}, s.name), h('span', {}, `${short(s.written)} tokens, ${s.done} finished`), h('i', { style: `width:${Math.max(1, (s[by] / most) * 100)}%` }))) : [empty('Nobody has started yet', 'The board fills up as sessions work today.')]));
      };
      const load = async () => {
        const got = await Promise.all([api('usage'), api('log')]).catch((e) => notice(e.message));
        if (!got || mine !== token) return;
        [usage, log] = got;
        draw();
      };
      draw();
      load();
      let last = Date.now();
      return { draw() {}, poll: async () => {
        if (Date.now() - last < 15000) return;
        last = Date.now();
        await load();
      } };
    }

    function biggest() {
      let key = '';
      return { draw() {
        const m = state.month, cups = [...(state.trophies || [])].reverse(), k = JSON.stringify([m, cups]);
        if (k === key) return;
        key = k;
        const [top, ...rest] = m?.list || [];
        const spent = (s) => `${s.days} day${s.days === 1 ? '' : 's'}, ${s.count} answer${s.count === 1 ? '' : 's'}`;
        const shelf = cups.length ? [h('h4', {}, 'Cups from earlier months'), ...cups.map((c) => h('div', { class: 'line' }, portrait(c.id, 3), h('strong', {}, `${monthName(c.month)} ${c.month.slice(0, 4)}`), h('span', {}, `${c.name}, ${spent(c)}`), btn('Open conversation', () => talk(c.id))))] : [];
        body.replaceChildren(...(top ? [h('article', { class: 'winner' }, h('div', { class: 'frame' }, portrait(top.id, 8)), h('div', {}, h('p', {}, `Biggest task of ${monthName(m.month)}${m.picked ? ', your choice' : ''}`), h('h3', {}, top.name), h('p', {}, spent(top)), btn('Open conversation', () => talk(top.id), 'main'))),
          h('h4', {}, 'Its latest answer'), h('div', { class: 'md clip', html: markdown(top.answer || '') }), rest.length ? h('h4', {}, 'Also this month') : '',
          ...rest.map((s) => h('div', { class: 'line' }, portrait(s.id, 3), h('strong', {}, s.name), h('span', {}, spent(s)), btn('Hang this one', () => attempt('month', { sessionId: s.id }), '', { 'data-tip': 'Make this the biggest task of the month' })))] : [empty('Nothing finished yet', 'The first finished task goes up on the wall.')]), ...shelf);
      } };
    }

    function memory() {
      let key = '', busy = false;
      const draw = () => {
        const m = state.memory, k = JSON.stringify([m, busy]);
        if (k === key) return;
        key = k;
        const ready = m.repos.filter((r) => r.enough && r.fresh);
        const rule = (r) => {
          const text = h('textarea', { rows: 2, 'aria-label': 'Rule' }, r.rule);
          return h('article', { class: 'card' }, h('p', {}, h('b', {}, r.repo), `, found in ${r.times} reviews. ${r.why}`), text, h('p', { class: 'path' }, `Goes into ${r.root}/CLAUDE.md`),
            h('footer', {}, btn('Add the rule', async () => {
              const done = await attempt(`memory/${r.id}/accept`, { text: text.value });
              if (done) notice(`Added to ${done.file}. It is not committed yet.`);
            }, 'main', { 'data-tip': "Write this line into the repo's CLAUDE.md" }), btn('Skip', () => attempt(`memory/${r.id}/remove`), '', { 'data-tip': 'Drop this suggestion' })));
        };
        const look = btn(busy ? 'Reading the reviews…' : 'Look for repeats', async () => {
          busy = true;
          draw();
          const r = await attempt('memory');
          busy = false;
          if (r) notice(r.found ? `Found ${r.found}.` : 'No mistake comes back often enough yet.');
          draw();
        }, 'main', { disabled: busy || !ready.length, 'data-tip': 'Claude compares the reviews. Uses tokens' });
        body.replaceChildren(h('div', { class: 'back' }, look, h('span', {}, ready.length ? `Ready to check: ${ready.map((r) => r.repo).join(', ')}` : 'A repo needs three reviews that found problems, and a new one since the last check.')),
          ...m.rules.map(rule), ...(m.rules.length ? [] : [empty('No suggestions yet', m.repos.length ? `Reviews so far: ${m.repos.map((r) => `${r.repo} ${r.count}`).join(', ')}.` : 'Get work reviewed by a lead. What it finds is remembered here.')]));
      };
      return { draw };
    }

    function dm(sid) {
      const box = h('textarea', { rows: 1, 'aria-label': 'Message', placeholder: 'Write a message. Enter sends' });
      let key = '', first = true;
      const opened = new Set();
      const send = async () => {
        const text = box.value.trim();
        if (box.disabled || (!text && !pics.count())) return;
        box.disabled = true;
        try {
          const { ids, clear } = await pics.upload();
          if (await say(sid, text, ids)) {
            remember(sid, text);
            box.value = '';
            clear();
          }
        } catch (e) {
          notice(e.message);
        }
        box.disabled = false;
        box.focus();
      };
      const cancel = createCancel({ id: sid, box, worker: () => state.byId.get(sid), changed() {}, notice, stop: () => attempt(`workers/${sid}/stop`) });
      const recall = createRecall({ box, past: () => prompts(sid, outs.get(sid)?.entries), changed() {} });
      halt = cancel;
      box.onkeydown = (e) => {
        if (cancel(e) || recall(e)) return;
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        send();
      };
      const quick = h('div');
      const area = h('div'), pics = createPictures({ key: `tablet:${sid}`, box, target: area, notice, send });
      area.append(pics.tray, h('div', { class: 'write' }, box, ...pics.button, btn('Send', send, 'main')));
      foot.replaceChildren(quick, area);
      const draw = () => {
        const w = state.byId.get(sid), o = outs.get(sid), k = JSON.stringify([outs.has(sid), o?.size, w?.status, w?.waitingFor, w?.activity, w?.report?.at, state.replies, toolsOf({ id: sid }).map((t) => t.id)]);
        if (k === key) return;
        key = k;
        foot.hidden = !!w?.waitingFor;
        quick.replaceChildren(chips(sid));
        const name = w?.name || actions.nameOf(sid), atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
        const items = [];
        for (const e of o?.entries || []) {
          const prev = items.at(-1);
          if (e.kind === 'call') prev?.kind === 'steps' ? prev.n++ : items.push({ kind: 'steps', n: 1, files: [], more: 0, pics: [], key: e.key });
          else if (e.kind !== 'result') items.push(e);
          else if (prev?.kind === 'steps') {
            prev.files.push(...(e.diff?.files || []));
            prev.more += e.diff?.more || 0;
            prev.pics.push(...(e.pictures || []));
          }
        }
        const ran = (e) => {
          const label = `${e.n} step${e.n === 1 ? '' : 's'}`, changed = e.files.length + e.more;
          if (!changed && !e.pics.length) return h('p', { class: 'steps-ran' }, label);
          const see = changed > 0 && h('details', { open: opened.has(e.key) }, h('summary', {}, `${label}, ${changed} change${changed === 1 ? '' : 's'}`));
          const fill = () => see.open && !see.querySelector('.changed') && see.append(...patches({ files: e.files, more: e.more }, shortPath(o.cwd)));
          if (see) see.ontoggle = () => {
            opened[see.open ? 'add' : 'delete'](e.key);
            fill();
          };
          if (see) fill();
          return h('div', { class: 'steps-ran' }, see || label, e.pics.length > 0 && gallery(sid, e.pics));
        };
        const mine = (e) => e.kind === 'you' || e.kind === 'command';
        const message = (e) => (e.kind === 'steps' ? ran(e) : e.kind === 'picture' ? h('div', { class: 'steps-ran' }, gallery(sid, [e.ref])) : h('div', { class: 'msg' }, portrait(mine(e) ? 'boss' : sid, 3), h('div', {}, h('header', {}, h('strong', {}, mine(e) ? 'You' : name), e.at > 0 && h('time', {}, clock(e.at))), mine(e) ? h('p', {}, e.text) : e.kind === 'said' ? h('pre', {}, e.text) : h('div', { class: 'md', html: markdown(e.text) }))));
        const ask = w?.waitingFor && approval(w);
        cards = ask ? [ask] : w && !w.waitingFor ? [{ key: sid, id: sid, el: h('i'), quick: true, keys: w.report ? { r: () => attempt(`workers/${sid}/acknowledge`, { at: w.report.at }) } : {} }] : [];
        if (cards[0] && cards[0].key !== shownKey) [shownKey, shownAt] = [cards[0].key, Date.now()];
        at = 0;
        body.replaceChildren(...items.slice(-60).map(message), ask ? ask.el : '', w?.status === 'busy' ? h('p', { class: 'typing' }, `${name} is working: ${w.activity || 'thinking'}…`) : '', !o ? h('p', { class: 'wait' }, 'Loading…') : '');
        if ((first && o) || atEnd) body.scrollTop = body.scrollHeight;
        if (o) first = false;
      };
      return { draw, poll: async () => (await read(sid)) && draw() };
    }

    function editReplies() {
      const box = h('textarea', { rows: 9, 'aria-label': 'Quick replies' }, state.replies.join('\n'));
      actions.form('Quick replies', [h('p', { class: 'hint' }, 'One on each line, up to nine. The first is sent with 1, the second with 2.'), box], 'Save replies', () => api('replies', { list: box.value.split('\n') }));
    }

    function drawSide() {
      const people = [...state.workers].sort(byUrgency), k = JSON.stringify([now, Object.values(channels).map((c) => c.count?.()), people.map((w) => [w.id, w.name, statusOf(w)])]);
      if (k === sideKey) return;
      sideKey = k;
      const had = side.contains(document.activeElement) && document.activeElement.dataset.go, top = side.scrollTop;
      const link = (to, sid, ...kids) => h('button', { type: 'button', 'data-go': sid || to, 'data-tip': sid ? 'Talk to this session' : channels[to].about, 'aria-current': String(now.channel === to && (to !== 'dm' || now.id === sid)), onclick: () => go(to, sid) }, ...kids);
      const row = (id) => link(id, null, h('span', {}, channels[id].name), channels[id].count?.() > 0 && h('b', {}, channels[id].count()));
      side.replaceChildren(h('h3', {}, 'To do'), ...['approvals', 'replies', 'merge'].map(row), h('h3', {}, 'Office'), ...['leaders', 'month', 'memory'].map(row), h('h3', {}, 'People'), ...people.map((w) => link('dm', w.id, h('i', { class: `led ${statusOf(w)}` }), h('span', {}, w.name))));
      side.scrollTop = top;
      if (had) side.querySelector(`[data-go="${had}"]`)?.focus();
    }

    function drawTitle(view) {
      const c = channels[now.channel], w = state.byId.get(now.id);
      const more = now.channel !== 'dm' ? [view.extra] : [btn('See changes', () => go('merge', now.id), '', { 'data-tip': 'Files this session changed, with ready git commands' }), w && btn('Hand over', () => actions.handover(now.id)), btn('Full view', () => talk(now.id), '', { 'data-tip': 'Open the conversation with every step' })];
      title.replaceChildren(h('div', {}, h('h2', {}, now.channel === 'dm' ? actions.nameOf(now.id) : c.name), h('p', {}, now.channel === 'dm' ? (w ? STATUS[statusOf(w)] : 'In the server room') : c.about)), ...more.filter(Boolean), h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => d.close() }, '×'));
    }

    function go(channel, id = null) {
      token++;
      now = { channel, id };
      cards = [];
      at = 0;
      shownKey = '';
      foot.replaceChildren();
      foot.hidden = channel !== 'dm';
      body.scrollTop = 0;
      body.replaceChildren();
      const view = channel === 'dm' ? dm(id) : channels[channel].show(id);
      let head = '';
      refresh = () => {
        drawSide();
        const k = JSON.stringify([state.byId.get(now.id)?.name, statusOf(state.byId.get(now.id) || {})]);
        if (k !== head) drawTitle(view);
        head = k;
        view.draw();
      };
      live.poll = view.poll;
      refresh();
      if (!side.contains(document.activeElement)) body.focus();
    }

    d = dialog('Tablet', h('div', { class: 'slab' }, side, h('main', {}, title, body, foot)));
    d.classList.add('tablet');
    live = { go, refresh: () => refresh(), poll: null };
    go(channel, id);

    d.addEventListener('keydown', (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox';
      if (e.key === 'Escape' && typing) {
        e.preventDefault();
        return body.focus();
      }
      if (!typing && now.channel === 'dm' && halt?.(e)) return;
      if (typing || e.metaKey || e.ctrlKey || e.altKey || e.repeat && !/[jk]/.test(e.key)) return;
      const card = cards[at], k = e.key;
      if (k === 'j' || k === 'k') {
        if (cards.length > 1) select(at + (k === 'j' ? 1 : -1));
        else body.scrollTop += k === 'j' ? 80 : -80;
      } else if (k === 'i' && now.channel === 'dm') foot.querySelector('textarea')?.focus();
      else if (card?.keys[k]) {
        if (Date.now() - shownAt < PAUSE) return notice('That just appeared. Read it, then press the key again.');
        if (!card.el.querySelector('button:disabled')) card.keys[k]();
      } else if (card?.quick && /^[1-9]$/.test(k) && state.replies[k - 1]) say(card.id, state.replies[k - 1]);
      else return;
      e.preventDefault();
    });

    const mine = d;
    const loop = async (every, work) => {
      while (mine.open) {
        if (!document.hidden) await work();
        await new Promise((r) => setTimeout(r, every));
      }
    };
    loop(1200, async () => live.poll?.());
    loop(8000, async () => {
      const list = await api('changes').catch(() => null);
      if (!list || !mine.open) return;
      merging = list;
      refresh();
    });
  }

  return { open, isOpen: () => !!d?.open, update: () => d?.open && live.refresh() };
}
