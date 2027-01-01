import { h, dialog } from './ui.js';

const MAX = 2000;
const COLORS = [['Red', '#ff3b30'], ['Yellow', '#ffd60a'], ['Green', '#34c759'], ['Blue', '#0a84ff'], ['White', '#ffffff'], ['Black', '#111111']];
const SIZES = [['Thin', 3], ['Medium', 6], ['Thick', 12]];
const TOOLS = [['draw', 'Draw', 'd', 'Draw freely'], ['arrow', 'Arrow', 'a', 'Drag to point at something'], ['box', 'Box', 'b', 'Drag a frame around something'], ['text', 'Text', 't', 'Click to write. Drag a text to move it'], ['cover', 'Cover', 'x', 'Black out something private. It cannot be uncovered after sending'], ['crop', 'Crop', 'c', 'Drag over the part to keep']];
const saved = { tool: 'draw', color: COLORS[0][1], size: SIZES[1][1] };

const sheet = (w, h_) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h_)) });
export const now = (pic) => pic.states[pic.at];

export async function loadPicture(file) {
  const map = await createImageBitmap(file).catch(() => null);
  if (!map) throw new Error(`${file.name || 'That file'} could not be opened as a picture.`);
  const k = Math.min(1, MAX / Math.max(map.width, map.height)), base = sheet(map.width * k, map.height * k), g = base.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(map, 0, 0, base.width, base.height);
  map.close();
  return { photo: file.type === 'image/jpeg', at: 0, states: [{ base, marks: [] }] };
}

const font = (m) => `700 ${m.size}px 'Avenir Next', 'Segoe UI', system-ui, sans-serif`;

function drawMark(g, m) {
  g.save();
  g.strokeStyle = g.fillStyle = m.color;
  g.lineWidth = m.size;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (m.kind === 'draw') {
    const [[x, y], ...rest] = m.points;
    g.moveTo(x, y);
    if (!rest.length) g.lineTo(x + 0.1, y);
    rest.forEach(([px, py], i) => {
      const next = rest[i + 1];
      if (next) g.quadraticCurveTo(px, py, (px + next[0]) / 2, (py + next[1]) / 2);
      else g.lineTo(px, py);
    });
    g.stroke();
  } else if (m.kind === 'arrow') {
    const [[x, y], [tx, ty]] = m.points, turn = Math.atan2(ty - y, tx - x), head = Math.min(m.size * 5, Math.hypot(tx - x, ty - y));
    g.moveTo(x, y);
    g.lineTo(tx, ty);
    for (const side of [-0.5, 0.5]) {
      g.moveTo(tx, ty);
      g.lineTo(tx - head * Math.cos(turn + side), ty - head * Math.sin(turn + side));
    }
    g.stroke();
  } else if (m.kind === 'text') {
    g.font = font(m);
    g.textBaseline = 'top';
    g.lineWidth = m.size / 6;
    g.strokeStyle = m.color === '#111111' ? '#ffffff' : '#111111';
    g.strokeText(m.text, m.x, m.y);
    g.fillText(m.text, m.x, m.y);
  } else {
    const r = area(m.points);
    if (m.kind === 'box') g.strokeRect(r.x, r.y, r.w, r.h);
    else {
      g.fillStyle = '#111111';
      g.fillRect(Math.floor(r.x), Math.floor(r.y), Math.ceil(r.w) + 1, Math.ceil(r.h) + 1);
    }
  }
  g.restore();
}

const area = ([[x, y], [tx, ty]]) => ({ x: Math.min(x, tx), y: Math.min(y, ty), w: Math.abs(tx - x), h: Math.abs(ty - y) });

function paint(canvas, { base, marks }) {
  if (canvas.width !== base.width || canvas.height !== base.height) Object.assign(canvas, { width: base.width, height: base.height });
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(base, 0, 0);
  for (const m of marks) drawMark(g, m);
  return canvas;
}

const flat = (state) => paint(sheet(state.base.width, state.base.height), state);

export function thumb(pic, tall = 56) {
  const all = flat(now(pic)), k = (tall * 2) / all.height, c = sheet(Math.min(all.width * k, tall * 4), tall * 2), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(all, 0, 0, c.width / k, all.height, 0, 0, c.width, c.height);
  c.style.height = `${tall}px`;
  return c;
}

