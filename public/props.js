import { C, box, px } from './paint.js';

export const CUPS = 12;
export const cupSlot = (i) => ({ x: 3 + (i % 6) * 10, y: i < 6 ? -8 : 3, w: 9, h: 10 });

export function drawJukebox(g, x, top, t, on) {
  const glow = (i) => (on ? ['#f0b13c', '#e2702f', '#ff8fa8', '#6fe3a8'][(Math.floor(t / 240) + i) % 4] : ['#c4934a', '#b0603a', '#b06a70', '#62977c'][i % 4]);
  px(g, x + 3, top - 18, 10, 1, C.line);
  px(g, x + 1, top - 17, 14, 2, C.line);
  box(g, x, top - 15, 16, 30, '#a8461f');
  px(g, x + 3, top - 17, 10, 1, glow(0));
  px(g, x + 2, top - 16, 12, 1, glow(0));
  for (let i = 0; i < 4; i++) {
    px(g, x + 1, top - 15 + i * 6, 2, 6, glow(i));
    px(g, x + 13, top - 15 + i * 6, 2, 6, glow(i));
  }
  px(g, x + 4, top - 14, 8, 8, on ? '#ffe9b0' : '#b9ad8b');
  g.fillStyle = C.line;
  g.beginPath();
  g.arc(x + 8, top - 10, 3, 0, 7);
  g.fill();
  const turn = on ? t / 300 : 0;
  px(g, x + 8 + Math.round(1.6 * Math.cos(turn)) - 1, top - 10 + Math.round(1.6 * Math.sin(turn)), 1, 1, '#e2702f');
  px(g, x + 4, top - 5, 8, 3, C.white);
  for (const i of [0, 2, 4, 6]) px(g, x + 4 + i, top - 4, 1, 1, '#d9574f');
  px(g, x + 4, top - 1, 8, 11, '#3a1d10');
  for (let i = 0; i < 4; i++) {
    const tall = on ? 3 + Math.round(3 + 3 * Math.sin(t / 170 + i * 1.9)) : 2;
    px(g, x + 4 + i * 2, top + 10 - tall, 1, tall, C.gold);
  }
  px(g, x + 1, top + 12, 14, 2, '#c9cfc4');
}

export function drawMail(g, x, top, mail) {
  px(g, x + 1, top + 3, 2, 12, '#4f2d1f');
  px(g, x + 13, top + 3, 2, 12, '#4f2d1f');
  box(g, x, top, 16, 5, '#8d583c');
  px(g, x + 1, top + 13, 14, 1, '#6b3f2a');
  if (mail?.count) px(g, x + 2, top + 5, 12, 8, mail.failed ? '#b3301f' : '#1d3a31');
  const many = Math.min(9, mail?.count || 0), red = Math.min(many, mail?.failed || 0);
  for (let i = 0; i < many; i++) {
    const y = top - 2 - i * 2, dx = x + 2 + ((i * 7) % 3) - 1, bad = i >= many - red;
    px(g, dx, y, 12, 2, bad ? '#d9402f' : '#f3f4e8');
    px(g, dx, y + 1, 12, 1, bad ? '#93261a' : '#b3b9a4');
  }
  if (many) {
    const y = top - 1 - many * 2, dx = x + 2 + (((many - 1) * 7) % 3) - 1;
    px(g, dx + 9, y, 2, 1, red ? '#ffd2c8' : '#e2702f');
  }
  px(g, x, top - 3, 1, 4, C.line);
  px(g, x + 15, top - 3, 1, 4, C.line);
}

