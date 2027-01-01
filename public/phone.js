import { h, ago } from './ui.js';
import { markdown } from './markdown.js';
import { portrait } from './sprites.js';
import { createPictures } from './pictures.js';

const top = document.querySelector('#top'), main = document.querySelector('#main'), lost = document.querySelector('#lost'), foot = document.querySelector('#foot'), toast = document.querySelector('#notice');
const drafts = new Map(), sending = new Set();
const GROUPS = [
  ['Needs you', (p) => p.waitingFor],
  ['Finished', (p) => !p.waitingFor && p.report],
  ['Working', (p) => !p.waitingFor && !p.report && p.status === 'busy'],
  ['Free', (p) => !p.waitingFor && !p.report && p.status !== 'busy'],
];
let people = null, talk = null, view = '', key = '', timer, paired = true, turn = 0;
const open = () => location.hash.slice(1);

function notice(text) {
  clearTimeout(notice.timer);
  toast.textContent = text;
  toast.hidden = false;
  if (toast.showPopover) {
    toast.popover = 'manual';
    if (toast.matches(':popover-open')) toast.hidePopover();
    toast.showPopover();
  }
  notice.timer = setTimeout(() => (toast.hidden = true), 5000);
}

function keepFocus() {
  const on = document.activeElement, where = [top, main].find((x) => x.contains(on)), href = on.getAttribute('href');
  return () => where && (on.isConnected ? on : href && where.querySelector(`a[href="${CSS.escape(href)}"]`))?.focus?.({ preventScroll: true });
}

async function read(res) {
  const reply = await res.json().catch(() => null);
  if (!reply) throw new Error('The office on your computer is not running.');
  if (!res.ok) throw new Error(res.status === 403 ? 'Phone access is off. Turn it on in the office on your computer.' : reply.error);
  return reply;
}

async function get(path, data) {
  let res;
  try {
    res = await fetch(`/api/${path}`, data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(60000) } : { signal: AbortSignal.timeout(12000) });
  } catch {
    if (data) throw new Error('No reply from your computer. Check the conversation before you try again.');
    throw new Error('Cannot reach your computer. It may be asleep, or Tailscale is off on this phone.');
  }
  if (res.status === 401) paired = false;
  return read(res);
}

