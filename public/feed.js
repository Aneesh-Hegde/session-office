import { h, api, ago, dayOf, dialog } from './ui.js';
import { portrait } from './sprites.js';

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const when = (ms) => `${dayOf(ms) === 'Today' ? '' : `${dayOf(ms).toLowerCase()} `}${clock(ms)}`;
const many = (n, one, more) => `${n.toLocaleString()} ${n === 1 ? one : more}`;
const nameOf = (app) => app.replace(/-service(-fleet)?\b/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const SORTS = { serious: ['Most serious', () => 0], latest: ['Latest', (a, b) => b.last - a.last], loudest: ['Loudest', (a, b) => b.count - a.count], people: ['Most people hit', (a, b) => b.people - a.people || b.count - a.count] };

export function createFeed({ state, notice, actions, openChat }) {
  let shown = null, now = null, refresh = null;

  function open() {
    if (shown?.open) return;
    let data = null, error = null, busy = false, sort = 'serious', env = 'prod', app = null, fresh = false;
    const side = h('nav', { 'aria-label': 'Filter the errors' }), posts = h('div', { class: 'posts', tabindex: -1 }), progress = h('div', { class: 'progress', role: 'status' });
    const pick = (text, on, onclick, count) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => {
      onclick();
      draw();
      posts.scrollTop = 0;
      [...side.querySelectorAll('button')].find((b) => b.firstChild.textContent === text)?.focus();
    } }, h('span', {}, text), count != null && h('b', {}, String(count)));
    const task = (p) => `Find the cause of this error and suggest a fix. Do not change anything yet.\nService: ${p.app} (${p.env})\nError: ${p.text}${p.why ? `\nCause so far: ${p.why}` : ''}${p.count ? `\nSeen ${many(p.count, 'time', 'times')}` : ''}${p.url ? `\nLogs: ${p.url}` : ''}`;
    const button = (text, onclick, extra) => h('button', { type: 'button', onclick, ...extra }, text);
    const talk = (id) => {
      d.close();
      openChat(id);
    };

    const post = (p) => h('article', { class: 'post' }, portrait(p.app, 3), h('div', {},
      h('header', {}, h('strong', {}, nameOf(p.app)), h('span', {}, `@${p.app}`), p.last && h('time', {}, ago(p.last)), p.isNew && h('mark', { 'data-tip': 'The last bug bounty does not mention it' }, 'New'), p.env !== 'prod' && h('em', {}, p.env)),
      h('p', {}, p.text), p.why && h('blockquote', {}, p.why),
      h('div', { class: 'stats' }, p.count > 0 && h('span', {}, h('b', {}, p.count.toLocaleString()), p.count === 1 ? ' time' : ' times'), p.people > 0 && h('span', {}, h('b', {}, p.people.toLocaleString()), p.people === 1 ? ' person hit' : ' people hit'), p.count > 1 && p.first && h('span', {}, `since ${when(p.first)}`)),
      p.url && h('a', { class: 'source', href: p.url, target: '_blank', rel: 'noopener noreferrer', 'data-tip': 'Open these log lines' }, h('small', {}, new URL(p.url).host), h('span', {}, 'See the log lines behind this')),
      h('footer', {}, button('Give to a session', () => actions.give(task(p))), button('Add to backlog', () => actions.addToBacklog(task(p))))));

    function drawProgress() {
      const p = now?.pending, w = p && state.byId.get(p.sessionId);
      progress.hidden = !p && !(busy && data);
      if (progress.hidden) return;
      if (!p) return progress.replaceChildren(h('p', {}, 'Sending the request…'));
      const doing = w?.status === 'waiting' ? 'Needs your answer in its tab' : w?.status === 'busy' ? w.activity : 'Finishing up';
      progress.replaceChildren(portrait(p.sessionId, 3), h('p', {}, h('strong', {}, `${p.name} is checking the logs`), h('span', {}, `${doing || 'Thinking'}. Asked ${ago(p.at)}. You can close this; you will be told when it is ready.`)), button('Open conversation', () => talk(p.sessionId)));
    }

    function choose() {
      const people = state.workers.filter((w) => w.source === 'terminal' && w.pid).sort((a, b) => a.name.localeCompare(b.name));
      const who = h('select', { 'aria-label': 'Who should check the logs' }, people.map((w) => h('option', {}, w.name)));
      return h('div', { class: 'empty' }, h('h3', {}, 'Who should check the logs?'), h('p', {}, 'Pick an open session that can read Grafana. The request is typed into its terminal tab, and the office remembers your choice.'), people.length ? h('div', { class: 'row' }, who, h('button', { type: 'button', class: 'go', disabled: busy, onclick: () => load({ name: who.value }) }, 'Ask')) : h('p', {}, 'No session is open in a terminal right now.'));
    }

    function draw() {
      drawPosts();
      if (d.open && document.activeElement === document.body) posts.focus();
    }

    function drawPosts() {
      drawProgress();
      const last = data?.last, wrong = error || now?.error?.text;
      const alert = wrong ? h('div', { class: 'wrong', role: 'alert' }, h('p', {}, wrong), error && !data && button('Try again', () => load()), !error && now.error.sessionId && button('Open conversation', () => talk(now.error.sessionId))) : '';
      if (!last) {
        side.replaceChildren();
        const waiting = busy || now?.pending;
        return posts.replaceChildren(progress, alert, data && !data.who && !waiting ? choose() : waiting ? '' : data ? h('div', { class: 'empty' }, h('h3', {}, 'Nobody has checked the logs yet'), h('p', {}, `${data.who} can look for what broke since the last bug bounty. You can close this while it works.`), h('button', { type: 'button', class: 'go', onclick: () => load({}) }, `Ask ${data.who}`)) : wrong ? '' : h('div', { class: 'empty' }, 'Opening…'));
      }
      const here = last.posts.filter((p) => env === 'all' || p.env === env), apps = new Map();
      for (const p of here) apps.set(p.app, (apps.get(p.app) || 0) + 1);
      if (app && !apps.has(app)) app = null;
      const list = here.filter((p) => (!app || p.app === app) && (!fresh || p.isNew)).sort(SORTS[sort][1]);
      side.replaceChildren(
        h('section', {}, Object.entries(SORTS).map(([k, [text]]) => pick(text, sort === k, () => (sort = k)))),
        h('section', {}, pick('Only new errors', fresh, () => (fresh = !fresh), here.filter((p) => p.isNew).length)),
        h('section', {}, h('h3', {}, 'Where'), [['prod', 'Production'], ['staging', 'Staging'], ['all', 'Both']].map(([k, text]) => pick(text, env === k, () => (env = k)))),
        h('section', {}, h('h3', {}, 'Who is posting'), pick('Everyone', !app, () => (app = null), here.length), [...apps].sort((a, b) => b[1] - a[1]).map(([a, n]) => pick(nameOf(a), app === a, () => (app = a), n))));
      posts.replaceChildren(
        h('div', { class: 'top' }, h('p', {}, h('strong', {}, `Since the bug bounty of ${when(last.since)}`), h('span', {}, `${many(list.length, 'error', 'errors')}. Checked by ${last.name} ${ago(last.at)}.`)), !now?.pending && data.who && h('button', { type: 'button', class: 'go', disabled: busy, 'data-tip': `Ask ${data.who} to check the logs again`, onclick: () => load({}) }, 'Refresh')),
        progress, alert, !data.who && !now?.pending ? choose() : '', last.summary ? h('p', { class: 'summary' }, last.summary) : '',
        ...(list.length ? list.map(post) : [h('div', { class: 'empty' }, h('h3', {}, 'Nobody is complaining'), h('p', {}, here.length ? 'No error matches these filters.' : 'No errors were found here since then.'))]));
    }

    async function load(body) {
      if (busy) return;
      busy = true;
      error = null;
      draw();
      try {
        data = await api('feed', body);
        now = { pending: data.pending, done: data.done, error: data.error };
      } catch (e) {
        error = e.message;
      }
      busy = false;
      if (d.open) draw();
    }

    const d = dialog('Errors since the last bug bounty', h('div', { class: 'screen' },
      h('header', { class: 'site' }, h('h2', {}, 'Blunder'), h('p', {}, 'What your services are posting'), h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => d.close() }, '×')),
      h('div', { class: 'cols' }, side, posts)));
    d.classList.add('monitor');
    shown = d;
    refresh = (changed) => (changed ? load() : drawProgress());
    posts.focus();
    load();
  }

  return {
    open,
    update(next) {
      const was = now;
      now = next || null;
      const changed = !!was && (was.done !== now?.done || was.error?.text !== now?.error?.text || !was.pending !== !now?.pending);
      if (shown?.open) refresh(changed);
      else if (was && now?.done && was.done !== now.done) notice('The error feed is ready. It is on the computer on your desk.');
      else if (was && now?.error && !was.error) notice(`The error feed did not come through. ${now.error.text}`);
    },
  };
}