export async function toFile(pic) {
  const c = flat(now(pic)), as = (type, q) => new Promise((r) => c.toBlob(r, type, q));
  if (!pic.photo) {
    const png = await as('image/png');
    if (png && png.size < 3.5e6) return png;
  }
  const solid = sheet(c.width, c.height), g = solid.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(c, 0, 0);
  for (const q of [0.92, 0.8, 0.6]) {
    const jpeg = await new Promise((r) => solid.toBlob(r, 'image/jpeg', q));
    if (jpeg && (jpeg.size < 3.5e6 || q === 0.6)) return jpeg;
  }
  throw new Error('That picture could not be prepared.');
}

export function openEditor({ pics, at = 0, caption, addMore, onclose, onsend }) {
  const canvas = h('canvas', { 'aria-label': 'Picture' }), stage = h('div', { class: 'stage' }, canvas);
  const strip = h('div', { class: 'strip' }), tools = h('div', { class: 'group', role: 'group', 'aria-label': 'Tools' });
  const text = h('textarea', { rows: 1, 'aria-label': 'Message', placeholder: 'Add a message' }, caption);
  let { tool, color, size } = saved, live = null, cut = null, writing = null, sending = false;
  const pic = () => pics[at];
  const unit = () => Math.max(now(pic()).base.width, now(pic()).base.height) / 1000;

  function commit(state) {
    const p = pic();
    p.states = [...p.states.slice(0, p.at + 1), state].slice(-40);
    p.at = p.states.length - 1;
    show();
  }
  const step = (by) => {
    finishText();
    cut = null;
    const p = pic();
    p.at = Math.max(0, Math.min(p.states.length - 1, p.at + by));
    show();
  };
  const addMark = (m) => commit({ base: now(pic()).base, marks: [...now(pic()).marks, m] });

  function draw() {
    const s = now(pic());
    paint(canvas, { base: s.base, marks: live?.mark ? [...s.marks.filter((m) => m !== live.old), live.mark] : s.marks });
    if (!cut) return;
    const g = canvas.getContext('2d'), r = area(cut), w = canvas.width, tall = canvas.height, edge = 2.5 * unit();
    g.fillStyle = 'rgba(8, 18, 14, .62)';
    g.fillRect(0, 0, w, r.y);
    g.fillRect(0, r.y + r.h, w, tall - r.y - r.h);
    g.fillRect(0, r.y, r.x, r.h);
    g.fillRect(r.x + r.w, r.y, w - r.x - r.w, r.h);
    g.strokeStyle = g.fillStyle = '#f0b13c';
    g.lineWidth = edge;
    g.strokeRect(r.x, r.y, r.w, r.h);
    for (const [x, y] of corners(r)) g.fillRect(x - edge * 3, y - edge * 3, edge * 6, edge * 6);
  }
  const corners = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];

  function fit() {
    const { base } = now(pic()), k = Math.min(stage.clientWidth / base.width, stage.clientHeight / base.height, 3);
    canvas.style.width = `${base.width * k}px`;
    canvas.style.height = `${base.height * k}px`;
  }

  const btn = (label, onclick, attrs = {}) => h('button', { type: 'button', class: 'btn', onclick, ...attrs }, label);
  const undo = btn('Undo', () => step(-1), { 'data-tip': 'Undo (u)' }), redo = btn('Redo', () => step(1), { 'data-tip': 'Redo (U)' });
  const apply = btn('Keep this part', () => crop(), { class: 'btn main', 'data-tip': 'Cut away the rest (Enter)' });
  const go = btn('Send', () => send(), { class: 'btn main', 'data-tip': 'Send the pictures with your message (Enter)' });
  const swatches = h('div', { class: 'group', role: 'group', 'aria-label': 'Colour' }, COLORS.map(([name, c]) => h('button', { type: 'button', class: 'swatch', 'aria-label': name, 'data-tip': name, 'data-color': c, style: `--c: ${c}`, onclick: () => {
    color = saved.color = c;
    controls();
  } })));
  const widths = h('div', { class: 'group', role: 'group', 'aria-label': 'Size' }, SIZES.map(([name, n]) => h('button', { type: 'button', class: 'width', 'aria-label': name, 'data-tip': `${name} lines and text`, 'data-size': n, onclick: () => {
    size = saved.size = n;
    controls();
  } }, h('i', { style: `height: ${n}px` }))));
  tools.append(...TOOLS.map(([id, label, k, tip]) => btn(label, () => pick(id), { 'data-tool': id, 'data-tip': `${tip} (${k})` })));

  function pick(id) {
    finishText();
    tool = saved.tool = id;
    cut = null;
    show();
  }

  function controls() {
    for (const b of tools.children) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    for (const b of swatches.children) b.setAttribute('aria-pressed', String(b.dataset.color === color));
    for (const b of widths.children) b.setAttribute('aria-pressed', String(Number(b.dataset.size) === size));
    swatches.hidden = tool === 'cover' || tool === 'crop';
    widths.hidden = swatches.hidden;
    apply.hidden = !cut;
    undo.disabled = pic().at === 0;
    redo.disabled = pic().at === pic().states.length - 1;
    stage.dataset.tool = tool;
  }

  const tiles = new Map(), more = btn('Add', () => addMore(), { 'data-tip': 'Add another picture. You can also paste or drop it' });
  function tile(p, i) {
    let t = tiles.get(p);
    if (!t) {
      const edit = h('button', { type: 'button', 'data-tip': 'Edit this picture', onclick: () => {
        finishText();
        cut = null;
        at = pics.indexOf(p);
        show();
      } });
      const off = h('button', { type: 'button', class: 'off', 'data-tip': 'Remove this picture', onclick: () => {
        const gone = pics.indexOf(p);
        dropText();
        cut = null;
        pics.splice(gone, 1);
        tiles.delete(p);
        if (!pics.length) return d.close();
        if (gone < at || at === pics.length) at--;
        show();
        strip.children[Math.min(gone, pics.length - 1)].firstChild.focus();
      } }, '×');
      tiles.set(p, (t = { node: h('div', { class: 'tiny' }, edit, off), edit, off }));
    }
    if (t.state !== now(p)) t.edit.replaceChildren(thumb(p, 48));
    t.state = now(p);
    t.edit.setAttribute('aria-label', `Edit picture ${i + 1}`);
    t.off.setAttribute('aria-label', `Remove picture ${i + 1}`);
    if (i === at) t.edit.setAttribute('aria-current', 'true');
    else t.edit.removeAttribute('aria-current');
    return t.node;
  }

  function show() {
    const on = document.activeElement;
    controls();
    fit();
    draw();
    const nodes = [...pics.map(tile), more];
    if (nodes.length !== strip.children.length || nodes.some((n, i) => n !== strip.children[i])) strip.replaceChildren(...nodes);
    if (on.disabled || on.hidden) d.focus();
  }

  function rotate() {
    finishText();
    cut = null;
    const all = flat(now(pic())), base = sheet(all.height, all.width), g = base.getContext('2d');
    g.translate(base.width, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(all, 0, 0);
    commit({ base, marks: [] });
  }

  function crop() {
    const r = area(cut), base = sheet(r.w, r.h);
    base.getContext('2d').drawImage(flat(now(pic())), -Math.round(r.x), -Math.round(r.y));
    cut = null;
    commit({ base, marks: [] });
  }

  const point = (e) => {
    const r = canvas.getBoundingClientRect(), hold = (n, most) => Math.max(0, Math.min(most, n));
    return [hold(((e.clientX - r.left) * canvas.width) / r.width, canvas.width), hold(((e.clientY - r.top) * canvas.height) / r.height, canvas.height)];
  };
  const textAt = ([x, y]) => now(pic()).marks.findLast((m) => {
    if (m.kind !== 'text') return false;
    const g = canvas.getContext('2d');
    g.save();
    g.font = font(m);
    const wide = g.measureText(m.text).width;
    g.restore();
    return x >= m.x && x <= m.x + wide && y >= m.y && y <= m.y + m.size * 1.2;
  });

  function dropText() {
    const w = writing;
    writing = null;
    w?.input.remove();
  }
  function finishText() {
    if (!writing) return;
    const { input, x, y, old, look } = writing, value = input.value.trim();
    dropText();
    if (value === (old?.text ?? '')) return draw();
    const { base, marks } = now(pic());
    commit({ base, marks: [...marks.filter((m) => m !== old), ...(value ? [{ kind: 'text', text: value, x, y, ...look }] : [])] });
  }
  function write([x, y], old) {
    const look = old ? { color: old.color, size: old.size } : { color, size: size * unit() * 7 }, k = canvas.clientWidth / canvas.width;
    if (!old) y = Math.max(0, y - look.size / 2);
    const input = h('input', { type: 'text', class: 'on-picture', maxlength: 200, 'aria-label': 'Text on the picture', autocomplete: 'off', value: old?.text, style: `left: ${canvas.offsetLeft + x * k}px; top: ${canvas.offsetTop + y * k}px; font-size: ${look.size * k}px; color: ${look.color}; max-width: ${Math.max(60, (canvas.width - x) * k)}px`, onkeydown: (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Enter') finishText();
      else if (e.key === 'Escape') {
        e.preventDefault();
        dropText();
        draw();
      } else return;
      d.focus();
    }, onblur: () => finishText() });
    writing = { input, x, y, old, look };
    stage.append(input);
    if (old) paint(canvas, { base: now(pic()).base, marks: now(pic()).marks.filter((m) => m !== old) });
    input.focus();
  }

  canvas.onpointerdown = (e) => {
    if (e.button || live) return;
    e.preventDefault();
    const p = point(e);
    if (writing) return finishText();
    d.focus();
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'text') {
      const old = textAt(p);
      live = { from: p, old, moved: false };
    } else if (tool === 'crop') {
      const near = cut && corners(area(cut)).findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < (18 * canvas.width) / canvas.clientWidth);
      live = { from: near >= 0 && cut ? corners(area(cut))[(near + 2) % 4] : p, cut: true };
    } else live = { from: p, mark: { kind: tool, color, size: size * unit(), points: tool === 'draw' ? [p] : [p, p] } };
    if (live.mark) draw();
  };
  canvas.onpointermove = (e) => {
    if (!live) return;
    const p = point(e), far = Math.hypot(p[0] - live.from[0], p[1] - live.from[1]) > 4 * unit();
    if (live.cut) {
      if (far) cut = [live.from, p];
    } else if (tool === 'text') {
      if (!live.old || (!far && !live.moved)) return;
      live.moved = true;
      live.mark = { ...live.old, x: live.old.x + p[0] - live.from[0], y: live.old.y + p[1] - live.from[1] };
    } else if (tool === 'draw') live.mark.points.push(p);
    else live.mark.points = [live.from, p];
    draw();
  };
  canvas.onpointerup = (e) => {
    const l = live;
    live = null;
    if (!l) return;
    if (l.cut) {
      if (cut && Math.min(area(cut).w, area(cut).h) < 8) cut = null;
      controls();
      return draw();
    }
    if (tool === 'text') {
      if (!l.moved) return write(l.old ? [l.old.x, l.old.y] : point(e), l.old);
      return commit({ base: now(pic()).base, marks: [...now(pic()).marks.filter((m) => m !== l.old), l.mark] });
    }
    const [a, b] = [l.mark.points[0], l.mark.points.at(-1)];
    if (tool !== 'draw' && Math.hypot(a[0] - b[0], a[1] - b[1]) < 4 * unit()) return draw();
    addMark(l.mark);
  };
  canvas.onpointercancel = () => {
    live = null;
    draw();
  };

  function send() {
    finishText();
    sending = true;
    d.close();
  }
  text.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const d = dialog('Edit pictures', h('div', { class: 'retouch' },
    h('header', {}, tools, btn('Rotate', rotate, { 'data-tip': 'Turn a quarter to the right (r)' }), swatches, widths, h('div', { class: 'group end' }, apply, undo, redo, h('button', { type: 'button', class: 'close', 'aria-label': 'Back to the message', 'data-tip': 'Keep the pictures and go back to the message (Esc)', onclick: () => d.close() }, '×'))),
    stage, h('footer', {}, strip, h('div', { class: 'caption' }, text, go))));
  d.classList.add('editor');
  d.tabIndex = -1;
  d.addEventListener('keydown', (e) => {
    const typing = e.target === text;
    if (e.key === 'Escape') {
      if (!typing && !cut) return;
      e.preventDefault();
      cut = null;
      d.focus();
      return show();
    }
    if (typing) return;
    const k = e.key;
    if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') step(e.shiftKey ? 1 : -1);
    else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (k === 'Enter' && e.target.tagName === 'BUTTON') return;
    else if (k === 'Enter' && cut) crop();
    else if (k === 'Enter' || k === 'i') text.focus();
    else if (k === 'u' || k === 'U') step(k === 'u' ? -1 : 1);
    else if (k === 'r') !e.repeat && rotate();
    else if (TOOLS.some((t) => t[2] === k)) pick(TOOLS.find((t) => t[2] === k)[0]);
    else return;
    e.preventDefault();
  });
  const watch = new ResizeObserver(() => {
    finishText();
    if (pics.length) fit();
  });
  watch.observe(stage);
  d.addEventListener('close', () => {
    finishText();
    watch.disconnect();
    onclose(text.value);
    if (sending) onsend();
  });
  show();
  d.focus();
  return { node: d, added: (i) => {
    finishText();
    cut = null;
    at = i;
    show();
    d.focus();
  } };
}
