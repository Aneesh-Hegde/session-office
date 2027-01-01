import { h, ago, dialog } from './ui.js';
import { byUrgency, STATUS, statusOf } from './chat.js';

const HELP = [
  ['Anywhere', [['f', 'All features'], ['t', 'Your tablet: approvals, replies, merge desk (g then a in a conversation)'], ['1 to 9', 'Open the session with that number'], ['0', 'Today: what broke, what is done, what is left'], ['b', 'The bug bounty, in a big view'], ['g then f', 'The error feed on your computer'], ['n / N', 'Next or previous session that needs you'], ['Space or /', 'Search all sessions'], ['g then m, s, l', 'Meeting room, server room, work log'], ['g then n, p', 'New session, people'], ['g then 1, 2, 3', 'Frontend, security and PR review heads'], ['g then o', 'Org chart: leads and their reviews'], ['g then u', 'Sync up: everyone reports in the meeting room'], ['g then r, c, e', 'Pull requests, schedule, wrap up the day'], ['g then w, j', 'Terminal tabs, music'], ['g then i', 'Your iPhone, and keeping this computer awake'], ['g then b', 'Send one task to several'], ['p', 'Start or stop the radio'], ['m then a letter', 'Mark the open session'], ["' then the letter", 'Go to that mark'], ['Esc', 'Stop typing, then close'], ['?', 'Show these keys']]],
  ['On the floor', [['h j k l', 'Walk'], ['e', 'Use the closest thing: a person, the newspaper, your computer, the backlog, a rack, the dog…'], ['X', 'Layoff or PIP for whoever is closest']]],
  ['In a conversation', [['i', 'Type a message'], ['↑ / ↓', 'While typing: your earlier messages, and back'], ['Ctrl+c', 'Clear what you typed, or stop the work if the box is empty'], ['/', 'While typing: Claude Code commands. Tab fills one in, Enter runs it'], ['j / k', 'Scroll'], ['Ctrl+d / Ctrl+u', 'Scroll half a page'], ['g g / G', 'Go to the top or bottom'], ['J / K', 'Next or previous session in the list'], ['y / x', 'Allow or refuse a permission'], ['r', 'Mark the answer as read'], ['c', 'Catch me up'], ['X', 'Layoff or PIP'], ['o', 'Expand or collapse everything'], ['t', 'Show the terminal tab']]],
  ['In the picture editor', [['d a b t', 'Draw, arrow, box, text'], ['x', 'Cover something private'], ['c, then Enter', 'Crop'], ['r', 'Rotate'], ['u / U', 'Undo or redo'], ['i', 'Write the message. Enter sends'], ['Esc', 'Back to the message, pictures kept']]],
  ['On the tablet', [['j / k', 'Next or previous card'], ['y / x', 'Allow or refuse'], ['1 to 9', 'Send that quick reply'], ['r', 'Mark as read'], ['i', 'Write a message'], ['↑ / ↓', 'While typing: your earlier messages'], ['Ctrl+c', 'Clear what you typed, or stop the work'], ['Esc', 'Stop typing, then put it away']]],
  ['In a list', [['j / k', 'Move'], ['Enter', 'Open']]],
];
const TYPING = /^(INPUT|TEXTAREA|SELECT)$/;