export function drawMeter(g, x, top, { rate = 0, turn = 0 } = {}) {
  box(g, x, top, 18, 30, '#33423a');
  px(g, x + 1, top + 1, 16, 1, '#5b7064');
  g.fillStyle = C.line;
  g.beginPath();
  g.arc(x + 9, top + 9, 7, 0, 7);
  g.fill();
  g.fillStyle = C.white;
  g.beginPath();
  g.arc(x + 9, top + 9, 6, 0, 7);
  g.fill();
  const angle = -Math.PI * 0.8 + Math.min(1, Math.sqrt(rate / 400)) * Math.PI * 1.6;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI * 0.8 + (i / 4) * Math.PI * 1.6;
    px(g, x + 9 + Math.round(5 * Math.sin(a) - 0.5), top + 9 - Math.round(5 * Math.cos(a) + 0.5), 1, 1, i > 2 ? '#d9402f' : '#4b5f54');
  }
  for (let i = 0; i < 5; i++) px(g, Math.round(x + 8.5 + i * Math.sin(angle)), Math.round(top + 8.5 - i * Math.cos(angle)), 1, 1, '#d9402f');
  px(g, x + 2, top + 17, 14, 3, '#c9cfc4');
  px(g, x + 2, top + 19, 14, 1, '#8b958c');
  px(g, x + 2 + Math.floor((turn % 1) * 12), top + 17, 2, 3, '#d9402f');
  px(g, x + 2, top + 21, 14, 7, C.white);
}

export function drawAlarm(g, x, top, t, mode) {
  px(g, x, top + 8, 10, 3, C.line);
  px(g, x + 1, top + 8, 8, 2, '#5b6a62');
  px(g, x + 1, top + 2, 8, 6, C.line);
  px(g, x + 2, top + 1, 6, 1, C.line);
  px(g, x + 2, top + 2, 6, 6, mode ? '#ff4a35' : '#6e2a22');
  if (mode) px(g, x + 2 + (mode === 'loud' ? Math.floor((Math.sin((t / 1000) * Math.PI) + 1) * 2) : 2), top + 3, 2, 4, '#ffe0d6');
  else px(g, x + 3, top + 3, 1, 2, '#9a4a40');
}

export function drawBeam(g, { x, y }, t, still) {
  const cx = x + 5, cy = y + 5;
  g.save();
  for (const [reach, strength] of [[34, 0.3], ...(still ? [] : [[120, 0.34]])]) {
    const light = g.createRadialGradient(cx, cy, 2, cx, cy, reach);
    light.addColorStop(0, `rgba(255,74,53,${strength})`);
    light.addColorStop(1, 'rgba(255,74,53,0)');
    g.fillStyle = light;
    if (reach < 100) g.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
    else for (const half of [0, Math.PI]) {
      const a = (t / 1000) * Math.PI + half;
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, reach, a - 0.3, a + 0.3);
      g.fill();
    }
  }
  g.restore();
}

export function drawCups(g, x, top, cups = [], hot = -1) {
  box(g, x, top - 10, 64, 24, '#6b3f2a');
  px(g, x + 2, top - 8, 60, 9, '#3a2118');
  px(g, x + 2, top + 3, 60, 9, '#3a2118');
  px(g, x + 1, top + 1, 62, 1, '#a2643c');
  px(g, x + 6, top + 14, 2, 2, C.line);
  px(g, x + 56, top + 14, 2, 2, C.line);
  for (let i = 0; i < CUPS; i++) {
    const s = cupSlot(i), cx = x + s.x, cy = top + s.y;
    if (!cups[i]) {
      px(g, cx + 2, cy + 8, 5, 1, '#54352a');
      continue;
    }
    const gold = i === hot ? '#fff0b8' : C.gold, dark = '#a86f14';
    px(g, cx, cy + 1, 9, 3, dark);
    px(g, cx + 1, cy + 2, 7, 1, '#3a2118');
    px(g, cx + 2, cy, 5, 4, gold);
    px(g, cx + 3, cy + 4, 3, 1, gold);
    px(g, cx + 4, cy + 5, 1, 2, dark);
    px(g, cx + 2, cy + 7, 5, 2, '#1d3a31');
    px(g, cx + 3, cy, 1, 3, '#ffe9a8');
  }
}