const line = (p) => (p.asks ? `Wants to use ${p.asks.tool}` : p.waitingFor ? 'Is asking you something' : p.report ? `${p.report.reminder ? 'Reminder' : p.report.ok ? 'Finished' : 'Got stuck'} ${ago(p.report.at)}` : p.status === 'busy' ? p.activity || 'Working' : `In ${p.folder}`);
const attempt = async (path, data = {}) => {
  try {
    return await get(path, data);
  } catch (e) {
    notice(e.message);
    return null;
  } finally {
    tick();
  }
};
const btn = (text, onclick, cls = '', extra = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...extra }, text);
const first = (asks) => asks.parts.find(([k]) => /^(command|file path)$/.test(k))?.[1] || asks.parts[0]?.[1] || '';
const plain = (s) => s.replace(/```[\s\S]*?```/g, ' ').replace(/[#*`|>]/g, '').replace(/\s+/g, ' ').trim();

function pairing() {
  if (view === 'pair') return;
  view = 'pair';
  foot.hidden = true;
  const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 9, required: true, 'aria-label': 'Code', placeholder: '0000 0000' }), go = h('button', {}, 'Pair this phone'), error = h('p', { class: 'error', role: 'alert' });
  top.replaceChildren(h('h1', {}, 'Pretend To Work Inc.'));
  main.replaceChildren(h('form', { onsubmit: async (e) => {
    e.preventDefault();
    go.disabled = true;
    error.textContent = '';
    try {
      await read(await fetch('/api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code.value, name: /iPad/.test(navigator.userAgent) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : 'Phone' }) }));
      paired = true;
      view = key = '';
      return tick();
    } catch (err) {
      error.textContent = err instanceof TypeError ? 'Cannot reach your computer.' : err.message;
      code.select();
    }
    go.disabled = false;
  } }, h('h2', {}, 'Pair this phone'), !navigator.standalone && /iPhone|iPad/.test(navigator.userAgent) && h('p', {}, 'First tap Share, then Add to Home Screen, and open the office from there. A code typed here only works in Safari.'), h('p', {}, 'On your computer, press g then i in the office, then Add a phone.'), code, error, go));
}

function drawList() {
  const k = JSON.stringify([people, people.people.map((p) => p.report && ago(p.report.at))]);
  if (view === 'list' && k === key) return;
  const at = view === 'list' ? main.scrollTop : drawList.at || 0;
  [view, key] = ['list', k];
  foot.hidden = true;
  const refocus = keepFocus(), list = people.people, need = list.filter((p) => p.waitingFor || p.report).length;
  top.replaceChildren(h('h1', {}, 'Pretend To Work Inc.'), h('p', {}, need ? `${need} waiting for you, ${list.filter((p) => p.status === 'busy').length} working` : `Nobody is waiting, ${list.filter((p) => p.status === 'busy').length} working`));
  main.replaceChildren(...GROUPS.flatMap(([title, belongs]) => {
    const here = list.filter(belongs);
    return here.length ? [h('section', {}, h('h2', {}, title), h('ul', {}, here.map((p) => h('li', {}, h('a', { href: `#${p.id}`, class: p.waitingFor ? 'ask' : p.report ? 'done' : '' }, portrait(p.id, 4), h('span', {}, h('strong', {}, p.name), h('small', {}, line(p)), p.asks ? h('code', {}, first(p.asks).slice(0, 600)) : p.report && h('em', {}, plain(p.report.text))))))))] : [];
  }), people.heads.length ? h('a', { href: '#heads', class: 'btn to-heads' }, 'Give work to a head') : '', ...(list.length ? [] : [h('p', { class: 'none' }, people.error || 'Nobody is in the office.')]));
  main.scrollTop = at;
  refocus();
}

function item(i) {
  if (i.kind === 'steps') return h('p', { class: 'ran' }, `${i.n} step${i.n === 1 ? '' : 's'}`);
  if (i.kind === 'pictures') return h('div', { class: 'pics' }, i.refs.map((r) => h('img', { src: `/api/picture/${talk.id}?ref=${encodeURIComponent(r)}`, alt: 'Image from the session', loading: 'lazy' })));
  return i.kind === 'you' ? h('div', { class: 'you' }, i.text) : h('div', { class: 'md', html: markdown(i.text) });
}

function asking(p) {
  const { asks } = p, k = JSON.stringify([p.id, line(p), asks]);
  if (asking.key === k) return asking.box;
  asking.key = k;
  return (asking.box = question(p));
}

function question(p) {
  const { asks } = p;
  if (!asks) return h('div', { class: 'asking' }, h('strong', {}, line(p)), h('p', {}, 'Answer it on your computer.'));
  const answer = (choice) => async () => {
    for (const b of box.querySelectorAll('button')) b.disabled = true;
    const ok = await attempt(`people/${p.id}/answer`, { toolId: asks.toolId, choice });
    if (ok) notice(choice === 'yes' ? 'Allowed once.' : 'Refused.');
    setTimeout(() => {
      for (const b of box.querySelectorAll('button')) b.disabled = false;
    }, ok ? 4000 : 0);
  };
  const box = h('div', { class: 'asking' }, h('strong', {}, line(p)), asks.parts.map(([k, v]) => [h('p', { class: 'part' }, k), h('code', {}, v)]),
    asks.can ? h('div', { class: 'choice' }, btn('Refuse', answer('no')), btn('Allow once', answer('yes'), 'main')) : h('p', {}, asks.long ? 'This is too long to show here. Answer it on your computer.' : 'Answer it on your computer.'));
  return box;
}

function compose(id) {
  const box = h('textarea', { rows: 1, 'aria-label': 'Message', placeholder: 'Write a message', oninput: () => drafts.set(id, box.value) }, drafts.get(id) || '');
  const now = h('div', { class: 'now' }), quick = h('div', { class: 'quick' }), go = btn('Send', () => send(), 'main');
  const pics = createPictures({ key: id, box, target: foot, send: () => send(), notice, unreachable: 'Cannot reach the office on your computer. Your message and pictures are still here.' });
  let shown = '';
  async function say(prompt, pictures = []) {
    if (sending.has(id)) return false;
    sending.add(id);
    compose.now.draw();
    const r = await attempt(`people/${id}/say`, { prompt, pictures });
    sending.delete(id);
    compose.now.draw();
    if (r) notice(r.queued ? 'Queued. It is read when this task is done.' : 'Sent.');
    return !!r;
  }
  async function send() {
    const text = box.value.trim();
    if (sending.has(id) || go.disabled || (!text && !pics.count())) return;
    go.disabled = box.readOnly = true;
    try {
      const { ids, clear } = await pics.upload();
      if (await say(text, ids)) {
        clear();
        drafts.delete(id);
        box.value = '';
      }
    } catch (e) {
      notice(e.message);
    }
    box.readOnly = false;
    compose.now.draw();
  }
  function draw() {
    const p = people?.people.find((x) => x.id === id), k = JSON.stringify([p?.status, p?.waitingFor, p?.report?.at, people?.replies, sending.has(id)]);
    foot.hidden = !p;
    go.disabled = !p || !!p.waitingFor || sending.has(id) || box.readOnly;
    if (!p || k === shown) return;
    shown = k;
    go.textContent = sending.has(id) ? 'Sending…' : 'Send';
    box.placeholder = p.waitingFor ? 'Answer its question first' : p.status === 'busy' ? 'Write what to do next' : 'Write a message';
    now.hidden = p.waitingFor || (p.status !== 'busy' && !p.report);
    now.replaceChildren(...(p.status === 'busy' ? [h('span', {}, 'Working'), btn('Stop', async (e) => {
      e.target.disabled = true;
      if (await attempt(`people/${id}/stop`)) notice('Told it to stop.');
      e.target.disabled = false;
    })] : p.report ? [h('span', {}, 'Waiting for you to read this'), btn('Mark as read', () => attempt(`people/${id}/read`, { at: p.report.at }))] : []));
    quick.hidden = !p.report || p.waitingFor || !people.replies.length;
    quick.replaceChildren(...people.replies.map((t) => btn(t, () => say(t), '', { disabled: sending.has(id) })));
  }
  foot.replaceChildren(now, quick, pics.tray, box, h('div', { class: 'send' }, pics.button, go));
  compose.now = { id, draw };
}

function drawHeads() {
  foot.hidden = true;
  if (view !== 'heads') {
    [view, key] = ['heads', ''];
    top.replaceChildren(h('a', { href: '#', class: 'back', 'aria-label': 'Back to everyone' }, '‹'), h('div', {}, h('h1', {}, 'Give work to a head'), h('p', {}, 'It reports to you when it is done')));
    const link = h('input', { type: 'url', required: true, autocomplete: 'off', placeholder: 'https://github.com/…/pull/12' }), note = h('input', { type: 'text', maxlength: 1000, autocomplete: 'off', placeholder: 'Optional' }), go = h('button', {}, 'Send');
    const pick = h('fieldset');
    main.replaceChildren(h('form', { class: 'give', onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true;
      const id = pick.querySelector(':checked').value, r = await attempt(`heads/${id}`, { link: link.value, note: note.value });
      if (r) {
        notice(`${r.name} is with the ${people.heads.find((l) => l.id === id).name}.`);
        link.value = note.value = '';
      }
      go.disabled = !people.heads.length;
    } }, h('label', {}, 'Pull request link', link), pick, h('label', {}, 'Anything to look at closely', note), go));
  }
  const k = JSON.stringify(people.heads.map((l) => [l.id, l.name]));
  if (k !== key) {
    key = k;
    const pick = main.querySelector('fieldset'), was = pick.querySelector(':checked')?.value, on = pick.contains(document.activeElement), chosen = people.heads.find((l) => l.id === was) || people.heads.at(-1);
    pick.replaceChildren(h('legend', {}, 'Who should look at it?'), ...people.heads.map((l) => h('label', { class: 'head' }, h('input', { type: 'radio', name: 'head', value: l.id, checked: l === chosen }), h('span', {}, l.name, h('small', { 'data-head': l.id })))), ...(chosen ? [] : [h('p', {}, 'No head is in the office. Add one on your computer.')]));
    main.querySelector('form button').disabled = !chosen;
    if (on) pick.querySelector(':checked')?.focus();
  }
  for (const l of people.heads) {
    const at = main.querySelector(`[data-head="${l.id}"]`), now = l.jobs.find((j) => j.state === 'reviewing');
    if (at) at.textContent = now ? `Working on ${now.name}` : l.jobs.length ? `${l.jobs.length} waiting` : 'Free';
  }
}

function drawTalk() {
  if (compose.now?.id !== talk.id) compose(talk.id);
  compose.now.draw();
  const p = people?.people.find((x) => x.id === talk.id), k = JSON.stringify([talk.id, talk.size, talk.error, p && [p.name, line(p), p.asks]]);
  if (view === 'talk' && k === key) return;
  const refocus = keepFocus(), fresh = view !== 'talk' || !main.dataset.full, end = main.scrollTop + main.clientHeight > main.scrollHeight - 120, was = main.scrollTop;
  [view, key] = ['talk', k];
  main.dataset.full = talk.items ? 'yes' : '';
  top.replaceChildren(h('a', { href: '#', class: 'back', 'aria-label': 'Back to everyone' }, '‹'), portrait(talk.id, 3), h('div', {}, h('h1', {}, p?.name || 'Session'), h('p', {}, p ? line(p) : 'Left the office')));
  main.replaceChildren(...(talk.items || []).map(item), !talk.items ? h('p', { class: 'none' }, talk.error || 'Loading…') : '',
    p?.waitingFor ? asking(p) : '');
  main.scrollTop = fresh || end ? main.scrollHeight : was;
  refocus();
}

async function tick() {
  clearTimeout(timer);
  const mine = ++turn, at = open(), id = at === 'heads' ? '' : at;
  try {
    if (id && talk?.id !== id) talk = { id, size: -1 };
    if (id && people) drawTalk();
    const [all, said] = await Promise.all([get('people'), id && get(`people/${encodeURIComponent(id)}?seen=${talk.size}`).catch((e) => ({ error: e.message }))]);
    if (mine !== turn) return;
    people = all;
    if (id && !said.same) talk = said.error ? { ...talk, error: said.error } : { id, ...said };
    lost.hidden = true;
    id ? drawTalk() : at ? drawHeads() : drawList();
  } catch (e) {
    if (mine !== turn) return;
    lost.hidden = !paired;
    if (lost.textContent !== e.message) lost.textContent = e.message;
    if (paired && !view) main.replaceChildren(h('p', { class: 'none' }, 'Still trying. This page opens by itself when your computer answers.'));
    if (!paired) pairing();
  }
  if (!document.hidden && paired) timer = setTimeout(tick, 3000);
}

addEventListener('hashchange', () => {
  toast.hidden = true;
  if (view === 'list') drawList.at = main.scrollTop;
  if (!open() && people && paired) drawList();
  if (paired) tick();
});
const size = () => {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  document.documentElement.style.setProperty('--tall', `${v.height}px`);
  const end = main.scrollTop + main.clientHeight > main.scrollHeight - 60;
  document.body.classList.toggle('typing', v.height < screen.height * 0.75);
  scrollTo(0, 0);
  if (end && view === 'talk') main.scrollTop = main.scrollHeight;
};
window.visualViewport?.addEventListener('resize', size);
window.visualViewport?.addEventListener('scroll', () => window.visualViewport.scale <= 1.01 && scrollTo(0, 0));
size();
document.addEventListener('visibilitychange', () => !document.hidden && paired && tick());
tick();
