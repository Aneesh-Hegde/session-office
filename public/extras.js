import { h, api, folder } from './ui.js';
import { STATUS, statusOf } from './chat.js';
import { STATIONS } from './radio.js';

const plain = (title) => title.replace(/^[^\p{L}\p{N}~/.]+\s/u, '');
const btn = (text, onclick, cls = '', extra = {}) => h('button', { class: `btn ${cls}`, type: 'button', onclick, ...extra }, text);

export function createExtras({ state, notice, head, openChat, watch, radio }) {
  function repeat(every, work) {
    const alive = watch();
    (async () => {
      while (alive()) {
        if (!document.hidden) await work(alive);
        await new Promise((r) => setTimeout(r, every));
      }
    })();
  }

  function keepFocus(wrap, draw) {
    const key = wrap.contains(document.activeElement) && document.activeElement.dataset.key;
    draw();
    if (key) [...wrap.querySelectorAll('[data-key]')].find((e) => e.dataset.key === key)?.focus();
  }

  return {
    tabs() {
      const wrap = h('div', { class: 'body' }, h('p', { class: 'hint' }, 'Looking at your terminal…'));
      let list = null, key = '';
      const row = (t) => {
        const w = state.byId.get(t.sessionId);
        const show = () => api(`tabs/${t.id}/show`, { pid: t.pid }).catch((e) => notice(e.message));
        return h('div', { class: 'tab' },
          h('button', { class: 'bay', 'data-key': t.id, onclick: w ? () => openChat(w.id) : show },
            h('i', { class: `led ${w ? statusOf(w) : ''}` }), h('strong', {}, w?.name || plain(t.title) || 'Empty tab'), h('time', {}, w ? STATUS[statusOf(w)] : t.program),
            h('small', {}, [`Tab ${t.index}${t.selected ? ', in front' : ''}`, w?.status === 'busy' ? w.activity : `in ${folder(t.cwd)}`].join(', '))),
          w && btn('Show', show, '', { 'aria-label': `Show the tab for ${w.name}` }));
      };
      const draw = () => {
        if (!list) return;
        const k = JSON.stringify([list, list.map((t) => state.byId.get(t.sessionId)).map((w) => w && [w.name, statusOf(w), w.activity])]);
        if (k === key) return;
        key = k;
        const windows = [...Map.groupBy(list, (t) => t.window).values()];
        keepFocus(wrap, () => wrap.replaceChildren(...(list.length ? windows.flatMap((tabs, i) => [h('h3', {}, `${tabs[0].label || `Window ${i + 1}`} (${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'})`), ...tabs.map(row)]) : [h('p', {}, 'No tab was found. The office can see tabs in Ghostty on a Mac, and sessions inside tmux on any system.')])));
      };
      repeat(3000, async (alive) => {
        try {
          const next = await api('tabs');
          if (!alive()) return;
          list = next;
          draw();
        } catch (e) {
          if (alive() && !list) wrap.replaceChildren(h('p', {}, e.message));
        }
      });
      return { nodes: [head('Terminal tabs', 'Every terminal tab, updated as they change. Click a session to talk to it, or any other tab to bring it to the front.'), wrap], refresh: draw };
    },

    music() {
      const stations = h('div', { class: 'actions' });
      const volume = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: radio.volume(), 'aria-label': 'Radio volume', oninput: () => radio.level(Number(volume.value)) });
      const browser = h('section', {}, h('p', { class: 'hint' }, 'Looking for music in Brave…'));
      const draw = () => keepFocus(stations, () => stations.replaceChildren(...Object.entries(STATIONS).map(([id, name]) => btn(name, () => (radio.playing() === id ? radio.stop() : radio.play(id)), radio.playing() === id ? 'main' : '', { 'data-key': id, 'aria-pressed': String(radio.playing() === id) }))));
      const links = () => h('div', { class: 'actions' }, h('a', { class: 'btn', href: 'https://open.spotify.com', target: '_blank', rel: 'noopener' }, 'Open Spotify'), h('a', { class: 'btn', href: 'https://music.youtube.com', target: '_blank', rel: 'noopener' }, 'Open YouTube Music'));
      let key = '';
      const show = (m) => {
        if (JSON.stringify(m) === key) return;
        key = JSON.stringify(m);
        const press = (id, action) => async () => {
          try {
            await api('music', { id, action });
            setTimeout(async () => show(await api('music')), 500);
          } catch (e) {
            notice(e.message);
          }
        };
        keepFocus(browser, () => browser.replaceChildren(...(
          m.unsupported ? [h('p', {}, 'Controlling Spotify or YouTube from here only works on a Mac, with Brave.'), links()]
          : m.blocked ? [h('p', {}, 'macOS blocked this. Open System Settings, Privacy & Security, Automation, and allow your terminal to control Brave Browser.')]
          : m.silent ? [h('p', {}, 'Brave did not answer. If macOS is asking whether your terminal may control Brave Browser, choose Allow.')]
          : !m.tabs.length ? [h('p', {}, m.open ? 'No Spotify or YouTube tab is open in Brave.' : 'Brave is not open.'), links()]
          : [...m.tabs.map((t) => h('div', { class: 'song' }, h('strong', {}, t.song || t.title), h('p', { class: 'hint' }, [t.artist, t.site].filter(Boolean).join(', ')),
              m.scripting && h('div', { class: 'actions' }, btn('Previous', press(t.id, 'previous'), '', { 'data-key': `${t.id}-p` }), btn(t.playing ? 'Pause' : 'Play', press(t.id, 'toggle'), 'main', { 'data-key': `${t.id}-t` }), btn('Next', press(t.id, 'next'), '', { 'data-key': `${t.id}-n` })))),
            !m.scripting && h('p', {}, 'To control it from here, turn on View, Developer, Allow JavaScript from Apple Events in Brave.')].filter(Boolean))));
      };
      draw();
      repeat(4000, async (alive) => {
        try {
          const m = await api('music');
          if (alive()) show(m);
        } catch {}
      });
      return { nodes: [head('Music', 'Press p anywhere to start or stop the radio'), h('div', { class: 'body' }, h('h3', {}, 'Office radio'), stations, h('label', { class: 'volume' }, 'Volume', volume), h('h3', {}, 'Playing in Brave'), browser)], refresh: draw };
    },

    broadcast() {
      const picked = new Set(), sent = new Map();
      const list = h('div', { class: 'picks' });
      const box = h('textarea', { rows: 4, required: true, 'aria-label': 'Task for everyone', placeholder: 'Write one task for all of them' });
      const go = h('button', { class: 'btn main' });
      let key = '', sending = false;
      const count = () => {
        go.textContent = sending ? 'Sending…' : `Send to ${picked.size} ${picked.size === 1 ? 'session' : 'sessions'}`;
        go.disabled = sending || !picked.size;
      };
      const draw = () => {
        for (const id of picked) if (!state.byId.has(id)) picked.delete(id);
        const people = [...state.workers].sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.name.localeCompare(b.name));
        const k = JSON.stringify([people.map((w) => [w.id, w.name, statusOf(w), w.category]), [...sent]]);
        if (k !== key) {
          key = k;
          keepFocus(list, () => list.replaceChildren(...people.map((w) => h('label', { class: 'pick' }, h('input', { type: 'checkbox', 'data-key': w.id, checked: picked.has(w.id), disabled: !!w.waitingFor, onchange: (e) => {
            picked[e.target.checked ? 'add' : 'delete'](w.id);
            count();
          } }), h('span', {}, w.name), h('small', {}, sent.get(w.id) || `${w.category || 'Other'}, ${STATUS[statusOf(w)].toLowerCase()}`)))));
        }
        count();
      };
      const form = h('form', { onsubmit: async (e) => {
        e.preventDefault();
        const prompt = box.value.trim();
        if (!prompt || sending || !picked.size) return;
        sending = true;
        sent.clear();
        let failed = 0;
        for (const id of [...picked]) {
          sent.set(id, 'Sending…');
          draw();
          try {
            const w = await api('tasks', { sessionId: id, prompt });
            sent.set(id, w.queued ? 'Queued, it is still working' : 'Sent');
            picked.delete(id);
          } catch (err) {
            failed++;
            sent.set(id, `Not sent. ${err.message}`);
          }
        }
        sending = false;
        if (!failed) box.value = '';
        draw();
        notice(failed ? `${failed} could not be sent. They are still selected.` : 'Sent to everyone you picked.');
      } }, box, go, list);
      draw();
      return { nodes: [head('Send to several', 'The same task goes into each session you pick'), h('div', { class: 'body' }, form)], refresh: draw };
    },
  };
}
