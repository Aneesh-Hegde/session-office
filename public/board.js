import { h, api, ago, folder } from './ui.js';
import { byUrgency, savedPermission, STATUS, statusOf } from './chat.js';
import { laneOf } from './life.js';
import { COLORS, lookOf, nextColor } from './notes.js';

const LANES = [
  ['todo', 'To do', 'Nothing waiting. Write a note above.'],
  ['given', 'Doing', 'Drag a note here when you start on it, or give it to a session.'],
  ['done', 'Done', 'Tick a note and it lands here.'],
];
const LONG = 150, SHOWN = 12;
const onDay = (due) => {
  const d = new Date(`${due}T00:00`);
  return Number.isNaN(+d) ? due : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const late = (due) => new Date(`${due}T23:59:59`) < Date.now();

export function createBoard({ state, notice, openChat, head }) {
  return function board() {
    const wide = new Set();
    let key = '', dirs = [], giving = null, picked = '', all = false, dragged = null, editing = null, color = 'yellow', chosen = false;
    const send = async (path, data = {}) => {
      try {
        await api(path, data);
        return true;
      } catch (e) {
        notice(e.message);
        return false;
      }
    };
    const act = (text, onclick, tip) => h('button', { type: 'button', class: 'act', 'data-act': text, 'data-tip': tip, onclick }, text);
    const move = (t, status) => send(`board/${t.id}/move`, { status });

    const box = h('textarea', { name: 'text', rows: 1, required: true, 'aria-label': 'New task', placeholder: 'Write a note, then press Enter' });
    const swatches = (now, set) => h('div', { class: 'swatches', role: 'group', 'aria-label': 'Note colour' }, Object.entries(COLORS).map(([c, hex]) => h('button', { type: 'button', 'aria-label': c, 'aria-pressed': String(c === now), 'data-tip': `Make it ${c}`, style: `background:${hex}`, onclick: (e) => {
      for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      set(c);
    } })));
    const paint = () => {
      form.dataset.color = color;
      form.querySelector('.swatches').replaceWith(swatches(color, (c) => {
        chosen = true;
        form.dataset.color = color = c;
      }));
    };
    const form = h('form', { class: 'new-card', 'data-color': color, onsubmit: async (e) => {
      e.preventDefault();
      if (box.value.trim() && (await send('board', { text: box.value, color }))) {
        box.value = '';
        if (!chosen) color = nextColor(color);
        paint();
      }
      box.focus();
    } }, box, h('div', { class: 'swatches' }), h('button', { class: 'btn' }, 'Stick it up'));
    paint();
    box.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    };

    const bring = (from, label) => {
      const b = h('button', { type: 'button', class: 'btn', onclick: async () => {
        b.disabled = true;
        b.textContent = from === 'linear' ? 'Asking Linear…' : 'Reading…';
        try {
          const { added } = await api(`sync/${from}`, {});
          notice(added ? `Added ${added} from ${from === 'wiki' ? 'your wiki' : 'Linear'}.` : 'Nothing new to add.');
        } catch (e) {
          notice(e.message);
        }
        b.disabled = false;
        b.textContent = label;
      } }, label);
      return b;
    };

    function pick(t) {
      editing = null;
      giving = t?.id || null;
      picked = '';
      draw(true);
      const el = giving ? lanes.querySelector('.give select') : null;
      el?.focus();
      el?.closest('.sticky').scrollIntoView({ block: 'nearest' });
    }

    function edit(t) {
      giving = null;
      editing = t ? { id: t.id, text: t.text, color: lookOf(t).color } : null;
      draw(true);
      const el = lanes.querySelector('.rewrite');
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
      el?.closest('.sticky').scrollIntoView({ block: 'nearest' });
    }

    function rewrite(t) {
      const save = async () => {
        const { text, color: hue } = editing;
        if (!(await send(`board/${t.id}/edit`, { text, color: hue }))) return;
        const now = state.tasks.find((x) => x.id === t.id);
        if (now) Object.assign(now, { text: text.trim(), color: hue });
        edit(null);
      };
      const words = h('textarea', { class: 'rewrite', rows: 4, 'aria-label': 'Note text', oninput: () => (editing.text = words.value), onkeydown: (e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing)) {
          e.preventDefault();
          e.stopPropagation();
          e.key === 'Escape' ? edit(null) : save();
        }
      } });
      words.value = editing.text;
      return h('div', {}, words, swatches(editing.color, (c) => {
        editing.color = c;
        words.closest('.sticky').dataset.color = c;
      }), h('div', { class: 'acts' }, act('Save', save, 'Save this note'), act('Cancel', () => edit(null), 'Leave it as it was')));
    }

    function give(t) {
      const who = h('select', { 'aria-label': `Give to a session: ${t.text.slice(0, 60)}`, onchange: () => {
        picked = who.value;
        go.disabled = !picked;
      } },
        h('option', { value: '' }, 'Choose who gets it'),
        h('optgroup', { label: 'Sessions' }, [...state.workers].sort((a, b) => (a.status === 'busy') - (b.status === 'busy') || byUrgency(a, b)).map((w) => h('option', { value: `s:${w.id}`, disabled: !!w.waitingFor }, `${w.name} (${STATUS[statusOf(w)].toLowerCase()})`))),
        h('optgroup', { label: 'New session in' }, dirs.map((d) => h('option', { value: `d:${d}` }, folder(d)))));
      const go = h('button', { type: 'button', class: 'btn main', onclick: async () => {
        go.disabled = true;
        const target = picked.slice(2);
        if (await send(`board/${t.id}/start`, picked.startsWith('s:') ? { sessionId: target } : { cwd: target, permission: savedPermission() })) pick(null);
        else go.disabled = false;
      } }, 'Give');
      who.value = picked;
      if (who.selectedIndex < 0) who.value = picked = '';
      go.disabled = !picked;
      return h('div', { class: 'give' }, who, go, act(t.mine ? 'Keep it myself' : 'Cancel', () => pick(null), t.mine ? 'You are doing this one' : 'Leave it where it is'));
    }

    function card(t, lane) {
      const done = lane === 'done', look = lookOf(t), open = giving === t.id || editing?.id === t.id, long = t.text.length > LONG || t.text.split('\n').length > 4;
      const tick = h('button', { type: 'button', class: 'tick', 'data-act': 'tick', 'aria-label': `${done ? 'Move back to To do' : 'Mark done'}: ${t.text.slice(0, 60)}`, 'data-tip': done ? 'Move back to To do' : 'Mark as done', onclick: () => move(t, done ? 'todo' : 'done') });
      const star = h('button', { type: 'button', class: 'star', 'data-act': 'star', 'aria-label': `Important: ${t.text.slice(0, 60)}`, 'aria-pressed': String(!!t.star), 'data-tip': t.star ? 'Take the star off' : 'Star it, so it stays on top', onclick: () => send(`board/${t.id}/edit`, { star: !t.star }) }, t.star ? '★' : '☆');
      const facts = [
        t.priority && h('b', { class: /^(p?[01]|urgent|high)$/i.test(t.priority) ? 'hot' : '' }, t.priority.toUpperCase()),
        t.source && h('a', { href: t.url, target: '_blank', rel: 'noopener' }, t.source),
        t.due && !done && h('span', { class: late(t.due) ? 'hot' : '' }, `${late(t.due) ? 'Was due' : 'Due'} ${onDay(t.due)}`),
        done && t.doneAt && h('span', {}, `Done ${ago(t.doneAt)}`),
      ].filter(Boolean);
      const news = lane === 'given' && h('p', { class: `news ${t.failed ? 'news-bad' : t.answered ? 'news-ask' : ''}` }, t.failed ? `${t.who} did not finish. ${t.note || ''}` : t.mine ? 'You are on it' : t.answered ? `${t.who} replied. Tick it if you are happy.` : `${t.who} is working on it`);
      const el = h('li', { class: `sticky sticky-${lane} held-${look.held} ${open ? 'open' : ''}`, 'data-color': editing?.id === t.id ? editing.color : look.color, style: `--tilt:${look.tilt}deg`, draggable: open ? null : 'true', 'data-id': t.id }, h('div', { class: 'top' }, tick, star), editing?.id === t.id ? rewrite(t) : h('div', { class: 'inside' },
        h('p', { class: `words ${long && !wide.has(t.id) ? 'cut' : ''}`, ondblclick: () => edit(t) }, t.text),
        long && act(wide.has(t.id) ? 'Show less' : 'Show more', () => {
          wide.has(t.id) ? wide.delete(t.id) : wide.add(t.id);
          draw(true);
        }, 'Show or hide the rest of this task'),
        facts.length ? h('p', { class: 'facts' }, facts) : '', news,
        giving === t.id ? give(t) : h('div', { class: 'acts' },
          lane !== 'done' && t.status === 'todo' && act(lane === 'given' && !t.mine ? 'Give again' : 'Give to…', () => pick(t), 'Choose a session to work on this'),
          act('Edit', () => edit(t), 'Change the text or colour'),
          t.sessionId && !t.mine && act('Open session', () => openChat(t.sessionId), 'Open the conversation working on this'),
          lane === 'given' && t.status === 'todo' && act('Put back', () => move(t, 'todo'), 'Move back to To do'),
          done && t.source === 'Wiki' && !t.updatedSource && act('Mark done in wiki too', () => send(`board/${t.id}/finish`), 'Set this task to done in your wiki'),
          done && t.source === 'Linear' && h('a', { class: 'act', href: t.url, target: '_blank', rel: 'noopener' }, 'Close it in Linear'),
          act('Remove', () => send(`board/${t.id}/remove`), 'Take this off the board'))));
      el.ondragstart = (e) => {
        dragged = t;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', t.text);
        el.classList.add('held');
      };
      el.ondragend = () => {
        dragged = null;
        el.classList.remove('held');
        for (const l of lanes.children) l.classList.remove('over');
        draw();
      };
      return el;
    }

    const parts = LANES.map(([id, title]) => {
      const count = h('span'), list = h('ul'), rest = h('div');
      const takes = () => dragged && laneOf(dragged) !== id;
      const el = h('section', { class: `lane lane-${id}`, 'aria-label': title,
        ondragover: (e) => {
          if (!takes()) return;
          e.preventDefault();
          el.classList.add('over');
        },
        ondragleave: (e) => !el.contains(e.relatedTarget) && el.classList.remove('over'),
        ondrop: async (e) => {
          e.preventDefault();
          el.classList.remove('over');
          const t = dragged, ok = takes();
          dragged = null;
          if (!ok) return;
          if (id !== 'given') return move(t, id);
          if (!(await move(t, 'mine'))) return;
          const now = state.tasks.find((x) => x.id === t.id);
          if (!now) return;
          Object.assign(now, { status: 'todo', mine: true, answered: false, failed: false, note: null, doneAt: null });
          pick(now);
        },
      }, h('h3', {}, title, count), id === 'todo' ? form : '', list, rest);
      return { id, el, count, list, rest };
    });
    const lanes = h('div', { class: 'lanes' }, parts.map((p) => p.el));

    function draw(now) {
      const tasks = state.tasks || [];
      const k = JSON.stringify([tasks, dirs.length, giving && state.workers.map((w) => [w.id, w.name, statusOf(w)])]);
      if (!now && (k === key || dragged || editing || lanes.querySelector('select:focus'))) return;
      key = k;
      if (giving && !tasks.some((t) => t.id === giving && t.status === 'todo')) giving = null;
      const on = document.activeElement, back = lanes.contains(on) && on.dataset.act && [on.closest('.sticky')?.dataset.id, on.dataset.act];
      const order = (a, b) => (b.doneAt || 0) - (a.doneAt || 0) || !!b.star - !!a.star || !!b.failed - !!a.failed || !!b.answered - !!a.answered || (a.priority || 'p9').localeCompare(b.priority || 'p9');
      for (const { id, count, list, rest } of parts) {
        const mine = tasks.filter((t) => laneOf(t) === id).sort(order), show = id === 'done' && !all ? mine.slice(0, SHOWN) : mine;
        count.textContent = mine.length;
        list.replaceChildren(...show.map((t) => card(t, id)));
        rest.replaceChildren(...(mine.length ? [] : [h('p', { class: 'nothing' }, LANES.find((l) => l[0] === id)[2])]), ...(show.length < mine.length ? [h('button', { type: 'button', class: 'link', onclick: () => {
          all = true;
          draw(true);
        } }, `Show all ${mine.length}`)] : []));
      }
      if (back) (lanes.querySelector(`[data-id="${back[0]}"] [data-act="${back[1]}"]`) || lanes.querySelector('.tick'))?.focus();
    }
    lanes.addEventListener('focusout', () => setTimeout(draw));
    draw();
    api('folders').then((d) => {
      dirs = d;
      draw();
    }, (e) => notice(e.message));
    const top = head('Meeting room', 'Drag a note when it moves on. Double-click one to rewrite it.');
    top.lastChild.before(h('div', { class: 'imports' }, bring('wiki', 'Bring in wiki tasks'), bring('linear', 'Bring in Linear issues')));
    return { nodes: [top, lanes], refresh: () => draw() };
  };
}
