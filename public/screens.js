import { api, h } from './ui.js';

const INK = { you: '#ffd27a', text: '#eef3e4', call: '#8fe9bb', result: '#93a99c', add: '#7fe39a', del: '#ff9f90', bad: '#ff9f90', now: '#f0b13c', bold: '#ffffff', code: '#41d29b', link: '#58c49b', line: '#5f8273' };
const FACE = 'ui-monospace, Menlo, Consolas, monospace';
const SPIN = ['·', '✢', '✳', '✻'];

export function createScreens({ busy, still, peek }) {
  let shows = {}, asking = false, shown = '';
  const pictures = new Map();

  async function load() {
    const ids = busy();
    for (const id of pictures.keys()) if (!ids.includes(id)) pictures.delete(id);
    if (asking || document.hidden || !ids.length) return;
    asking = true;
    try {
      shows = await api('screens');
    } catch {
      shows = {};
    }
    asking = false;
  }
  setInterval(load, 1200);

  const now = (w, t) => `${SPIN[still() ? 3 : Math.floor(t / 350) % 4]} ${w.activity || 'Working'}…`;

  function picture(w, t, width, height, size) {
    const s = shows[w.id], line = now(w, t), key = `${s.size}|${line}|${width}x${height}`;
    let p = pictures.get(w.id);
    if (p?.key === key) return p.canvas;
    p ||= { canvas: document.createElement('canvas') };
    p.key = key;
    pictures.set(w.id, p);
    p.canvas.width = width;
    p.canvas.height = height;
    const g = p.canvas.getContext('2d'), gap = size * 1.22, rows = Math.max(1, Math.floor((height - size * 0.5) / gap));
    g.fillStyle = '#0c1512';
    g.fillRect(0, 0, width, height);
    [...s.lines.slice(-(rows - 1 || 1)), { kind: 'now', text: line }].slice(-rows).forEach((l, i) => {
      let x = size * 0.5, left = 80;
      for (const [look, text] of l.spans || [['', l.text]]) {
        const part = text.slice(0, left);
        g.font = `${look === 'bold' ? 700 : 500} ${size}px ${FACE}`;
        g.fillStyle = INK[look || l.kind];
        g.fillText(part, x, size * 1.15 + i * gap);
        x += g.measureText(part).width;
        left -= part.length;
      }
    });
    return p.canvas;
  }

  return {
    has: (id) => !!shows[id],
    draw(g, w, t, { x, y, wide, tall, scale }) {
      const d = devicePixelRatio || 1;
      g.drawImage(picture(w, t, Math.round(wide * d), Math.round(tall * d), Math.max(3.6, 2.7 * scale) * d), x, y, wide, tall);
    },
    peek(w, t, from, avoid) {
      if (!w || !shows[w.id]) {
        peek.hidden = true;
        shown = '';
        return;
      }
      const line = now(w, t), key = `${w.id}|${w.name}|${shows[w.id].size}|${line}`;
      if (key !== shown) {
        shown = key;
        peek.replaceChildren(h('header', {}, w.name), h('div', { class: 'lines' }, ...[...shows[w.id].lines.slice(-10), { kind: 'now', text: line }].map((l) => h('div', { class: `t-${l.kind}` }, l.spans ? l.spans.map(([look, text]) => (look ? h('span', { class: `t-${look}` }, text) : text)) : l.text))));
        peek.hidden = false;
      }
      const wide = peek.offsetWidth, tall = peek.offsetHeight;
      const fits = (x, y) => x >= 8 && y >= 8 && x + wide <= innerWidth - 8 && y + tall <= innerHeight - 8;
      const clear = (x, y) => !avoid.some((r) => x < r.x + r.w && x + wide > r.x && y < r.y + r.h && y + tall > r.y);
      const middle = from.y + from.h / 2 - tall / 2, low = Math.max(8, Math.min(innerHeight - tall - 8, middle));
      const places = [[from.x + from.w / 2 - wide / 2, from.y - tall - 8], [from.x + from.w + 12, low], [from.x - wide - 12, low]];
      const [x, y] = places.find((p) => fits(...p) && clear(...p)) || places.find((p) => fits(...p)) || places[0];
      peek.style.left = `${Math.max(8, Math.min(innerWidth - wide - 8, x))}px`;
      peek.style.top = `${Math.max(8, y)}px`;
    },
  };
}
