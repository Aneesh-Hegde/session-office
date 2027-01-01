import { h, api } from './ui.js';

const kept = new Map();

export function matches(list, text) {
  const arg = /^\/([\w:.-]+) ([\w.-]*)$/.exec(text);
  if (arg) {
    const c = list.find((x) => x.name === arg[1] || x.aliases.includes(arg[1]));
    return (c?.choices || []).filter((x) => x.value.startsWith(arg[2]) && x.value !== arg[2]).map((x) => ({ fill: `/${arg[1]} ${x.value}`, label: x.value, text: x.text, done: true }));
  }
  const q = /^\/([\w:.-]*)$/.exec(text)?.[1].toLowerCase();
  if (q === undefined) return [];
  const rank = (c) => {
    const name = c.name.toLowerCase();
    if (name === q || c.aliases.includes(q)) return 0;
    if (name.startsWith(q)) return 1;
    if (name.split(/[:-]/).some((p) => p.startsWith(q)) || c.aliases.some((a) => a.startsWith(q))) return 2;
    return name.includes(q) ? 3 : 4;
  };
  return list.map((c) => [rank(c), c]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).map(([, c]) => {
    const more = c.choices.length > 0 || c.hint.startsWith('<');
    return { fill: `/${c.name}${more ? ' ' : ''}`, label: `/${c.name}`, hint: c.hint, text: c.tab ? `${c.text}. Opens in its tab` : c.text, done: !more };
  });
}

export function createSlash({ id, box, send, changed }) {
  const menu = h('div', { class: 'slash', role: 'listbox', id: 'slash', 'aria-label': 'Commands', hidden: true });
  let list = null, shown = [], at = 0, closed = '', problem = '', loading = false;
  box.setAttribute('role', 'combobox');
  box.setAttribute('aria-autocomplete', 'list');
  box.setAttribute('aria-controls', 'slash');

  function mark(to, scroll = true) {
    at = to;
    [...menu.querySelectorAll('[role=option]')].forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
    const o = menu.querySelector('[aria-selected=true]');
    if (o) box.setAttribute('aria-activedescendant', o.id);
    if (scroll) o?.scrollIntoView({ block: 'nearest' });
  }
  function say(text, role = 'status') {
    shown = [];
    if (!menu.hidden && menu.getAttribute('role') === role && menu.textContent === text) return;
    menu.setAttribute('role', role);
    menu.replaceChildren(h('p', {}, text));
    menu.hidden = false;
    box.setAttribute('aria-expanded', 'false');
    box.removeAttribute('aria-activedescendant');
  }
  function hide() {
    menu.hidden = true;
    problem = '';
    shown = [];
    box.setAttribute('aria-expanded', 'false');
    box.removeAttribute('aria-activedescendant');
  }
  function take(go) {
    const pick = shown[at];
    box.value = pick.fill;
    changed();
    box.focus();
    if (!pick.done) return draw();
    closed = pick.fill;
    hide();
    if (go) send();
  }
  function draw() {
    const text = box.value;
    if (!/^\/[\w:.-]*( [\w.-]*)?$/.test(text) || text === closed || box.readOnly) return hide();
    closed = '';
    if (!list) {
      if (problem) return say(problem, 'alert');
      say('Loading commands…');
      fetchList();
      return;
    }
    shown = matches(list, text);
    if (!shown.length) return /\s/.test(text) ? hide() : say('No command matches. Enter sends it as you typed it.');
    menu.setAttribute('role', 'listbox');
    menu.replaceChildren(...shown.map((s, i) => h('div', { role: 'option', id: `slash-${i}`, onmousedown: (e) => e.preventDefault(), onmousemove: () => at !== i && mark(i, false), onclick: () => {
      at = i;
      take(false);
    } }, h('b', {}, s.label), s.hint && h('i', {}, s.hint), h('span', {}, s.text))));
    menu.hidden = false;
    box.setAttribute('aria-expanded', 'true');
    mark(0);
  }
  async function fetchList() {
    if (loading) return;
    loading = true;
    if (!kept.has(id)) kept.set(id, api(`commands/${id}`));
    try {
      list = await kept.get(id);
    } catch (e) {
      kept.delete(id);
      problem = `${e.message} You can still type a command and send it.`;
    }
    loading = false;
    setTimeout(() => kept.delete(id), 600000);
    if (document.activeElement === box) draw();
  }

  box.addEventListener('blur', hide);
  return { menu, draw, hide, key(e) {
    if (menu.hidden || e.isComposing) return false;
    if (e.key === 'Escape') {
      closed = box.value;
      hide();
    } else if (!shown.length) return false;
    else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) mark((at + 1) % shown.length);
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) mark((at - 1 + shown.length) % shown.length);
    else if (e.key === 'Tab' && !e.shiftKey) take(false);
    else if (e.key === 'Enter' && !e.shiftKey) take(true);
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  } };
}