export function drawClutter(g, x, top, level, seed) {
  px(g, x + 5, top + 3, 7, 5, '#ffffff');
  px(g, x + 6, top + 5, 4, 1, '#8fa08d');
  if (level < 1) return;
  const mug = (mx, c) => {
    px(g, mx, top + 3, 5, 5, C.line);
    px(g, mx + 1, top + 3, 3, 4, c);
    px(g, mx + 5, top + 4, 1, 2, C.line);
  };
  mug(x + 39, ['#d9574f', '#f0b13c', '#39a08f'][seed % 3]);
  if (level < 2) return;
  px(g, x + 34, top + 10, 5, 5, '#ffd84d');
  px(g, x + 35, top + 12, 3, 1, '#a8861f');
  px(g, x + 41, top + 11, 4, 4, '#ff9d6b');
  if (level < 3) return;
  const stack = (sx, base, high) => {
    for (let i = 0; i < high; i++) {
      px(g, sx + ((i * 5 + seed) % 3) - 1, base - i * 2, 11, 2, i % 3 === 2 ? '#e8cf8a' : '#f8f8f0');
      px(g, sx + ((i * 5 + seed) % 3) - 1, base - i * 2 + 1, 11, 1, '#9aa38f');
    }
  };
  stack(x + 3, top + 6, 3);
  stack(x + 1, top + 20, 5);
  if (level < 4) return;
  stack(x + 35, top + 20, 6);
  mug(x + 33, '#8b99dd');
}

export function drawBed(g, x, top) {
  g.fillStyle = C.line;
  g.beginPath();
  g.ellipse(x + 8, top + 10, 12, 7, 0, 0, 7);
  g.fill();
  g.fillStyle = '#b0522b';
  g.beginPath();
  g.ellipse(x + 8, top + 9.5, 11, 6, 0, 0, 7);
  g.fill();
  g.fillStyle = '#efdcb4';
  g.beginPath();
  g.ellipse(x + 8, top + 9.5, 8, 4, 0, 0, 7);
  g.fill();
}

export function drawDog(g, a, t) {
  const x = Math.round(a.px), y = Math.round(a.py), coat = '#7b4b2b', dark = '#55311b', pale = '#f1e3c8';
  if (a.asleep) {
    g.fillStyle = dark;
    g.beginPath();
    g.ellipse(x + 8, y + 8, 7, 4.5, 0, 0, 7);
    g.fill();
    g.fillStyle = coat;
    g.beginPath();
    g.ellipse(x + 8, y + 7.5, 6, 3.5 + 0.4 * Math.sin(t / 900), 0, 0, 7);
    g.fill();
    px(g, x + 2, y + 6, 6, 5, coat);
    px(g, x + 1, y + 9, 4, 2, pale);
    px(g, x + 1, y + 9, 1, 1, C.line);
    px(g, x + 6, y + 6, 2, 4, dark);
    px(g, x + 3, y + 8, 2, 1, C.line);
    px(g, x + 12, y + 9, 3, 2, pale);
    return;
  }
  g.fillStyle = 'rgba(16,28,22,.28)';
  g.beginPath();
  g.ellipse(x + 8, y + 14, 7, 2.5, 0, 0, 7);
  g.fill();
  const flip = a.dir === 'left', p = (dx, dy, w, h, c) => px(g, flip ? x + 16 - dx - w : x + dx, y + dy, w, h, c);
  const pace = a.moving ? Math.floor(t / 110) % 2 : 0, wag = Math.sin(t / 110) > 0 ? 1 : 0;
  if (a.moving) {
    p(2, 5, 9, 5, coat);
    p(4, 9, 6, 1, pale);
    p(2 + pace, 10, 2, 4, dark);
    p(4 - pace, 10, 2, 4, coat);
    p(8 + pace, 10, 2, 4, dark);
    p(10 - pace, 10, 2, 4, coat);
    p(0, 3 + wag, 2, 3, coat);
  } else {
    p(3, 8, 7, 6, coat);
    p(5, 5, 5, 6, coat);
    p(8, 8, 2, 6, pale);
    p(3, 13, 4, 1, dark);
    p(1, 10 + wag, 2, 2, coat);
  }
  p(9, 5, 3, 1, '#d9402f');
  p(8, 0, 6, 5, coat);
  p(12, 2, 4, 3, pale);
  p(15, 2, 1, 1, C.line);
  p(12, 1, 1, 1, C.line);
  p(8, 0, 2, 5, dark);
}
