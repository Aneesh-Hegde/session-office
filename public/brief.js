import { h, api, ago, dayOf, dialog } from './ui.js';
import { markdown } from './markdown.js';

const seen = {
  get: () => {
    try {
      return localStorage.briefSeen;
    } catch {
      return null;
    }
  },
  set: (date) => {
    try {
      localStorage.briefSeen = date;
    } catch {}
  },
};
const dayName = (date) => dayOf(new Date(`${date}T12:00`).getTime());
const paper = (b, attrs) => h('iframe', { src: `/api/brief/${b.date}?v=${b.at}`, sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox', ...attrs });

export function createBrief({ notice, openToday, deliver }) {
  let now = null, key = null, shown = null, fresh = false;

  const check = () => (fresh = !!now?.isToday && seen.get() !== now.date);

  async function open() {
    if (!now) return notice('No bug bounty was found in your wiki yet.');
    if (shown?.open) return;
    let brief, canRun;
    try {
      ({ brief, canRun } = await api('brief'));
    } catch (e) {
      return notice(e.message);
    }
    if (!brief) return notice('No bug bounty was found in your wiki yet.');
    if (shown?.open) return;
    if (brief.isToday) seen.set(brief.date);
    check();
    const body = h('div', { class: 'sheet', tabindex: -1 });
    const tab = (name, text, tip) => h('button', { type: 'button', class: 'chip', 'data-view': name, 'data-tip': tip, onclick: () => show(name) }, text);
    const tabs = [brief.page && tab('page', 'Front page', 'The newspaper version'), tab('note', 'Full note', 'Every issue, count and log link')].filter(Boolean);
    const run = !brief.isToday && canRun && h('button', { type: 'button', class: 'btn', 'data-tip': "Start today's bug bounty now. It takes a while", onclick: async () => {
      run.disabled = true;
      try {
        await api('brief', {});
        notice('Started. It takes a while, and is brought to your office when it is ready.');
        d.close();
      } catch (e) {
        run.disabled = false;
        notice(e.message);
      }
    } }, 'Run it now');
    const show = (name) => {
      for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.view === name));
      body.scrollTop = 0;
      if (name === 'note') return body.replaceChildren(h('article', { class: 'md', html: markdown(brief.text) }));
      const frame = paper(brief, { title: 'Bug bounty front page' });
      const ready = setInterval(() => {
        const doc = frame.contentDocument;
        if (!frame.isConnected) return clearInterval(ready);
        if (!doc?.body || doc.URL === 'about:blank') return;
        clearInterval(ready);
        const fit = () => (frame.style.height = `${doc.body.offsetHeight}px`);
        new ResizeObserver(fit).observe(doc.body);
        doc.addEventListener('keydown', (e) => e.key === 'Escape' && d.close());
      }, 50);
      body.replaceChildren(frame);
    };
    const d = dialog('Bug bounty',
      h('header', {}, h('div', {}, h('h2', {}, brief.isToday ? "Today's bug bounty" : `Bug bounty, ${dayName(brief.date).toLowerCase()}`), h('p', {}, brief.isToday ? `Ready ${ago(brief.at)}` : 'Today\'s is not ready yet. This is the last one.')),
        h('div', { class: 'chips' }, tabs), run,
        h('button', { type: 'button', class: 'btn', 'data-tip': 'See the issues in Today, to give one to a session or add it to the backlog', onclick: () => {
          d.close();
          openToday();
        } }, 'Give out the issues'),
        h('a', { class: 'btn', href: brief.url, 'data-tip': 'Open the note in Obsidian' }, 'Obsidian'),
        h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => d.close() }, '×')),
      body);
    d.classList.add('big');
    shown = d;
    show(tabs[0].dataset.view);
    body.focus();
  }

  return {
    open,
    state: () => (!now ? 'none' : fresh ? 'fresh' : now.isToday ? 'read' : 'old'),
    tip: () => (!now ? ['Bug bounty', 'Nothing has been delivered yet'] : now.isToday ? ["Today's bug bounty", now.headline, 'Click to read it (b)'] : [`Bug bounty, ${dayName(now.date).toLowerCase()}`, "Today's is not ready yet", 'Click to read this one (b)']),
    update(b) {
      const next = b ? `${b.date}:${b.at}:${b.page}:${b.isToday}` : '';
      if (next === key) return;
      const arrived = key !== null && b?.isToday && !(now?.isToday && now.date === b.date);
      key = next;
      now = b || null;
      check();
      if (arrived) deliver();
    },
  };
}
