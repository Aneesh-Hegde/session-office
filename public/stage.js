import { h } from './ui.js';
import { markdown } from './markdown.js';
import { portrait } from './sprites.js';

const WORDS = { ask: 'Needs your answer', good: 'Finished', bad: 'Stuck', busy: 'Working', plain: 'Free' };

export function createStage({ root, tones, go, back, next, pause, end, talk }) {
  let list = [], at = -1, says = null;
  const count = h('span', { class: 'count' });
  const bar = h('i');
  const body = h('div', { class: 'slide' });
  const people = h('div', { class: 'faces' });
  const button = (text, onclick, tip, main) => h('button', { type: 'button', class: `btn ${main ? 'main' : ''}`, 'data-tip': tip, onclick }, text);
  const hold = button('Pause', () => pause(), 'Stay on this person (Space)');
  root.append(
    h('header', {}, h('h2', {}, 'Sync up'), count, h('div', { class: 'actions' }, button('Back', back, 'Hear the last person again (left arrow)'), hold, button('Next', next, 'Hear the next person (right arrow)', true), button('End', end, 'Send everyone back to work (Esc)'))),
    h('div', { class: 'meterline' }, bar), body, people);
  body.addEventListener('wheel', () => at >= 0 && body.scrollHeight > body.clientHeight && pause(true), { passive: true });
  const mark = () => [...people.children].forEach((b, i) => b.setAttribute('aria-current', String(i === at)));
  return {
    open(all) {
      list = all;
      at = -1;
      count.textContent = 'Everyone is walking to the meeting room';
      bar.style.width = '0';
      body.replaceChildren(h('p', { class: 'says' }, `${list.length} ${list.length === 1 ? 'person has' : 'people have'} something to say.`));
      people.replaceChildren(...list.map((s, i) => h('button', { type: 'button', 'data-tip': `Hear ${s.name} now`, onclick: () => go(i) }, portrait(s.id, 2), h('span', {}, s.name))));
      hold.textContent = 'Pause';
      mark();
      root.hidden = false;
      root.focus();
    },
    show(i) {
      at = i;
      const s = list[i];
      count.textContent = `${i + 1} of ${list.length}`;
      says = h('p', { class: 'says' }, s.says);
      const status = h('span', { class: 'tone' }, WORDS[s.tone]);
      status.style.color = tones[s.tone];
      const text = s.answer && h('div', { class: 'md' });
      if (text) text.innerHTML = markdown(s.answer);
      const answer = text && h('div', {}, h('h3', {}, s.fresh ? 'Answer' : 'Last answer'), text);
      body.replaceChildren(
        h('div', { class: 'speaker' }, portrait(s.id, 8), h('strong', {}, s.name), status, button('Open conversation', () => talk(s.id), 'End the sync up and open this conversation (Enter)')),
        h('div', { class: 'report' }, says, s.task && !s.says.includes(s.task) ? h('div', {}, h('h3', {}, 'Task'), h('p', {}, s.task)) : '', answer || ''));
      body.scrollTop = 0;
      mark();
      people.children[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    says() {
      if (at >= 0 && says && says.textContent !== list[at].says) says.textContent = list[at].says;
    },
    pause(on) {
      hold.textContent = on ? 'Resume' : 'Pause';
      hold.dataset.tip = on ? 'Carry on (Space)' : 'Stay on this person (Space)';
    },
    progress: (n) => (bar.style.width = `${Math.min(100, n * 100)}%`),
    bottom: () => root.offsetTop + root.offsetHeight,
    close: () => (root.hidden = true),
  };
}
