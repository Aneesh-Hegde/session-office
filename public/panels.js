import { createPictures } from './pictures.js';
import { h, api, ago, dayOf, folder, duration } from './ui.js';
import { markdown } from './markdown.js';
import { createExtras } from './extras.js';
import { createActions, createSync } from './sync.js';
import { phonePanel } from './pairing.js';
import { createBoard } from './board.js';
import { disk } from './disks.js';
import { byUrgency, createChat, PERMISSIONS, savedPermission, STATUS, statusOf } from './chat.js';

const byName = (a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b);

export function createPanels({ root, state, notice, onClose, onOpen, onSent, loadSessions, find, help, radio, ceremony, syncUp, brief, feed, tablet }) {
  let now = null, token = 0;
  const head = (title, sub) => h('header', {}, h('div', {}, h('h2', { tabindex: -1 }, title), sub && h('p', {}, sub)), h('button', { class: 'close', 'aria-label': 'Close', onclick: close }, '×'));
  const openChat = (id) => open('chat', id);
  const actions = createActions({ state, notice, openChat, ceremony, close: () => close(), tablet, visit: (id) => open('head', id) });
  const chat = createChat({ actions, state, notice, openChat, openHire: () => open('hire'), close, onSent, find, loadSessions });

  const board = createBoard({ state, notice, openChat, head });

  const watch = () => {
    const mine = token;
    return () => mine === token;
  };
  const features = () => [
    ['Your tablet', [
      ['Approvals', 'Permission prompts from every session, in one list.', 'Press t for the tablet. y allows, x refuses, j and k move.', ['t'], () => tablet('approvals')],
      ['Unread answers', 'Finished work with one-key replies you can write yourself.', 'Press a number to send that reply to the marked card.', [], () => tablet('replies')],
      ['Merge desk', 'The changed files, the diff and ready git commands.', 'Pick a session, tick files, then copy the commands.', [], () => tablet('merge')],
      ['Leaderboard', 'Who wrote the most tokens or finished the most today.', 'Click a row to talk to that person.', [], () => tablet('leaders')],
      ["Month's biggest task", 'What you spent the most days on. Its portrait hangs on the open floor.', 'Hang another one if you disagree.', [], () => tablet('month')],
      ['Team memory', 'Mistakes that keep coming back become rules in CLAUDE.md.', 'Press Look for repeats, then add or skip each rule.', [], () => tablet('memory')],
    ]],
    ['Your three heads', [
      ['Frontend head', 'Reviews the UI a pull request or a session made, then fixes and improves it.', 'Press Frontend review on a pull request, or paste a link in its office.', ['g', '1'], () => open('head', 'frontend')],
      ['Security head', 'Checks changes for security hardening with your audit skill and local scanners.', 'Press Security check on a pull request, or paste a link or a folder in its office.', ['g', '2'], () => open('head', 'security')],
      ['PR review head', 'Reviews any pull request you give it and says if it is safe to merge.', 'Paste the link in its office, or press PR review on one of yours.', ['g', '3'], () => open('head', 'pr')],
    ]],
    ['Your day', [
      ['Today', 'What broke, who needs you, who is stuck, what finished.', 'Click an error to give it to a session or add it to the backlog.', ['0'], () => open('today')],
      ['Bug bounty', 'The latest front page and note, big enough to read.', 'Click the newspaper stand in your office. It lights up when a new one is delivered.', ['b'], brief],
      ['Error feed', 'What broke since the last bug bounty, as posts, with a link to the logs.', 'Click the computer on your desk. It shows the last result. Refresh asks your alerts and bug session to check the logs again.', ['g', 'f'], feed],
      ['Sync up', 'People with news report one by one in the meeting room, on a big screen.', 'Arrow keys move, Space pauses, Enter opens the conversation, Esc ends it.', ['g', 'u'], syncUp],
      ['Wrap up the day', 'A daily note for your wiki and a message for your team.', 'Press Write it, edit both, then save or copy.', ['g', 'e'], () => open('wrap')],
      ['Meeting room', 'Your backlog as sticky notes: to do, doing and done.', 'Write a note and press Enter. Drag it to Doing, then keep it or give it to a session.', ['g', 'm'], () => open('board')],
      ['Pull requests', 'What needs work and what is ready to merge.', 'Open the session behind a pull request, or give it to another one.', ['g', 'r'], () => open('prs')],
      ['Schedule', 'Start a task on chosen days and times.', 'Press New scheduled task. The office has to be running.', ['g', 'c'], () => open('schedule')],
    ]],
    ['With a session', [
      ['Layoff or PIP', 'Close a finished session, or send it back with notes.', 'Open the session, then press X or click Let go.', ['X'], find],
      ['Claude Code commands', 'Run /compact, /model, your skills and the rest, without opening the tab.', 'Open a session and type / in the message box.', ['i', '/'], find],
      ['Catch me up', 'A three-line recap of a long conversation.', 'Open the session, then press c.', ['c'], find],
      ['Mark as read', 'Send a finished session back to its desk.', 'Open it by its number, then press r.', ['r'], find],
      ['Org chart', 'Leads with a skill review what other sessions build.', 'Set who looks after which files. When a session finishes, its lead can review it, or improve it.', ['g', 'o'], () => open('org')],
      ['Get it reviewed', 'Send any session to a lead, whatever it worked on.', 'Open the session. The link is under the message box.', [], find],
      ['Hand over', 'A note with what is done, what is left and which files matter.', 'Open the session. The same session can keep going, or a new one can take over.', [], find],
      ['Remind me', 'Bring a session back to your office later.', 'Open the session. The link is under the message box.', [], find],
      ['When done…', 'Pass its answer on to other sessions, step by step.', 'Open the session. The link is under the message box.', [], find],
      ['Whoever needs you', 'Finished sessions wait in your office with a number.', 'Press the number, or n for the next one.', ['1', '9'], () => open('staff')],
    ]],
    ['Away from your desk', [
      ['iPhone', 'Talk to any session, and allow or refuse what it asks, from your phone.', 'Follow the steps once. Only your own Tailscale devices can reach it.', ['g', 'i'], () => open('phone')],
      ['Away', 'Keep this computer awake so your phone can reach it.', 'Turn it on before you leave. The computer has to be plugged in, with its lid open.', ['g', 'i'], () => open('phone')],
    ]],
    ['Find and start', [
      ['Search', 'Find any session, open or saved.', 'Type a few words, then press Enter.', ['Space'], find],
      ['New session', 'Someone new walks in and starts on a task.', 'Write the task and choose a folder.', ['g', 'n'], () => open('hire')],
      ['Staff', 'Everyone in the office right now.', 'Click a person to open their conversation.', ['g', 'p'], () => open('staff')],
      ['Send one task to several', 'Type the same task into many sessions.', 'Tick the sessions, write the task and send.', ['g', 'b'], () => open('broadcast')],
      ['Server room', 'Every saved session on its own disk, sorted by kind of work.', 'Click a disk to open that session, or a rack to see all of its disks.', ['g', 's'], () => open('archive')],
      ['Work log', 'Every finished task, newest first.', 'Click a task to read its answer.', ['g', 'l'], () => open('log')],
      ['Terminal tabs', 'Every terminal tab, and who is in it.', 'Click a tab to open its conversation or show it.', ['g', 'w'], () => open('tabs')],
    ]],
    ['Office', [
      ['Use what is near you', 'Talk to a person, read the newspaper, open the backlog, a rack or music.', 'Walk with h j k l. A prompt shows what e will do.', ['e'], help],
      ['Mail tray', 'Your open pull requests, piled up by your office door. A red envelope has failed checks.', 'Walk up and press e.', ['g', 'r'], () => open('prs')],
      ['Token meter', "The dial on your wall spins faster as sessions write more. Today's total is under it.", 'Click it to see who wrote the most.', [], () => tablet('leaders')],
      ['Trophy shelf', "A cup in the meeting room for each finished month's biggest task.", 'Hover over a cup to see what it was for.', [], () => tablet('month')],
      ['Music', 'Radio, Spotify and YouTube, from the jukebox in the lounge.', 'Press p to start or stop the radio.', ['g', 'j'], () => open('music')],
      ['Notifications', 'Be told when a session needs you or gets stuck.', 'Click here to turn them on or off.', [], () => document.querySelector('#notify').click()],
      ['All keys', 'Every keyboard shortcut.', 'Press ? anywhere outside a text box.', ['?'], help],
    ]],
  ];
  const views = {
    menu() {
      const keycaps = (keys) => h('span', { class: 'caps' }, keys.map((k, i) => [i ? (keys[0] === '1' ? ' to ' : ' then ') : '', h('kbd', {}, k)]));
      const row = ([name, what, how, keys, go]) => h('button', { type: 'button', class: 'bay feature', onclick: go }, h('strong', {}, name), keys.length ? keycaps(keys) : '', h('span', {}, what), h('small', {}, how));
      return { nodes: [head('All features', 'Click one to open it, or press its keys'), h('div', { class: 'columns two guide' }, features().map(([title, rows]) => h('section', {}, h('h3', {}, title), rows.map(row))))] };
    },

    board,
    org: () => actions.leads.chart({ head, openChat }),
    phone: () => phonePanel({ head, notice }),
    head: (id) => actions.leads.office(id, { head, openChat }),
    ...createExtras({ state, notice, head, openChat, watch, radio }),
    ...createSync({ state, notice, head, open: (...a) => open(...a), openChat, watch, actions }),

    chat(id, { reading } = {}) {
      const mine = token;
      return chat(id, () => mine === token, reading);
    },

    hire() {
      const error = h('p', { class: 'error', role: 'alert', hidden: true });
      const go = h('button', { class: 'btn main' }, 'Start session');
      const box = h('textarea', { name: 'prompt', required: true, rows: 6 });
      const list = h('datalist', { id: 'folders' });
      const cwd = h('input', { name: 'cwd', list: 'folders', required: true, autocomplete: 'off', spellcheck: 'false' });
      const form = h('form', {
        onsubmit: async (e) => {
          e.preventDefault();
          go.disabled = true;
          error.hidden = true;
          try {
            const { ids, clear } = await pics.upload();
            const w = await api('tasks', { ...Object.fromEntries(new FormData(form)), pictures: ids });
            clear();
            openChat(w.id);
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
            go.disabled = false;
          }
        },
        onkeydown: (e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit(go);
        },
      },
      h('label', {}, 'Task', box),
      h('label', {}, 'Folder to work in', cwd), list,
      h('div', { class: 'row' }, h('label', {}, 'Permissions', h('select', { name: 'permission' }, PERMISSIONS.map(([v, t]) => h('option', { value: v, selected: v === savedPermission() }, t)))), go), error);
      const pics = createPictures({ key: 'hire', box, target: form, notice, send: () => !go.disabled && form.requestSubmit(go) });
      form.firstChild.after(pics.tray, h('div', {}, pics.button));
      api('folders').then((dirs) => {
        list.replaceChildren(...dirs.map((d) => h('option', { value: d })));
        cwd.value ||= dirs[0];
      }, (e) => notice(e.message));
      return { nodes: [head('New session', 'Someone new walks in and starts on this.'), h('div', { class: 'body' }, form)] };
    },

    staff() {
      const wrap = h('div', { class: 'body' });
      let key = '';
      const row = (w) => h('button', { class: 'bay', onclick: () => openChat(w.id) },
        h('i', { class: `led ${statusOf(w)}` }), h('strong', {}, w.name), h('time', {}, STATUS[statusOf(w)]),
        h('small', {}, w.status === 'busy' ? w.activity : `In ${folder(w.cwd)}`));
      const draw = () => {
        const k = JSON.stringify(state.workers.map((w) => [w.id, w.name, statusOf(w), w.activity, w.category]));
        if (k === key) return;
        key = k;
        const needs = (w) => w.waitingFor || w.report;
        const urgent = state.workers.filter(needs).sort(byUrgency);
        const groups = Object.groupBy(state.workers.filter((w) => !needs(w)).sort(byUrgency), (w) => w.category || 'Other');
        wrap.replaceChildren(...(urgent.length ? [h('h3', {}, 'Needs you'), ...urgent.map(row)] : []), ...Object.keys(groups).sort(byName).flatMap((name) => [h('h3', {}, name), ...groups[name].map(row)]));
        if (!state.workers.length) wrap.append(h('p', {}, 'Nobody is in. Start a new session, or open one from the server room.'));
      };
      draw();
      return { nodes: [head('Staff', 'Everyone in the office right now'), h('div', { class: 'under' }, h('button', { class: 'btn', onclick: () => open('broadcast') }, 'Send one task to several')), wrap], refresh: draw };
    },

    archive(category) {
      const wrap = h('div', { class: 'body' });
      const chips = h('div', { class: 'chips' });
      const box = h('input', { type: 'search', placeholder: 'Search by title, last task or folder', 'aria-label': 'Search sessions', oninput: () => draw() });
      const sub = h('div');
      let chosen = category || null;
      const row = (s) => {
        const w = state.byId.get(s.id);
        return disk(s, { status: w && statusOf(w), open: () => openChat(s.id) });
      };
      const shelf = (list) => h('div', { class: 'shelf' }, list.map(row));
      const choose = (name) => {
        chosen = name;
        draw();
        wrap.scrollTop = 0;
      };
      const draw = () => {
        const q = box.value.trim().toLowerCase();
        const all = state.sessions.filter((s) => !q || `${s.title} ${s.lastPrompt} ${s.cwd}`.toLowerCase().includes(q));
        const groups = Object.groupBy(all, (s) => s.category);
        const names = [...new Set(state.sessions.map((s) => s.category))].sort(byName);
        const focused = chips.contains(document.activeElement) && document.activeElement.dataset.name;
        chips.replaceChildren(...[null, ...names].map((name) => h('button', { type: 'button', class: 'chip', 'data-name': name || 'All', 'aria-pressed': String(chosen === name), onclick: () => choose(name) }, `${name || 'All'} ${name ? groups[name]?.length || 0 : all.length}`)));
        if (focused) [...chips.children].find((c) => c.dataset.name === focused)?.focus();
        const out = [];
        if (chosen) {
          const days = Map.groupBy(groups[chosen] || [], (s) => dayOf(s.updatedAt));
          for (const [day, list] of days) out.push(h('h3', {}, day), shelf(list));
        } else {
          for (const name of names) {
            const list = groups[name] || [];
            if (!list.length) continue;
            out.push(h('h3', {}, name), shelf(list.slice(0, 6)));
            if (list.length > 6) out.push(h('button', { type: 'button', class: 'link', onclick: () => choose(name) }, `Show all ${list.length} in ${name}`));
          }
        }
        wrap.replaceChildren(...(out.length ? out : [h('p', {}, q ? 'No session here matches that. Try fewer words, or choose All.' : 'No saved sessions here yet.')]));
        sub.replaceChildren(head(chosen || 'Server room', chosen ? 'One rack in the server room' : `${state.sessions.length} saved sessions, one disk each`));
      };
      draw();
      loadSessions().then(() => now?.kind === 'archive' && draw());
      setTimeout(() => box.focus());
      return { nodes: [sub, h('div', { class: 'search' }, box), chips, wrap] };
    },

    log() {
      const wrap = h('div', { class: 'body' });
      const mine = token;
      api('log').then((list) => {
        if (mine !== token) return;
        let day = '';
        const out = [];
        for (const r of list) {
          if (dayOf(r.at) !== day) out.push(h('h3', {}, (day = dayOf(r.at))));
          out.push(h('details', {},
            h('summary', { class: 'bay' }, h('i', { class: `led ${r.ok ? 'busy' : 'report'}` }), h('strong', {}, (r.task || r.name).split('\n')[0]),
              h('time', {}, new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
              h('small', {}, [r.name, duration(r.durationMs)].filter(Boolean).join(', '))),
            h('div', {}, r.task && h('p', { class: 'task' }, r.task), h('div', { class: `paper ${r.needsInput ? 'ask' : r.ok ? 'good' : 'bad'}`, html: markdown(r.text) }),
              h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => openChat(r.sessionId) }, 'Open conversation')))));
        }
        wrap.replaceChildren(...(out.length ? out : [h('p', {}, 'Nothing here yet. Every task that finishes while the office is open gets written down here.')]));
      }, (e) => notice(e.message));
      return { nodes: [head('Work log', 'Finished tasks, newest first'), wrap] };
    },
  };

  function open(kind, id, options) {
    token++;
    now = { kind, id };
    root.classList.toggle('dark', kind === 'chat');
    const view = views[kind](id, options);
    now = { kind, id, refresh: view.refresh, keys: view.keys };
    root.replaceChildren(...view.nodes);
    root.hidden = false;
    onOpen(kind, id);
    if (options?.reading) rest();
    else if (!root.contains(document.activeElement)) (root.querySelector('form textarea') || root.querySelector('h2'))?.focus();
  }

  function rest() {
    const el = root.querySelector('.log') || root.querySelector('.bay, .disk') || root.querySelector('h2');
    el?.focus();
  }

  function close() {
    if (!now) return;
    token++;
    now = null;
    root.hidden = true;
    root.replaceChildren();
    onClose();
  }

  return { open, close, actions, letGo: actions.letGo, refresh: () => now?.refresh?.(), current: () => now?.kind, id: () => now?.id, keys: () => now?.keys, rest };
}