export function createKeys({ state, panels, notice, numbers, walk, stopWalking, useNearest, letGoNearest, radio, syncUp, brief, feed, tablet }) {
  let prefix = '', prefixTimer;
  const marks = (() => {
    try {
      return JSON.parse(localStorage.marks || '{}');
    } catch {
      return {};
    }
  })();
  const open = (id) => panels.open('chat', id, { reading: true });

  function help() {
    dialog('Keys', h('div', { class: 'help' }, HELP.map(([title, rows]) => h('section', {}, h('h3', {}, title), h('dl', {}, rows.map(([k, what]) => [h('dt', {}, k), h('dd', {}, what)]))))));
  }

  function find() {
    let at = 0, found = [];
    const prompts = new Map(state.sessions.map((s) => [s.id, s.lastPrompt]));
    const list = h('div', { class: 'found', role: 'listbox', id: 'found' });
    const input = h('input', { type: 'text', placeholder: 'Search by name, last message or category', 'aria-label': 'Find a session', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found', autocomplete: 'off', spellcheck: 'false', oninput: () => {
      at = 0;
      draw();
    } });
    const pick = (id) => {
      d.close();
      open(id);
    };
    const draw = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      const named = (s) => words.every((w) => s.name.toLowerCase().includes(w));
      const people = [...state.workers].sort(byUrgency).map((w) => ({ id: w.id, name: w.name, note: STATUS[statusOf(w)], led: statusOf(w), text: `${w.name} ${w.cwd} ${w.category} ${prompts.get(w.id) || ''}` }));
      const saved = state.sessions.filter((s) => !state.byId.has(s.id)).map((s) => ({ id: s.id, name: s.title, note: `${s.category}, ${ago(s.updatedAt)}`, led: '', text: `${s.title} ${s.lastPrompt} ${s.category}` }));
      found = [...people, ...saved].filter((s) => words.every((w) => s.text.toLowerCase().includes(w))).sort((a, b) => named(b) - named(a)).slice(0, 12);
      list.replaceChildren(...found.map((s, i) => h('button', { type: 'button', class: 'bay', role: 'option', id: `found-${i}`, tabindex: -1, 'aria-selected': String(i === at), onclick: () => pick(s.id) }, h('i', { class: `led ${s.led}` }), h('strong', {}, s.name), h('time', {}, s.note))));
      if (!found.length) list.append(h('p', { class: 'hint' }, 'No session matches that.'));
      input.setAttribute('aria-activedescendant', found.length ? `found-${at}` : '');
    };
    const d = dialog('Find a session', input, list);
    input.onkeydown = (e) => {
      const move = { ArrowDown: 1, ArrowUp: -1 }[e.key] || (e.ctrlKey && { n: 1, j: 1, p: -1, k: -1 }[e.key]);
      if (move && found.length) {
        e.preventDefault();
        at = (at + move + found.length) % found.length;
        draw();
      } else if (e.key === 'Enter' && !e.isComposing && found[at]) {
        e.preventDefault();
        pick(found[at].id);
      }
    };
    draw();
  }

  const current = () => (panels.current() === 'chat' ? panels.id() : null);
  function cycle(list, step, none) {
    if (!list.length) return notice(none);
    const i = list.indexOf(current());
    open(list[i < 0 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length]);
  }

  function withPrefix(first, k) {
    if (first === 'g') {
      const kind = { t: 'today', r: 'prs', c: 'schedule', e: 'wrap', w: 'tabs', j: 'music', b: 'broadcast', m: 'board', s: 'archive', l: 'log', n: 'hire', p: 'staff', o: 'org', i: 'phone' }[k];
      const head = { 1: 'frontend', 2: 'security', 3: 'pr' }[k];
      if (head) panels.open('head', head);
      else if (kind) panels.open(kind);
      else if (k === 'u') syncUp();
      else if (k === 'f') feed();
      else if (k === 'a') tablet();
      else if (k === 'g') panels.keys()?.scroll('top');
    } else if (/^[a-z]$/.test(k)) {
      if (first === "'") return marks[k] ? open(marks[k]) : notice(`Nothing is marked with ${k}.`);
      if (!current()) return notice('Open a session first, then mark it.');
      marks[k] = current();
      try {
        localStorage.marks = JSON.stringify(marks);
      } catch {}
      notice(`Marked. Press ' then ${k} to come back.`);
    }
  }

  function moveInList(step) {
    const rows = [...document.querySelectorAll('#panel :is(.bay, .disk)')];
    if (!rows.length) return;
    const i = rows.indexOf(document.activeElement);
    rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + step))].focus();
  }

  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.isComposing) return;
    const typing = TYPING.test(e.target.tagName);
    if (e.key === 'Escape') {
      e.preventDefault();
      prefix = '';
      return typing && panels.current() ? panels.rest() : panels.close();
    }
    if (typing || e.metaKey || e.altKey) return;
    const chat = panels.current() === 'chat' ? panels.keys() : null;
    if (e.ctrlKey) {
      if (chat?.cancel(e)) return;
      if (chat && (e.key === 'd' || e.key === 'u')) {
        e.preventDefault();
        chat.scroll(e.key === 'd' ? 'halfdown' : 'halfup');
      }
      return;
    }
    const k = e.key;
    if (k.length > 1 && !k.startsWith('Arrow')) return;
    if (k === ' ' && /^(BUTTON|SUMMARY)$/.test(e.target.tagName)) return;
    clearTimeout(prefixTimer);
    if (prefix) {
      const first = prefix;
      prefix = '';
      e.preventDefault();
      return withPrefix(first, k);
    }
    const act = () => {
      if ("gm'".includes(k)) {
        prefix = k;
        prefixTimer = setTimeout(() => (prefix = ''), 1500);
      } else if (/^[1-9]$/.test(k)) {
        const id = [...numbers].find(([, n]) => n === Number(k))?.[0];
        if (id) open(id);
        else notice(`Nobody has number ${k}.`);
      } else if (k === 'n' || k === 'N') cycle([...numbers].sort((a, b) => a[1] - b[1]).map(([id]) => id), k === 'n' ? 1 : -1, 'Nobody needs you right now.');
      else if (k === ' ' || k === '/') find();
      else if (k === '?') help();
      else if (k === 'f') panels.open('menu');
      else if (k === '0') panels.open('today');
      else if (k === 'b') !e.repeat && brief();
      else if (k === 't' && !chat) tablet();
      else if (k === 'p') !e.repeat && radio.toggle();
      else if (chat) {
        const run = { i: () => chat.type(), j: () => chat.scroll('down'), k: () => chat.scroll('up'), ArrowDown: () => chat.scroll('down'), ArrowUp: () => chat.scroll('up'), G: () => chat.scroll('bottom'), y: () => !e.repeat && chat.answer('yes'), x: () => !e.repeat && chat.answer('no'), r: () => !e.repeat && chat.read(), c: () => !e.repeat && chat.recap(), o: () => chat.expand(), t: () => chat.tab(), X: () => panels.letGo(current()), J: () => cycle([...state.workers].sort(byUrgency).map((w) => w.id), 1), K: () => cycle([...state.workers].sort(byUrgency).map((w) => w.id), -1) }[k];
        if (!run) return false;
        run();
      } else if (panels.current()) {
        if (k === 'j' || k === 'ArrowDown') moveInList(1);
        else if (k === 'k' || k === 'ArrowUp') moveInList(-1);
        else return false;
      } else if (walk(k)) return true;
      else if (k === 'e' || k === 'E') !e.repeat && useNearest();
      else if (k === 'X') letGoNearest();
      else return false;
      return true;
    };
    if (act() !== false) e.preventDefault();
  });
  addEventListener('keyup', (e) => stopWalking(e.key));
  addEventListener('blur', () => stopWalking());
  return { help, find };
}
