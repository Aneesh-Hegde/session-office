import { h, api, ago, dayOf, dialog, folder } from './ui.js';
import { createLeads } from './leads.js';
import { byUrgency, PERMISSIONS, savedPermission, STATUS, statusOf } from './chat.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const GROUPS = ['Needs work', 'Ready to merge', 'Waiting for review', 'Still checking', 'Drafts'];
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const btn = (text, onclick, cls = '', extra = {}) => h('button', { class: `btn ${cls}`, type: 'button', onclick, ...extra }, text);
const link = (text, href) => h('a', { class: 'btn', href, target: '_blank', rel: 'noopener' }, text);
const row = (name, note, led, onclick, time) => h('button', { type: 'button', class: 'bay', onclick }, h('i', { class: `led ${led}` }), h('strong', {}, name), time && h('time', {}, time), h('small', {}, note));
const when = (ms) => `${dayOf(ms) === 'Today' ? 'today' : new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} at ${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
const local = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function createActions({ state, notice, openChat, ceremony, close, tablet, visit }) {
  let dirs = null;
  const folders = async () => (dirs ||= await api('folders'));
  const nameOf = (id) => state.byId.get(id)?.name || state.sessions.find((s) => s.id === id)?.title || 'a session';

  async function target({ except, label = 'Who should do it' } = {}) {
    const list = await folders();
    return h('select', { 'aria-label': label, required: true },
      h('option', { value: '' }, label),
      h('optgroup', { label: 'Sessions' }, [...state.workers].filter((w) => w.id !== except).sort((a, b) => (a.status === 'busy') - (b.status === 'busy') || a.name.localeCompare(b.name)).map((w) => h('option', { value: `s:${w.id}` }, `${w.name} (${STATUS[statusOf(w)].toLowerCase()})`))),
      h('optgroup', { label: 'New session in' }, list.map((d) => h('option', { value: `d:${d}` }, folder(d)))));
  }
  const chosen = (select) => (select.value.startsWith('s:') ? { sessionId: select.value.slice(2) } : { cwd: select.value.slice(2), permission: savedPermission() });

  function form(title, body, action, submit) {
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const go = h('button', { class: 'btn main' }, action);
    const f = h('form', { class: 'ask-form', onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true;
      go.textContent = 'One moment…';
      error.hidden = true;
      try {
        await submit();
        d.close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
      go.textContent = action;
      go.disabled = false;
    } }, h('h2', {}, title), ...body, error, h('div', { class: 'actions' }, go, btn('Cancel', () => d.close())));
    const d = dialog(title, f);
    return d;
  }

  const guard = (work) => (...args) => work(...args).catch((e) => notice(e.message));

  return {
    nameOf,
    form,
    changes: (id) => tablet('merge', id),
    handover(id) {
      const w = state.byId.get(id);
      if (!w) return notice('Open this session first by sending it a message.');
      let fresh = false;
      const choice = (value, title, note) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'handover', checked: fresh === value, onchange: () => (fresh = value) }), h('span', {}, h('b', {}, title), h('small', {}, note)));
      form(`Handover note from ${w.name}`, [h('p', { class: 'hint' }, 'It writes what is done, what is left and which files matter.'), choice(false, 'Only write the note', 'The same session keeps the work.'), choice(true, 'Then start a new session', 'A new session in the same folder reads the note, and waits for your go.')], 'Ask for the note', async () => {
        await api(`handover/${id}`, { fresh, permission: savedPermission() });
        notice(`${w.name} is writing the note.`);
      });
    },
    leads: createLeads({ state, notice, nameOf, form, visit, changes: (id) => tablet('merge', id) }),
    addToBacklog: guard(async (text) => {
      await api('board', { text });
      notice('Added to your backlog.');
    }),
    give: guard(async (text) => {
      const who = await target();
      const box = h('textarea', { rows: 6, required: true, 'aria-label': 'Task' }, text);
      form('Give to a session', [who, box], 'Give', async () => {
        const w = await api('tasks', { ...chosen(who), prompt: box.value });
        notice(w.queued ? `Queued for ${w.name}.` : `${w.name} is on it.`);
      });
    }),
    letGo(id) {
      const w = state.byId.get(id);
      if (!w) return notice('This session is already in the server room.');
      if (w.status === 'busy') return notice(`${w.name} is still working. Stop it first.`);
      const choice = (value, title, note) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'paper', value, checked: value === 'layoff', onchange: () => draw(value) }), h('span', {}, h('b', {}, title), h('small', {}, note)));
      const tab = w.source === 'terminal' && w.pid && h('input', { type: 'checkbox', checked: true });
      const tabRow = tab && h('label', { class: 'day' }, tab, 'Also close its terminal tab');
      const about = h('p', { class: 'hint' }, `The conversation stays in the server room, and you can carry on with it any time.${tab ? ' Text typed in the tab but not sent is lost.' : ''}`);
      const better = h('textarea', { rows: 4, 'aria-label': 'What has to improve', placeholder: 'What has to improve? This is sent to the session as your message.', hidden: true });
      let paper = 'layoff';
      const draw = (value) => {
        paper = value;
        better.hidden = value !== 'pip';
        better.required = value === 'pip';
        about.hidden = value === 'pip';
        if (tabRow) tabRow.hidden = value === 'pip';
        if (value === 'pip') better.focus();
      };
      form(`Call ${w.name} in`, [choice('layoff', 'Layoff', 'Its work is done. It signs, packs a box and leaves the floor.'), choice('pip', 'PIP', 'Not good enough yet. It signs, then goes back to work on your notes.'), tabRow, about, better], 'Have it sign', async () => {
        const undo = ceremony(id, paper);
        try {
          if (paper === 'pip') await api('tasks', { sessionId: id, prompt: better.value, permission: savedPermission() });
          else await api(`workers/${id}/leave`, { closeTab: !!tab?.checked });
        } catch (e) {
          undo();
          throw e;
        }
        close();
      }).querySelector('input').focus();
    },
    remind(id) {
      const at = (days, hour) => {
        const d = new Date();
        d.setDate(d.getDate() + days);
        d.setHours(hour, 0, 0, 0);
        return d;
      };
      const input = h('input', { type: 'datetime-local', required: true, 'aria-label': 'When', value: local(at(1, 10)) });
      const note = h('input', { type: 'text', maxlength: 500, placeholder: 'What to remember (optional)', 'aria-label': 'Note' });
      const pick = (text, d) => btn(text, () => (input.value = local(d)));
      form(`Bring back ${nameOf(id)}`, [h('div', { class: 'actions' }, pick('In 1 hour', new Date(Date.now() + 3600000)), pick('Tomorrow at 10', at(1, 10)), pick('Monday at 10', at((8 - new Date().getDay()) % 7 || 7, 10))), input, note], 'Set reminder', async () => {
        const time = new Date(input.value).getTime();
        await api('reminders', { sessionId: id, at: time, note: note.value });
        notice(`It will come to your office ${when(time)}.`);
      });
    },
    chain: guard(async (id) => {
      const steps = h('ol', { class: 'steps' });
      const add = async (prompt) => {
        const who = await target({ except: steps.children.length ? null : id });
        const box = h('textarea', { rows: 2, required: true, 'aria-label': 'What to do', placeholder: 'What should it do with the result?' }, prompt || '');
        steps.append(h('li', {}, who, box));
      };
      await add('Review this work. List real problems first, with the file and line.');
      form(`When ${nameOf(id)} finishes`, [h('p', { class: 'hint' }, 'Its answer is passed to the first step. Each step passes its own answer to the next one.'), steps, btn('Add another step', guard(() => add()))], 'Start chain', async () => {
        await api('chains', { sessionId: id, steps: [...steps.children].map((li) => ({ ...chosen(li.querySelector('select')), prompt: li.querySelector('textarea').value })) });
        notice('The chain is set.');
      });
    }),
    schedule: guard(async () => {
      const list = await folders();
      const name = h('input', { type: 'text', maxlength: 48, placeholder: 'Name (optional)', 'aria-label': 'Name' });
      const prompt = h('textarea', { rows: 4, required: true, 'aria-label': 'Task', placeholder: 'Write the task, or a skill such as /wiki weekly review' });
      const cwd = h('select', { 'aria-label': 'Folder' }, list.map((d) => h('option', { value: d }, folder(d))));
      const permission = h('select', { 'aria-label': 'Permissions' }, PERMISSIONS.map(([v, t]) => h('option', { value: v }, t)));
      const time = h('input', { type: 'time', required: true, value: '09:00', 'aria-label': 'Time' });
      const days = [1, 2, 3, 4, 5, 6, 0].map((d) => h('label', { class: 'day' }, h('input', { type: 'checkbox', value: d, checked: d > 0 && d < 6 }), DAYS[d]));
      form('New scheduled task', [name, prompt, h('div', { class: 'days' }, days), h('div', { class: 'row' }, time, cwd, permission), h('p', { class: 'hint' }, 'It runs only while the office is open, and nobody is there to approve permissions. Anything you have not already allowed is refused.')], 'Save', () =>
        api('schedules', { name: name.value, prompt: prompt.value, cwd: cwd.value, permission: permission.value, time: time.value, days: days.map((l) => l.firstChild).filter((c) => c.checked).map((c) => Number(c.value)) }));
    }),
  };
}

export function createSync({ state, notice, head, open, openChat, watch, actions }) {
  const { nameOf } = actions;
  const call = async (path, data = {}) => {
    try {
      return await api(path, data);
    } catch (e) {
      notice(e.message);
      return null;
    }
  };
  function repeat(every, work) {
    const alive = watch();
    (async () => {
      while (alive()) {
        if (!document.hidden) await work(alive);
        await new Promise((r) => setTimeout(r, every));
      }
    })();
  }
  const more = (text, onclick) => h('button', { type: 'button', class: 'link', onclick }, text);

  return {
    today() {
      const brief = h('section', { class: 'brief' }, h('h3', {}, 'What broke'), h('p', { class: 'hint' }, 'Reading the bug bounty…'));
      const needs = h('section'), clash = h('section'), later = h('section'), done = h('section'), plan = h('section'), tokens = h('section', {}, h('h3', {}, 'Tokens today'), h('p', { class: 'hint' }, 'Counting…'));
      let key = '', logKey = '', all = false, note = null;

      const issue = (i) => {
        const text = `${i.issue} (${[i.service, i.count, i.users].filter((x) => x && x !== '—').join(', ')})`;
        const full = [`Bug bounty issue: ${text}`, `Severity ${i.severity}, ${i.status}.`, i.url && `Logs: ${i.url}`, note && `Full note: ${decodeURIComponent(note.url.split('path=')[1])}`].filter(Boolean).join('\n');
        return h('li', { class: `bug ${i.severity}` }, h('p', {}, h('b', {}, i.severity), ` ${i.issue}`), h('p', { class: 'hint' }, [i.service, i.count, i.users, i.status].filter((x) => x && x !== '—').join(', ')),
          h('div', { class: 'actions' }, btn('Add to backlog', () => actions.addToBacklog(full)), btn('Give to a session', () => actions.give(`${full}\n\nFind the cause and propose a fix.`)), i.url && link('Logs', i.url)));
      };
      const drawBrief = (r) => {
        note = r.brief;
        if (!note) return brief.replaceChildren(h('h3', {}, 'What broke'), h('p', { class: 'hint' }, 'No bug bounty note was found in your wiki.'));
        const top = note.issues.filter((i) => i.severity <= 'S2');
        const list = all ? note.issues : top.slice(0, 6);
        brief.replaceChildren(h('h3', {}, `What broke, ${note.isToday ? 'today' : dayOf(new Date(`${note.date}T12:00`).getTime()).toLowerCase()}`),
          !note.isToday && h('p', { class: 'hint' }, "Today's bug bounty has not run yet. This is the last one."), h('p', {}, note.headline),
          h('div', { class: 'actions' }, link('Open the full note', note.url), !note.isToday && r.canRun && btn('Run it now', async () => (await call('brief')) && notice('Started. It takes a while, and tells you when the note is ready.'))),
          h('ul', { class: 'bugs' }, list.map(issue)), note.issues.length > list.length || all ? more(all ? 'Show only the worst' : `Show all ${note.issues.length}`, () => {
            all = !all;
            drawBrief(r);
          }) : '');
      };
      const draw = () => {
        const waiting = state.workers.filter((w) => w.waitingFor || w.report).sort(byUrgency);
        const stuck = state.workers.filter((w) => state.alerts[w.id]);
        const todo = (state.tasks || []).filter((t) => t.status !== 'done');
        const k = JSON.stringify([waiting.map((w) => [w.id, statusOf(w)]), state.alerts, todo, state.clashes, state.reminders, state.chains]);
        if (k !== key) {
          key = k;
          needs.replaceChildren(h('h3', {}, 'Needs you'), ...(waiting.length || stuck.length ? [...waiting.map((w) => row(w.name, w.report?.reminder ? w.report.text : STATUS[statusOf(w)], statusOf(w), () => openChat(w.id))), ...stuck.map((w) => row(w.name, state.alerts[w.id].text, 'waiting', () => openChat(w.id)))] : [h('p', { class: 'hint' }, 'Nobody is waiting for you.')]));
          clash.hidden = !state.clashes.length;
          clash.replaceChildren(h('h3', {}, 'Working in the same repo'), ...state.clashes.map((c) => h('div', { class: 'note stuck' }, h('p', {}, `${c.repo}: ${c.sessions.map(nameOf).join(' and ')}`), h('p', { class: 'hint' }, c.files.length ? `Both changed ${c.files.join(', ')}` : 'Different files so far, but one folder and one branch.'), h('div', { class: 'actions' }, c.sessions.map((id) => btn(nameOf(id), () => openChat(id), '', { 'data-tip': 'Open this conversation' }))))));
          later.hidden = !state.reminders.length && !state.chains.length;
          later.replaceChildren(h('h3', {}, 'Coming up'), ...state.chains.map((c) => h('div', { class: `note ${c.error ? 'stuck' : ''}` }, h('p', {}, c.error || (c.state === 'ready' ? `Ready to hand over to ${c.steps[0].sessionId ? nameOf(c.steps[0].sessionId) : 'a new session'}` : `Waiting for ${nameOf(c.from)}, then step ${c.step} of ${c.total}`)), h('p', { class: 'hint' }, c.steps[0].prompt), h('div', { class: 'actions' }, c.error && btn('Try again', () => call(`chains/${c.id}/retry`)), btn('Cancel chain', () => call(`chains/${c.id}/remove`))))),
            ...[...state.reminders].sort((a, b) => a.at - b.at).map((r) => h('div', { class: 'note' }, h('p', {}, `${nameOf(r.sessionId)}, ${when(r.at)}`), r.note && h('p', { class: 'hint' }, r.note), h('div', { class: 'actions' }, btn('Cancel reminder', () => call(`reminders/${r.id}/remove`))))));
          plan.replaceChildren(h('h3', {}, `Remaining tasks (${todo.length})`), ...(todo.length ? todo.slice(0, 5).map((t) => row(t.text.split('\n')[0], t.status === 'doing' ? `${t.who} is working on it` : t.source ? `From ${t.source}` : 'In the backlog', t.status === 'doing' ? 'busy' : '', () => open('board'))) : [h('p', { class: 'hint' }, 'Nothing left in the backlog.')]), more('Open the meeting room', () => open('board')));
        }
        const l = JSON.stringify(state.workers.map((w) => w.report?.at));
        if (l !== logKey) {
          logKey = l;
          api('log').then((list) => {
            const recent = list.filter((r) => ['Today', 'Yesterday'].includes(dayOf(r.at)));
            done.replaceChildren(h('h3', {}, 'Finished since yesterday'), ...recent.slice(0, 6).map((r) => row((r.task || r.name).split('\n')[0], r.name, r.ok ? 'busy' : 'report', () => openChat(r.sessionId), ago(r.at))), recent.length ? '' : h('p', { class: 'hint' }, 'Nothing finished yet.'), more('Open the full work log', () => open('log')));
          }, (e) => notice(e.message));
        }
      };
      draw();
      const alive = watch();
      api('brief').then((r) => alive() && drawBrief(r), (e) => notice(e.message));
      repeat(20000, async (still) => {
        const u = await api('usage').catch(() => null);
        if (!u || !still()) return;
        const most = u.sessions[0]?.written || 1;
        tokens.replaceChildren(h('h3', {}, 'Tokens today'), h('p', {}, `${short(u.total.written)} written, ${short(u.total.read)} read, ${short(u.total.cached)} read again from cache.`),
          ...u.sessions.slice(0, 5).map((s) => h('button', { type: 'button', class: 'meter', onclick: () => openChat(s.id) }, h('span', {}, nameOf(s.id)), h('b', {}, `${short(s.written)} written`), h('i', { style: `width:${Math.max(1, (s.written / most) * 100)}%` }))),
          h('p', { class: 'hint' }, 'Counted from your saved sessions on this computer. Your plan limits are shown by /usage in Claude Code.'));
      });
      return { nodes: [head('Today', new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })), h('div', { class: 'under' }, btn('Wrap up the day', () => open('wrap'), 'main'), btn('Pull requests', () => open('prs')), btn('Schedule', () => open('schedule'))), h('div', { class: 'columns two' }, brief, h('div', {}, needs, clash, later, done, plan, tokens))], refresh: draw };
    },

    prs() {
      const wrap = h('div', { class: 'body' }, h('p', { class: 'hint' }, 'Asking GitHub… this can take up to 20 seconds.'));
      const chips = h('div', { class: 'chips' });
      let shown = '', latest = [], chosen = null;
      const card = (p) => {
        const task = `${p.problems.length ? `Fix this pull request: ${p.problems.join(', ').toLowerCase()}.` : 'Look at this pull request.'}\n${p.repo} #${p.number}: ${p.title}\n${p.url}\nBranch: ${p.branch}`;
        return h('div', { class: `pr ${p.problems.length ? 'stuck' : ''}` }, h('p', {}, h('b', {}, `${p.repo} #${p.number}`), ` ${p.title}`), h('p', { class: 'hint' }, [p.group, ...p.problems, `created ${ago(p.createdAt)}`].join(', ')),
          h('div', { class: 'actions' }, p.sessionId && btn('Open its session', () => openChat(p.sessionId)), link('Open on GitHub', p.url), btn('Give to a session', () => actions.give(task)), btn('Add to backlog', () => actions.addToBacklog(task))),
          h('div', { class: 'actions ask-heads' }, actions.leads.forPull(p)));
      };
      const sentNow = () => JSON.stringify(state.reviews.map((j) => [j.lead, j.target?.url, j.state]));
      let sent = sentNow();
      const draw = () => {
        const groups = Object.groupBy(latest, (p) => p.group);
        if (!groups[chosen]) chosen = null;
        const focused = chips.contains(document.activeElement) && document.activeElement.dataset.name;
        chips.replaceChildren(...(latest.length ? [null, ...GROUPS.filter((g) => groups[g])] : []).map((g) => h('button', { type: 'button', class: 'chip', 'data-name': g || 'All', 'data-tip': g ? 'Show only these pull requests' : 'Show every open pull request', 'aria-pressed': String(chosen === g), onclick: () => {
          chosen = g;
          draw();
          wrap.scrollTop = 0;
        } }, `${g || 'All'} ${g ? groups[g].length : latest.length}`)));
        if (focused) [...chips.children].find((c) => c.dataset.name === focused)?.focus();
        let day = '';
        wrap.replaceChildren(...(latest.length ? latest.filter((p) => !chosen || p.group === chosen).flatMap((p) => (dayOf(p.createdAt) === day ? [card(p)] : [h('h3', {}, (day = dayOf(p.createdAt))), card(p)])) : [h('p', {}, 'You have no open pull requests.')]));
      };
      const show = (list) => {
        if (JSON.stringify(list) === shown) return;
        shown = JSON.stringify(list);
        latest = list;
        draw();
      };
      const load = async (fresh) => {
        const alive = watch();
        try {
          const r = await api('prs', fresh ? {} : undefined);
          if (!alive()) return;
          show(r.list);
          finding.hidden = !r.linking;
          if (r.linking) setTimeout(() => alive() && load(), 4000);
        } catch (e) {
          if (alive() && !shown) wrap.replaceChildren(h('p', {}, e.message));
        }
      };
      const finding = h('span', { class: 'hint', hidden: true }, 'Finding the session behind each one…');
      const again = btn('Refresh', async () => {
        again.disabled = true;
        await load(true);
        again.disabled = false;
      });
      repeat(60000, () => load());
      return { nodes: [head('Pull requests', 'Your open pull requests, newest first'), h('div', { class: 'under' }, again, finding), chips, wrap], refresh: () => {
        if (sent === sentNow() || !shown) return;
        sent = sentNow();
        const at = wrap.scrollTop;
        draw();
        wrap.scrollTop = at;
      } };
    },

    schedule() {
      const wrap = h('div', { class: 'body' });
      let key = '';
      const draw = () => {
        if (JSON.stringify(state.schedules) === key) return;
        key = JSON.stringify(state.schedules);
        wrap.replaceChildren(...(state.schedules.length ? state.schedules.map((s) => h('div', { class: `note ${s.error ? 'stuck' : ''}` }, h('p', {}, h('b', {}, s.name)), h('p', { class: 'hint' }, `${s.days.length === 7 ? 'Every day' : s.days.join() === '1,2,3,4,5' ? 'Weekdays' : s.days.map((d) => DAYS[d]).join(', ')} at ${s.time}, in ${folder(s.cwd)}${s.on ? '' : '. Paused'}`), s.error && h('p', { class: 'warn' }, s.error),
          h('div', { class: 'actions' }, btn(s.on ? 'Pause' : 'Resume', () => call(`schedules/${s.id}/toggle`)), s.lastSession && btn('Open last run', () => openChat(s.lastSession)), btn('Remove', () => call(`schedules/${s.id}/remove`))))) : [h('p', {}, 'Nothing is scheduled here. Your bug bounty has its own job on this computer, so it does not need one.')]));
      };
      draw();
      return { nodes: [head('Scheduled tasks', 'A new session starts on each of these at its time'), h('div', { class: 'under' }, btn('New scheduled task', actions.schedule, 'main')), wrap], refresh: draw };
    },

    wrap() {
      const wrap = h('div', { class: 'body' });
      const alive = watch();
      const start = () => wrap.replaceChildren(h('p', {}, 'Claude reads what finished today and writes a summary for your wiki and a message for your team. You can edit both. Nothing is saved or sent until you press a button.'), btn('Write it', write, 'main'));
      async function write() {
        wrap.replaceChildren(h('p', { class: 'hint' }, 'Writing… this takes about half a minute.'));
        const r = await call('wrapup');
        if (!alive()) return;
        if (!r) return start();
        const summary = h('textarea', { rows: 14, 'aria-label': 'Summary' }, r.summary), message = h('textarea', { rows: 8, 'aria-label': 'Message' }, r.message);
        wrap.replaceChildren(h('h3', {}, 'For your wiki'), summary, h('div', { class: 'actions' }, btn('Save to wiki', async () => (await call('daynote', { text: summary.value })) && notice("Saved as today's daily note."), 'main')),
          h('h3', {}, 'For your team'), message, h('div', { class: 'actions' }, btn('Copy', () => navigator.clipboard.writeText(message.value).then(() => notice('Copied. Paste it into Slack.'), () => notice('The browser did not allow copying.')), 'main'), btn('Write it again', write)));
      }
      start();
      return { nodes: [head('Wrap up the day', 'What got done, what is open and where to start tomorrow'), wrap] };
    },
  };
}
