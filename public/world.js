import { spritesFor } from './sprites.js';
import { rackSlot, toneOf } from './disks.js';
import { clutterOf, laneOf } from './life.js';
import { COLORS, lookOf } from './notes.js';
import { C, STRIPE, T, box, px } from './paint.js';
import { CUPS, drawAlarm, drawBed, drawClutter, drawCups, drawJukebox, drawMail, drawMeter } from './props.js';

export { T };

const W = 50;
const FLOOR_X = 12, DESKS_PER_ROW = 5, RACKS_PER_ROW = 4;
export const FRAME = { x: 531, y: 9, w: 20, h: 25 };
const WINDOWS = [206, 254, 438, 486, 574, 738];
export const HEADS = [
  { id: 'frontend', sign: 'Frontend', color: '#e27bb1', left: 12, right: 18, desk: 14, prop: 'moodboard', at: 17, plant: null },
  { id: 'security', sign: 'Security', color: '#39a08f', left: 20, right: 25, desk: 21, prop: 'safe', at: 24, plant: 20 },
  { id: 'pr', sign: 'PR review', color: '#9a78dd', left: 27, right: 33, desk: 29, prop: 'branches', at: 27, plant: null },
];
export const DESK_SCREEN = { x: 4, y: -22, w: 40, h: 24 };
export const HEAD_SCREEN = { x: 31, y: -17, w: 26, h: 17 };
export const PAPER = { x: 128, y: 60, w: 32, h: 36 };
export const METER = { x: 161, y: 7, w: 18, h: 30 };
export const ALARM = { x: 179, y: 149 };
export const PADS = [{ x: 2, y: 16 }, { x: 5, y: 16 }];
export const NEWS = { x: 20, y: 5, w: 139, h: 53 };

export function groupSessions(sessions, slots) {
  const byName = new Map();
  for (const s of sessions) {
    const name = s.category || 'Other';
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(s);
  }
  const order = [...byName].sort((a, b) => (a[0] === 'Other') - (b[0] === 'Other') || b[1].length - a[1].length);
  while (order.length > slots) {
    const [, extra] = order.splice(slots - 1, 1)[0];
    if (order[slots - 1]) order[slots - 1][1].push(...extra);
    else order[slots - 2][1].push(...extra);
  }
  let capacity = 24;
  while (order.reduce((n, [, list]) => n + Math.ceil(list.length / capacity), 0) > slots) capacity++;
  return order.flatMap(([category, list]) => Array.from({ length: Math.ceil(list.length / capacity) }, (_, i) => ({ category, capacity, total: list.length, sessions: list.slice(i * capacity, (i + 1) * capacity) })));
}

export function buildMap(workerCount, sessions) {
  const rows = Math.max(4, Math.ceil((workerCount + 2) / DESKS_PER_ROW));
  const H = 12 + rows * 4;
  const solid = new Uint8Array(W * H);
  const seat = new Set();
  const block = (x, y, w = 1, h = 1) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < W && j < H) solid[j * W + i] = 1;
  };
  block(0, 0, W, 3);
  block(0, 0, 1, H);
  block(W - 1, 0, 1, H);
  block(0, H - 1, W, 1);
  const door = { x: 23, y: H - 1 };
  solid[door.y * W + door.x] = 0;

  const things = [];
  const glass = (x, y0, y1, gaps) => {
    for (let y = y0; y <= y1; y++) if (!gaps.includes(y)) {
      block(x, y);
      things.push({ y: (y + 1) * T, kind: 'glass', x: x * T, top: y * T, end: gaps.includes(y + 1) || y === y1 });
    }
  };
  glass(11, 3, H - 2, [9, 10, 17, 18]);
  const meeting = { x: 35, y: H - 7 };
  glass(34, 3, H - 2, [9, 10, H - 4, H - 3]);
  block(35, meeting.y, 14, 1);
  things.push({ y: (meeting.y + 1) * T, kind: 'partition', x: 35 * T, top: (meeting.y - 1) * T, w: 14 * T });
  block(1, 12, 10, 1);
  things.push({ y: 13 * T, kind: 'partition', x: T, top: 11 * T, w: 10 * T });

  const doors = HEADS.map((o) => o.desk + 1);
  glass(19, 3, 7, []);
  glass(26, 3, 7, []);
  for (let x = 12; x <= 33; x++) if (!doors.some((d) => x === d || x === d + 1)) {
    block(x, 8);
    things.push({ y: 9 * T, kind: 'front', x: x * T, top: 8 * T });
  }
  const heads = HEADS.map((o, i) => {
    const place = { x: o.desk + 1, y: 4 };
    block(o.desk, 5, 3, 1);
    seat.add(place.y * W + place.x);
    things.push({ y: 6 * T, kind: 'headdesk', x: o.desk * T, top: 5 * T, index: i }, { y: 4 * T + 1, kind: 'headchair', x: place.x * T, top: 4 * T, index: i });
    block(o.at, 3, 2, 1);
    things.push({ y: 4 * T, kind: o.prop, x: o.at * T, top: 3 * T });
    if (o.plant) {
      block(o.plant, 3);
      things.push({ y: 4 * T, kind: 'plant', x: o.plant * T, top: 3 * T });
    }
    return { ...o, seat: place, guest: { x: place.x, y: 6 } };
  });

  const desks = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < DESKS_PER_ROW; c++) {
    const x = FLOOR_X + 1 + c * 4, y = 11 + r * 4;
    block(x, y, 3, 1);
    const d = { x: x + 1, y: y + 1 };
    seat.add(d.y * W + d.x);
    things.push({ y: (y + 1) * T, kind: 'desk', x: x * T, top: y * T, index: desks.length });
    desks.push(d);
  }

  const rackRows = Math.floor((H - 10) / 6);
  const groups = groupSessions(sessions, rackRows * RACKS_PER_ROW);
  const racks = [];
  for (let i = 0; i < rackRows * RACKS_PER_ROW; i++) {
    const x = 36 + (i % RACKS_PER_ROW) * 3, y = 4 + Math.floor(i / RACKS_PER_ROW) * 6;
    block(x, y, 2, 4);
    const rack = { y: (y + 4) * T, kind: 'rack', x: x * T, top: y * T, category: null, sessions: [], capacity: 24, ...groups[i] };
    racks.push(rack);
    things.push(rack);
  }

  const boss = { x: 5, y: 7 };
  block(4, 8, 4, 1);
  things.push({ y: 9 * T, kind: 'bossdesk', x: 4 * T, top: 8 * T });
  const put = (kind, x, y, w = 1, h = 1) => {
    block(x, y, w, h);
    things.push({ y: (y + h) * T, kind, x: x * T, top: y * T });
  };
  block(1, 3, 9, 1);
  things.push({ y: 58, kind: 'news', x: NEWS.x, top: NEWS.y });
  put('shelf', 1, 5, 2);
  put('plant', 10, 3);
  put('tv', 2, 14, 4);
  for (const p of PADS) things.push({ y: (p.y + 1) * T - 1, kind: 'beanbag', x: p.x * T, top: p.y * T, blue: p.x === 2 });
  put('table', 2, 17, 3);
  put('sofa', 7, 17, 3);
  put('lamp', 10, 5);
  block(8, 4, 2, 2);
  things.push({ y: 6 * T, kind: 'paperstand', x: PAPER.x, top: PAPER.y });
  put('printer', 48, 6);
  put('vending', 48, 8);
  things.push({ y: 1, kind: 'clock', x: 412, top: 10 }, { y: 1, kind: 'poster', x: 300, top: 9 }, { y: 1, kind: 'month', x: FRAME.x, top: FRAME.y }, { y: 1, kind: 'extinguisher', x: 723, top: 20 });
  put('jukebox', 8, 14);
  put('mail', 10, 8);
  put('trophies', 42, H - 6, 4);
  const bed = { x: 3, y: 8 };
  things.push({ y: 7 * T, kind: 'dogbed', x: bed.x * T, top: bed.y * T }, { y: 1, kind: 'meter', x: METER.x, top: METER.y }, { y: 12 * T + 1, kind: 'alarm', x: ALARM.x, top: ALARM.y });
  put('coffee', 1, H - 5, 1, 2);
  put('plant', 10, H - 2);
  put('plant', 12, 3);
  put('plant', 33, 3);
  put('plant', 12, H - 2);
  put('plant', 33, H - 2);
  put('cooler', 48, 3);
  put('board', 36, H - 6, 4);
  put('meetingtable', 41, H - 4, 5, 2);

  const lounge = [];
  for (let y = 19; y <= H - 3; y += 2) for (const x of [3, 6, 9]) if (!solid[y * W + x]) lounge.push({ x, y });

  const use = (kind, x, y, w = 1, h = 1, up = 10) => ({ kind, x, y, w, h, up });
  const uses = [
    { ...use('computer', 7, 8, 1, 1, 15), reach: 3, shy: 0.6 }, use('paper', 8, 4, 2, 2, 4), use('news', 1, 3, 9, 1, 43), { ...use('month', 33, 2, 1, 1, 14), reach: 3, shy: 0.6 }, use('game', 2, 14, 4, 1, 17), use('music', 8, 14, 1, 1, 16), use('coffee', 1, H - 5, 1, 2, 9),
    ...heads.map((o) => ({ ...use('head', o.desk, 5, 3, 1, 8), reach: 3, lead: o.id })), use('board', 36, H - 6, 4, 1), use('sync', 41, H - 4, 5, 2, 2), use('water', 48, 3, 1, 1, 12), use('log', 48, 6, 1, 1, 5), use('snack', 48, 8, 1, 1, 16),
    use('mail', 10, 8, 1, 1, 14), { ...use('meter', 10, 2, 1, 1, 24), reach: 3, shy: 0.3 }, { ...use('alarm', 10, 11, 1, 1, 10), px: 11 * T, py: 10 * T }, use('trophies', 42, H - 6, 4, 1, 10),
    use('door', door.x, door.y, 1, 1, 0), ...racks.filter((r) => r.category).map((r) => ({ ...use('rack', r.x / T, r.top / T, 2, 4, 8), rack: r })),
  ];
  things.sort((a, b) => a.y - b.y);
  const breaks = [{ x: 2, y: H - 5, mug: true }, { x: 48, y: 4, mug: true }, { x: 8, y: 15 }, { x: 37, y: H - 5 }, { x: 47, y: 6, dir: 'right' }, { x: 47, y: 8, dir: 'right', mug: true }, ...PADS.map((p) => ({ ...p, stay: 14, game: true }))];
  const crowd = [[41, 5], [43, 5], [45, 5], [41, 2], [43, 2], [45, 2], [40, 4], [46, 4], [47, 5], [48, 3], [39, 2], [36, 5]].map(([x, up]) => ({ x, y: H - up }));
  const podium = { x: 38, y: H - 5 }, chairman = { x: 37, y: H - 3 };
  return { W, H, solid, seat, uses, bed, trophies: { x: 42 * T, y: (H - 6) * T }, heads, desks, breaks, crowd, podium, chairman, mailbox: { x: 8, y: 6 }, lounge, racks, meeting, things, boss, door, archiveDoor: { x: 35, y: 10 } };
}

export const walkable = (m, x, y) => x >= 0 && y >= 0 && x < m.W && y < m.H && !m.solid[y * m.W + x];
const STEPS = [[0, 1], [0, -1], [1, 0], [-1, 0]];

export function findPath(m, from, to) {
  const start = from.y * m.W + from.x, goal = to.y * m.W + to.x;
  if (start === goal) return [];
  const prev = new Map([[start, -1]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (at === goal) break;
    const x = at % m.W, y = (at - x) / m.W;
    for (const [dx, dy] of STEPS) {
      const n = (y + dy) * m.W + x + dx;
      if (prev.has(n) || !walkable(m, x + dx, y + dy) || (m.seat.has(n) && n !== goal)) continue;
      prev.set(n, at);
      queue.push(n);
    }
  }
  if (!prev.has(goal)) return null;
  const path = [];
  for (let at = goal; at !== start; at = prev.get(at)) path.unshift({ x: at % m.W, y: Math.floor(at / m.W) });
  return path;
}

export function spotsAround(m, center, count) {
  const start = center.y * m.W + center.x;
  const seen = new Set([start]);
  const queue = [[start, 0]];
  const spots = [];
  for (let i = 0; i < queue.length && spots.length < count + 8; i++) {
    const [at, dist] = queue[i];
    const x = at % m.W, y = (at - x) / m.W;
    if (dist && !m.seat.has(at) && Math.abs(x - center.x) % 4 === 0 && Math.abs(y - center.y) % 3 === 0) spots.push({ x, y, rank: dist - (y > center.y ? 8 : 0) });
    for (const [dx, dy] of STEPS) {
      const n = (y + dy) * m.W + x + dx;
      if (seen.has(n) || !walkable(m, x + dx, y + dy)) continue;
      seen.add(n);
      queue.push([n, dist + 1]);
    }
  }
  return spots.sort((a, b) => a.rank - b.rank).slice(0, count);
}

export function roomOf(m, p) {
  if (p.x < 11) return p.y < 12 ? 'office' : 'lounge';
  if (p.x < 35 && p.y <= 8) return `head${p.x < 19 ? 0 : p.x < 26 ? 1 : 2}`;
  if (p.x < 35) return 'floor';
  return p.y < m.meeting.y ? 'servers' : 'meeting';
}

const apart = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const within = (m, p, center, reach) => !!apart(p, center) && apart(p, center) <= reach && roomOf(m, p) === roomOf(m, center);

export function besideSpot(m, center, from, taken = () => false) {
  const room = roomOf(m, center), seen = new Set([center.y * m.W + center.x]), queue = [{ x: center.x, y: center.y, far: 0 }];
  let best = null;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (p.far && !m.seat.has(p.y * m.W + p.x) && !taken(p)) {
      const covered = m.solid[(p.y + 1) * m.W + p.x] ? 3 : 0;
      const score = Math.abs(p.far - 2) + Math.abs(p.y - center.y) / 2 + covered + apart(p, from) / 100;
      if (!best || score < best.score) best = { x: p.x, y: p.y, score };
    }
    if (p.far === 4) continue;
    for (const [dx, dy] of STEPS) {
      const n = { x: p.x + dx, y: p.y + dy, far: p.far + 1 }, at = n.y * m.W + n.x;
      if (seen.has(at) || !walkable(m, n.x, n.y) || roomOf(m, n) !== room) continue;
      seen.add(at);
      queue.push(n);
    }
  }
  return best && { x: best.x, y: best.y };
}

const AHEAD = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export function nearest(m, from, others = []) {
  const room = roomOf(m, from), [ax, ay] = AHEAD[from.dir] || [0, 0];
  const spots = [...m.uses, ...others.map((o) => ({ w: 1, h: 1, ...o }))];
  let best = null;
  for (const s of spots) {
    if (roomOf(m, s) !== room) continue;
    const dx = Math.max(s.x - from.x, 0, from.x - (s.x + s.w - 1)) * (s.x > from.x ? 1 : -1);
    const dy = Math.max(s.y - from.y, 0, from.y - (s.y + s.h - 1)) * (s.y > from.y ? 1 : -1);
    const far = Math.abs(dx) + Math.abs(dy);
    if (far > (s.reach || 2)) continue;
    const score = far - (dx * ax + dy * ay > 0 ? 0.5 : 0) + (s.shy || 0);
    if (!best || score < best.score) best = { ...s, score };
  }
  return best;
}

export const inOffice = (p) => p.x >= 1 && p.x <= 10 && p.y >= 4 && p.y <= 11;
export const officeSpots = (m) => spotsAround(m, m.boss, 30).filter(inOffice);


export function drawRain(g, t) {
  for (const x of WINDOWS) {
    px(g, x + 1, 10, 42, 25, 'rgba(38,50,88,.45)');
    for (let i = 0; i < 14; i++) px(g, x + 1 + ((i * 13 + x) % 42), 10 + Math.floor((t / 22 + i * 11) % 22), 1, 3, '#d3dfc7');
    px(g, x + 21, 9, 2, 27, C.white);
  }
}

export function drawBackground(m) {
  const c = document.createElement('canvas');
  c.width = m.W * T;
  c.height = m.H * T;
  const g = c.getContext('2d');
  px(g, 0, 0, c.width, c.height, C.trimDark);
  const tiles = (x0, y0, x1, y1, a, b, seam) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      px(g, x * T, y * T, T, T, (x + y) % 2 ? a : b);
      px(g, x * T, y * T + 15, T, 1, seam);
      px(g, x * T + 15, y * T, 1, T, seam);
    }
  };
  tiles(11, 3, 34, m.H - 2, C.carpet, C.carpetAlt, C.seam);
  tiles(35, 3, 48, m.H - 2, C.tile, C.tile, C.tileSeam);
  tiles(35, m.meeting.y + 1, 48, m.H - 2, C.meeting, C.meetingAlt, C.meetingAlt);
  tiles(1, 13, 10, m.H - 2, C.lounge, C.loungeAlt, C.loungeAlt);
  const wood = (x, w, y0, y1) => {
    for (let y = y0; y < y1; y++) for (let k = 0; k < 2; k++) {
      px(g, x * T, y * T + k * 8, w * T, 8, (y + k) % 2 ? C.wood : C.woodAlt);
      px(g, x * T, y * T + k * 8 + 7, w * T, 1, C.woodSeam);
      px(g, x * T + ((y * 53 + k * 71) % (w * T - 10)), y * T + k * 8, 1, 7, C.woodSeam);
    }
  };
  wood(1, 10, 3, 13);
  for (const o of HEADS) {
    wood(o.left, o.right - o.left + 1, 3, 9);
    px(g, o.desk * T - 6, 4 * T, 60, 54, C.trim);
    g.strokeStyle = o.color;
    g.strokeRect(o.desk * T - 3.5, 4 * T + 2.5, 55, 49);
  }
  px(g, 3 * T, 6 * T, 6 * T, 5 * T, C.trim);
  g.strokeStyle = C.gold;
  g.strokeRect(3 * T + 2.5, 6 * T + 2.5, 6 * T - 5, 5 * T - 5);
  px(g, T + 3, 8 * T + 2, 14, 3 * T - 6, '#2f7d5a');
  px(g, T + 4, 8 * T + 3, 12, 3 * T - 8, '#3f9a70');
  px(g, T + 8, 8 * T + 7, 4, 3, '#14321f');
  px(g, T + 10, 8 * T - 2, 1, 10, C.white);
  px(g, T + 11, 8 * T - 2, 5, 4, '#d9574f');
  px(g, T + 9, 10 * T + 6, 2, 2, '#ffffff');
  [...STRIPE, '#5e2a20'].forEach((c, i) => px(g, T + 8 + i * 4, 14 * T + 8 + i * 4, 5 * T - i * 8, 5 * T - i * 8, c));
  STRIPE.forEach((c, i) => {
    const y = (m.H - 3) * T + i * 4, x = m.door.x * T + 2 + (2 - i) * 4;
    px(g, 12 * T, y, x + 4 - 12 * T, 4, c);
    px(g, x, y, 4, (m.H - 1) * T - y, c);
  });

  px(g, 0, 0, c.width, 3 * T, C.white);
  px(g, 0, 0, c.width, 5, C.trimDark);
  px(g, 0, 3 * T - 5, c.width, 5, C.trim);
  STRIPE.forEach((s, i) => px(g, 0, 37 + i * 2, c.width, 2, s));
  const hour = new Date().getHours();
  const [sky, far, near, lit] = hour >= 7 && hour < 17 ? ['#9fd4f5', '#7fb0dd', '#5f8dc4', '#d8ecfb'] : hour >= 17 && hour < 19 ? ['#f3a87c', '#c06f7d', '#7d4a74', '#ffe0a0'] : ['#1b2450', '#2a3568', '#141b3d', '#f2cf73'];
  const windowAt = (x) => {
    box(g, x, 9, 44, 27, sky);
    for (let i = 0; i < 7; i++) {
      const h = 6 + ((x * 7 + i * 13) % 11);
      px(g, x + 1 + i * 6, 35 - h, 6, h, i % 2 ? far : near);
      if ((x + i) % 3) px(g, x + 3 + i * 6, 38 - h, 1, 1, lit);
    }
    px(g, x + 21, 9, 2, 27, C.white);
  };
  for (const x of WINDOWS) windowAt(x);
  if (hour < 7 || hour >= 19) for (const x of WINDOWS) for (const [a, b] of [[4, 5], [15, 9], [30, 4], [38, 8]]) px(g, x + a, 9 + b, 1, 1, '#eef2e9');

  px(g, 0, 0, 4, c.height, C.trimDark);
  px(g, 4, 5, 12, c.height - 5, C.trim);
  px(g, 15, 3 * T, 1, c.height, C.gold);
  px(g, 49 * T, 5, T, c.height, C.trim);
  px(g, 49 * T, 3 * T, 1, c.height, C.gold);
  px(g, 0, (m.H - 1) * T, c.width, T, C.trim);
  px(g, 0, (m.H - 1) * T, c.width, 1, C.gold);
  px(g, m.door.x * T - 4, (m.H - 1) * T, 24, T, '#cad8bb');
  px(g, m.door.x * T, (m.H - 1) * T + 4, 16, 9, '#3b6152');
  return c;
}

function screen(g, x, y, { w, h }, status, t, seed) {
  box(g, x, y, w, h, status ? '#14221c' : '#0f1814', C.case);
  px(g, x + 1, y + h - 1, w - 2, 1, C.caseShade);
  px(g, x + w / 2 - 3, y + h, 6, 2, C.line);
  const mx = x + Math.floor(w / 2) - 12, my = y + Math.floor((h - 15) / 2);
  if (status === 'busy') {
    const shift = Math.floor(t / 260) + seed * 5;
    for (let i = 0; i < Math.floor((h - 4) / 2); i++) {
      const n = (shift + i) * 7919;
      const indent = (n % 3) * 2;
      px(g, x + 3 + indent, y + 2 + i * 2, 4 + (n % (w - 15)), 1, n % 5 === 0 ? C.gold : C.teal);
    }
  } else if (status === 'report') {
    px(g, x + 1, y + 1, w - 2, h - 2, '#1f7f56');
    for (const [a, b] of [[8, 7], [9, 8], [10, 9], [11, 8], [12, 7], [13, 6], [14, 5]]) px(g, mx + a, my + b, 2, 2, '#ffffff');
  } else if (status === 'waiting') {
    px(g, x + 1, y + 1, w - 2, h - 2, '#b5640f');
    px(g, mx + 11, my + 3, 2, 6, '#ffffff');
    px(g, mx + 11, my + 11, 2, 2, '#ffffff');
  } else if (status === 'idle') {
    px(g, x + 4 + (Math.floor(t / 900 + seed) % (w - 12)), y + 4 + (Math.floor(t / 1300 + seed) % (h - 9)), 4, 2, '#4f7462');
  }
}

export function drawThing(g, o, t, ctx) {
  const { x, top } = o;
  switch (o.kind) {
    case 'glass':
      px(g, x + 5, top - 14, 6, 30, 'rgba(224,238,222,.55)');
      px(g, x + 4, top - 16, 1, 32, C.whiteShade);
      px(g, x + 11, top - 16, 1, 32, C.whiteShade);
      px(g, x + 4, top - 16, 8, 3, C.white);
      if (o.end) px(g, x + 4, top + 12, 8, 4, C.trim);
      break;
    case 'news':
      box(g, x, top, NEWS.w, NEWS.h, '#0a1511');
      px(g, x + 1, top + 1, NEWS.w - 2, 1, '#375f50');
      px(g, x + 1, top + 13, NEWS.w - 2, 1, C.gold);
      px(g, x + 14, top + NEWS.h, 3, 3, C.line);
      px(g, x + NEWS.w - 17, top + NEWS.h, 3, 3, C.line);
      break;
    case 'front':
      px(g, x, top - 2, 16, 14, 'rgba(224,238,222,.45)');
      px(g, x, top - 4, 16, 3, C.white);
      px(g, x, top + 11, 16, 5, C.trim);
      px(g, x, top + 11, 16, 1, C.gold);
      break;
    case 'headchair':
      box(g, x + 1, top - 9, 14, 20, '#192923');
      px(g, x + 3, top - 7, 10, 4, HEADS[o.index].color);
      break;
    case 'headdesk': {
      const { color } = HEADS[o.index], here = ctx.head(o.index);
      box(g, x - 2, top - 3, 52, 13, '#6b3f2a');
      px(g, x - 1, top - 2, 50, 2, '#8d583c');
      px(g, x - 1, top + 8, 50, 7, '#4f2d1f');
      px(g, x - 1, top + 12, 50, 2, color);
      screen(g, x + HEAD_SCREEN.x, top + HEAD_SCREEN.y, HEAD_SCREEN, here && (here.report ? (here.report.needsInput ? 'waiting' : 'report') : here.status), t, o.index);
      px(g, x + 3, top - 1, 8, 6, '#ffffff');
      px(g, x + 4, top + 1, 5, 1, color);
      box(g, x + 14, top + 5, 20, 6, C.gold);
      px(g, x + 17, top + 7, 14, 1, '#6b3f2a');
      if (here && clutterOf(here.startedAt) > 1) drawClutter(g, x, top, clutterOf(here.startedAt), o.index);
      break;
    }
    case 'moodboard':
      box(g, x + 1, top - 8, 30, 21, C.white);
      ['#e27bb1', '#e6b450', '#39a08f', '#8b99dd', '#d9574f', '#7d58c2'].forEach((c, i) => px(g, x + 4 + (i % 3) * 8, top - 5 + Math.floor(i / 3) * 8, 7, 6, c));
      px(g, x + 4, top + 13, 2, 2, C.line);
      px(g, x + 26, top + 13, 2, 2, C.line);
      break;
    case 'safe':
      box(g, x + 3, top - 8, 26, 23, '#526960');
      box(g, x + 6, top - 5, 20, 17, '#6b8e81');
      px(g, x + 13, top, 6, 6, C.line);
      px(g, x + 15, top - 2, 2, 10, C.gold);
      px(g, x + 11, top + 2, 10, 2, C.gold);
      px(g, x + 24, top - 7, 2, 2, Math.sin(t / 400) > 0 ? C.teal : '#1b6b5e');
      break;
    case 'branches':
      box(g, x + 1, top - 8, 30, 21, '#0a1511');
      px(g, x + 7, top - 5, 1, 15, '#49ae88');
      px(g, x + 8, top + 5, 9, 1, '#9a78dd');
      px(g, x + 17, top - 1, 1, 7, '#9a78dd');
      px(g, x + 8, top - 2, 9, 1, '#9a78dd');
      for (const [a, b, c] of [[6, -5, C.teal], [6, 1, C.teal], [6, 8, C.teal], [16, 2, C.gold]]) px(g, x + a, top + b, 3, 3, c);
      px(g, x + 22, top - 3, 6, 1, '#4e8b74');
      px(g, x + 22, top + 2, 6, 1, '#4e8b74');
      px(g, x + 22, top + 7, 4, 1, '#4e8b74');
      break;
    case 'partition':
      px(g, x, top, o.w, 32, 'rgba(224,238,222,.5)');
      for (let i = 0; i <= o.w; i += 32) px(g, Math.min(x + i, x + o.w - 2), top, 2, 32, C.white);
      px(g, x, top + 24, o.w, 8, C.whiteShade);
      px(g, x, top, o.w, 13, C.trim);
      px(g, x, top + 12, o.w, 1, C.gold);
      break;
    case 'desk': {
      box(g, x, top - 1, 48, 12, '#f3f6f0');
      px(g, x + 1, top + 10, 46, 5, C.whiteShade);
      px(g, x + 1, top + 14, 46, 1, C.line);
      const w = ctx.deskOwner(o.index);
      screen(g, x + DESK_SCREEN.x, top + DESK_SCREEN.y, DESK_SCREEN, w && (w.report ? (w.report.needsInput ? 'waiting' : 'report') : w.status), t, o.index);
      px(g, x + 17, top + 6, 14, 3, '#5f927f');
      if (w) {
        drawClutter(g, x, top, clutterOf(w.startedAt), o.index);
      }
      break;
    }
    case 'chair':
      px(g, x + 3, top + 2, 10, 9, C.line);
      px(g, x + 4, top + 3, 8, 7, C.seat);
      px(g, x + 4, top + 3, 8, 1, C.seatLight);
      px(g, x + 7, top + 11, 2, 3, C.line);
      px(g, x + 4, top + 14, 8, 1, C.line);
      break;
    case 'rack': {
      box(g, x, top - 8, 32, 72, '#1f3b31');
      px(g, x + 1, top - 7, 30, 3, '#3d6556');
      px(g, x + 3, top - 2, 26, 60, '#0a1511');
      const tone = toneOf(o.category);
      for (let i = 0; i < o.capacity; i++) {
        const r = rackSlot(i, o.capacity), s = o.sessions[i], dx = x + r.x, dy = top + r.y;
        if (!s) {
          px(g, dx, dy + r.h - 1, r.w, 1, '#1c2b25');
          continue;
        }
        const hot = ctx.hoverSession === s.id, here = ctx.onFloor(s.id);
        px(g, dx, dy, r.w, r.h, hot ? C.gold : tone);
        if (r.h > 3) px(g, dx + 2, dy, r.w - 4, 1, '#c9cfc4');
        px(g, dx + 1, dy + Math.ceil(r.h / 2), r.w - 2, Math.floor(r.h / 2), C.white);
        if (here) px(g, dx + r.w - 2, dy, 2, 2, Math.sin(t / 220 + i) > -0.3 ? C.teal : '#1b6b5e');
      }
      px(g, x + 1, top + 60, 30, 3, '#3d6556');
      break;
    }
    case 'bossdesk':
      box(g, x, top - 4, 64, 13, '#6b3f2a');
      px(g, x + 1, top - 3, 62, 2, '#8d583c');
      px(g, x + 1, top + 8, 62, 7, '#4f2d1f');
      px(g, x + 1, top + 14, 62, 1, C.line);
      px(g, x + 26, top + 10, 12, 2, C.gold);
      box(g, x + 44, top - 13, 14, 11, '#49ae88');
      px(g, x + 46, top - 11, 10, 7, '#f3f6f0');
      for (const [i, w] of [[0, 7], [1, 5], [2, 6]]) {
        px(g, x + 46, top - 11 + i * 2.5, 2, 2, '#c92f4b');
        px(g, x + 49, top - 11 + i * 2.5, w - (i === 2 ? 1 : 0), 1, '#4c6a5f');
      }
      px(g, x + 50, top - 3, 2, 2, C.line);
      px(g, x + 6, top - 2, 8, 6, '#ffffff');
      break;
    case 'plant':
      box(g, x + 4, top + 6, 8, 9, C.white);
      for (const [a, b, w, h] of [[2, -4, 5, 9], [9, -5, 5, 10], [5, -9, 6, 14]]) px(g, x + a, top + b, w, h, '#2f7d5a');
      for (const [a, b] of [[3, -2], [10, -3], [7, -7], [6, 0]]) px(g, x + a, top + b, 2, 4, '#58b381');
      break;
    case 'shelf':
      box(g, x + 1, top - 14, 30, 29, '#6b3f2a');
      for (let r = 0; r < 3; r++) {
        px(g, x + 3, top - 12 + r * 9, 26, 7, '#3a2118');
        for (let i = 0; i < 8; i++) px(g, x + 4 + i * 3, top - 11 + r * 9, 2, 6, ['#d9574f', '#f0b13c', '#39a08f', '#49ae88'][(i * 3 + r) % 4]);
      }
      break;
    case 'sofa':
      box(g, x, top - 5, 48, 19, '#b97a1c');
      px(g, x + 4, top + 3, 19, 8, '#dca03a');
      px(g, x + 25, top + 3, 19, 8, '#dca03a');
      break;
    case 'table':
      box(g, x + 4, top, 40, 13, '#f3f6f0');
      px(g, x + 12, top + 3, 9, 5, '#183127');
      px(g, x + 30, top + 3, 4, 4, '#d9574f');
      break;
    case 'tv': {
      px(g, x, top + 4, 64, 10, '#6b3f2a');
      px(g, x, top + 4, 64, 2, '#8d583c');
      px(g, x, top + 13, 64, 1, C.line);
      box(g, x + 6, top - 17, 42, 22, '#0a1511');
      const sx = x + 8, sy = top - 15;
      if (ctx.players) {
        px(g, sx, sy, 38, 18, '#2f7d5a');
        px(g, sx + 18, sy, 1, 18, '#7fcf9f');
        px(g, sx, sy + 6, 2, 6, C.white);
        px(g, sx + 36, sy + 6, 2, 6, C.white);
        const s = t / 1000;
        const bx = 18 + 15 * Math.sin(s * 1.9), by = 8 + 6 * Math.sin(s * 2.7);
        px(g, sx + Math.round(bx * 0.6 + 4), sy + Math.round(8 + 5 * Math.sin(s * 2.3)), 2, 3, '#4b8dff');
        px(g, sx + Math.round(bx * 0.6 + 14), sy + Math.round(8 + 5 * Math.cos(s * 2.1)), 2, 3, '#d9574f');
        px(g, sx + Math.round(bx), sy + Math.round(by), 2, 2, '#ffffff');
      } else {
        px(g, sx, sy, 38, 18, '#12306b');
        for (const [i, c] of ['#58d6a4', '#ff8a80', '#8fb4ff', '#e79ad0'].entries()) px(g, sx + 9 + i * 6, sy + 7 + Math.round(Math.sin(t / 700 + i)), 3, 3, c);
      }
      px(g, x + 52, top - 13, 3, 18, '#ffffff');
      px(g, x + 55, top - 12, 3, 17, '#0d1814');
      px(g, x + 58, top - 13, 3, 18, '#e3eadb');
      px(g, x + 55, top - 11, 1, 14, ctx.players ? '#4b8dff' : '#31508f');
      px(g, x + 20, top + 7, 8, 3, C.white);
      px(g, x + 32, top + 7, 8, 3, '#d9574f');
      break;
    }
    case 'paperstand': {
      px(g, x + 3, top + 28, 2, 8, '#4f2d1f');
      px(g, x + 27, top + 28, 2, 8, '#4f2d1f');
      const fresh = ctx.paper === 'fresh';
      if (fresh && Math.sin(t / 260) > -0.4) px(g, x - 2, top - 2, 36, 34, C.gold);
      box(g, x, top, 32, 30, '#6b3f2a');
      if (ctx.paper === 'none') break;
      const ink = ctx.paper === 'old' ? '#9a9382' : '#3a352c';
      px(g, x + 3, top + 2, 26, 26, ctx.paper === 'old' ? '#cfc8b6' : '#f3eee2');
      px(g, x + 6, top + 4, 20, 3, ink);
      px(g, x + 4, top + 8, 24, 1, ink);
      px(g, x + 5, top + 11, 12, 2, ink);
      for (const r of [15, 17, 19, 21, 23, 25]) {
        px(g, x + 5, top + r, r === 25 ? 4 : 6, 1, '#a39b8a');
        px(g, x + 13, top + r, r === 23 ? 3 : 5, 1, '#a39b8a');
      }
      px(g, x + 20, top + 11, 7, 6, ctx.paper === 'old' ? '#b98d84' : '#8f2a1f');
      for (const r of [19, 21, 23]) px(g, x + 20, top + r, 7, 1, '#a39b8a');
      break;
    }
    case 'beanbag':
      g.fillStyle = C.line;
      g.beginPath();
      g.ellipse(x + 8, top + 10, 11, 7, 0, 0, 7);
      g.fill();
      g.fillStyle = o.blue ? '#3d8f88' : '#e2702f';
      g.beginPath();
      g.ellipse(x + 8, top + 9, 10, 6, 0, 0, 7);
      g.fill();
      break;
    case 'lamp':
      px(g, x + 7, top - 14, 2, 27, C.line);
      px(g, x + 4, top + 12, 8, 2, C.line);
      box(g, x + 2, top - 21, 12, 9, '#f2cf73');
      break;
    case 'printer':
      box(g, x, top - 2, 15, 16, C.whiteShade);
      px(g, x + 2, top - 5, 11, 4, '#ffffff');
      px(g, x + 2, top + 5, 11, 2, C.line);
      px(g, x + 3, top + 6, 9, 2 + Math.floor((t / 500) % 5), '#ffffff');
      px(g, x + 11, top + 1, 2, 2, C.teal);
      break;
    case 'vending':
      box(g, x, top - 16, 15, 31, '#d9574f');
      px(g, x + 2, top - 13, 8, 20, '#0a1511');
      for (let r = 0; r < 4; r++) for (let i = 0; i < 2; i++) px(g, x + 3 + i * 4, top - 12 + r * 5, 2, 3, ['#f0b13c', '#58d6a4', '#8fb4ff'][(r + i) % 3]);
      px(g, x + 11, top - 10, 2, 4, C.teal);
      px(g, x + 3, top + 10, 8, 2, C.line);
      break;
    case 'clock': {
      const d = new Date();
      g.fillStyle = C.line;
      g.beginPath();
      g.arc(x + 10, top + 10, 10, 0, 7);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(x + 10, top + 10, 8.5, 0, 7);
      g.fill();
      for (const [turn, len, c] of [[(d.getHours() % 12) / 12 + d.getMinutes() / 720, 4.5, C.trim], [d.getMinutes() / 60, 7, '#d9574f']]) {
        g.strokeStyle = c;
        g.beginPath();
        g.moveTo(x + 10, top + 10);
        g.lineTo(x + 10 + len * Math.sin(turn * 2 * Math.PI), top + 10 - len * Math.cos(turn * 2 * Math.PI));
        g.stroke();
      }
      break;
    }
    case 'month':
      box(g, x, top, FRAME.w, FRAME.h, C.gold);
      px(g, x + 2, top + 2, FRAME.w - 4, FRAME.h - 8, '#a8bfa3');
      if (ctx.month) g.drawImage(spritesFor(ctx.month).down[0], 0, 0, 16, 15, x + 2, top + 3, 16, 15);
      px(g, x + 5, top + FRAME.h - 4, FRAME.w - 10, 2, '#6b3f2a');
      break;
    case 'poster':
      box(g, x, top, 22, 28, C.gold);
      px(g, x + 3, top + 3, 16, 18, '#8fb4ff');
      px(g, x + 3, top + 5, 16, 1, '#6b3f2a');
      px(g, x + 8, top + 6, 1, 3, '#e8975a');
      px(g, x + 13, top + 6, 1, 3, '#e8975a');
      px(g, x + 7, top + 9, 8, 6, '#e8975a');
      px(g, x + 7, top + 8, 2, 1, '#e8975a');
      px(g, x + 13, top + 8, 2, 1, '#e8975a');
      px(g, x + 9, top + 11, 1, 1, C.line);
      px(g, x + 12, top + 11, 1, 1, C.line);
      px(g, x + 9, top + 15, 4, 5, '#e8975a');
      px(g, x + 5, top + 23, 12, 1, C.trim);
      break;
    case 'extinguisher':
      px(g, x, top, 6, 14, '#d9574f');
      px(g, x + 1, top - 3, 4, 3, C.line);
      px(g, x + 1, top + 5, 4, 3, '#ffffff');
      break;
    case 'jukebox': drawJukebox(g, x, top, t, ctx.music); break;
    case 'mail': drawMail(g, x, top, ctx.mail); break;
    case 'meter': drawMeter(g, o.x, top, ctx.meter); break;
    case 'alarm': drawAlarm(g, x, top, t, ctx.alarm); break;
    case 'trophies': drawCups(g, x, top, ctx.trophies, ctx.hoverCup); break;
    case 'dogbed': drawBed(g, x, top); break;
    case 'coffee':
      box(g, x, top - 4, 15, 35, '#6b3f2a');
      box(g, x + 2, top - 9, 11, 13, '#2d4e42');
      px(g, x + 4, top - 6, 7, 2, C.teal);
      for (let i = 0; i < 3; i++) {
        const up = (t / 140 + i * 5) % 15;
        px(g, x + 6 + Math.round(1.5 * Math.sin(up / 2 + i)), Math.round(top - 11 - up), 2, 2, `rgba(238,241,251,${0.5 - up / 30})`);
      }
      px(g, x + 5, top + 8, 3, 4, '#ffffff');
      px(g, x + 9, top + 8, 3, 4, '#ffffff');
      break;
    case 'board':
      box(g, x, top - 10, 64, 24, '#8d583c');
      px(g, x + 2, top - 8, 60, 20, '#234236');
      px(g, x + 6, top + 14, 2, 2, C.line);
      px(g, x + 56, top + 14, 2, 2, C.line);
      ['todo', 'given', 'done'].forEach((lane, c) => {
        const at = x + 2 + c * 21;
        if (c) px(g, at - 1, top - 8, 1, 20, '#4a6b5c');
        ctx.tasks.filter((k) => laneOf(k) === lane).slice(0, 6).forEach((k, i) => px(g, at + 2 + (i % 2) * 9, top - 7 + Math.floor(i / 2) * 6 + (i % 2), 6, 5, k.failed ? '#d9574f' : COLORS[lookOf(k).color]));
      });
      break;
    case 'meetingtable':
      for (const i of [2, 34, 66]) {
        box(g, x + i, top - 9, 11, 10, C.seat);
        box(g, x + i, top + 26, 11, 6, C.seat);
      }
      box(g, x, top - 2, 80, 28, '#8d583c');
      px(g, x + 1, top + 22, 78, 3, '#6b3f2a');
      px(g, x + 12, top + 6, 9, 6, '#ffffff');
      px(g, x + 52, top + 8, 12, 7, C.trim);
      break;
    case 'cooler':
      box(g, x + 1, top - 12, 14, 27, C.white);
      px(g, x + 3, top - 9, 10, 8, '#49ae88');
      px(g, x + 3, top + 2, 10, 1, C.whiteShade);
      px(g, x + 3, top + 5, 10, 1, C.whiteShade);
      px(g, x + 3, top + 8, 10, 1, C.whiteShade);
  }
}

function carton(g, x, y) {
  box(g, x, y, 12, 9, '#c08a5b');
  px(g, x + 5, y + 1, 2, 7, '#e9cf9f');
  px(g, x + 2, y - 4, 2, 5, '#58b381');
  px(g, x + 4, y - 3, 2, 4, '#2f7d5a');
  px(g, x + 8, y - 3, 3, 4, C.white);
}

export function drawCleaner(g, a, t) {
  const x = Math.round(a.px), y = Math.round(a.py);
  g.fillStyle = C.line;
  g.beginPath();
  g.ellipse(x + 8, y + 12, 8, 4.5, 0, 0, 7);
  g.fill();
  g.fillStyle = '#e3eadb';
  g.beginPath();
  g.ellipse(x + 8, y + 10, 7.5, 4, 0, 0, 7);
  g.fill();
  px(g, x + 12, y + 10, 2, 1, Math.sin(t / 300) > 0 ? C.teal : '#1b6b5e');
  const flip = a.dir === 'left', at = (dx, w) => (flip ? x + 16 - dx - w : x + dx);
  const cat = '#e8975a';
  px(g, at(4, 7), y + 3, 7, 6, cat);
  px(g, at(8, 6), y - 1, 6, 5, cat);
  px(g, at(8, 1), y - 3, 1, 2, cat);
  px(g, at(12, 2), y - 3, 2, 2, cat);
  px(g, at(12, 1), y + 1, 1, 1, C.line);
  px(g, at(5, 1), y + 4, 1, 3, '#c9743c');
  px(g, at(2 + (Math.sin(t / 260) > 0 ? 0 : 1), 2), y + (Math.sin(t / 260) > 0 ? 1 : 2), 2, 6, cat);
}

export function drawFocus(g, s, t) {
  const o = 2 + Math.round((Math.sin(t / 250) + 1) / 2), x = Math.round(s.px ?? s.x * T) - o, y = Math.round(s.py ?? s.y * T) - s.up - o;
  const w = s.w * T + o * 2, h = s.h * T + s.up + o * 2;
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    px(g, sx > 0 ? cx : cx - 5, sy > 0 ? cy : cy - 2, 5, 2, C.gold);
    px(g, sx > 0 ? cx : cx - 2, sy > 0 ? cy : cy - 5, 2, 5, C.gold);
  }
}

export function drawSleep(g, a, t) {
  for (let i = 0; i < 2; i++) {
    const p = (t / 2400 + i / 2) % 1;
    const n = 3 + i, x = Math.round(a.px + 13 + p * 5), y = Math.round(a.py - 6 - p * 11);
    g.globalAlpha = 1 - p * 0.8;
    px(g, x, y, n, 1, C.white);
    for (let k = 1; k < n - 1; k++) px(g, x + n - 1 - k, y + k, 1, 1, C.white);
    px(g, x, y + n - 1, n, 1, C.white);
    g.globalAlpha = 1;
  }
}

export function drawPaper(g, a, kind, done) {
  const x = Math.round(a.px) - 1, y = Math.round(a.py) - 32;
  box(g, x, y, 18, 23, '#ffffff');
  px(g, x + 3, y + 3, 12, 2, kind === 'pip' ? C.gold : '#d9574f');
  for (const i of [7, 9, 11]) px(g, x + 3, y + i, i === 11 ? 8 : 12, 1, C.whiteShade);
  px(g, x + 3, y + 19, 12, 1, '#49ae88');
  const ink = [2, 1, 0, 1, 2, 3, 2, 0, 1, 2, 1, 1];
  for (let i = 0; i < Math.min(ink.length, Math.floor(done * ink.length * 1.4)); i++) px(g, x + 3 + i, y + 15 + ink[i], 1, 2, C.trim);
  if (done > 0.78) box(g, x + 10, y + 13, 7, 7, kind === 'pip' ? C.gold : '#d9574f', '#ffffff');
}

export function drawActor(g, a, t) {
  const sp = spritesFor(a.id);
  const dir = a.dir === 'left' || a.dir === 'right' ? 'side' : a.dir;
  const frame = a.moving ? [1, 0, 2, 0][Math.floor(t / 110) % 4] : 0;
  const img = sp[dir][frame];
  const typing = a.seated && a.busy ? Math.floor(t / 160) % 2 : 0;
  const x = Math.round(a.px), y = Math.round(a.py) - 5 + (a.seated ? -3 : 0) + typing;
  if (a.id === 'boss') {
    g.fillStyle = C.gold;
    g.beginPath();
    g.ellipse(x + 8, y + 18, 9, 4, 0, 0, 7);
    g.fill();
  } else if (!a.seated) {
    g.fillStyle = 'rgba(16,28,22,.28)';
    g.beginPath();
    g.ellipse(x + 8, y + 18, 6, 2.5, 0, 0, 7);
    g.fill();
  }
  if (a.paper) {
    box(g, x + (a.dir === 'left' ? -2 : 9), y + 9, 9, 7, '#f3eee2');
    px(g, x + (a.dir === 'left' ? 0 : 11), y + 11, 5, 1, '#3a352c');
    px(g, x + (a.dir === 'left' ? 0 : 11), y + 13, 4, 1, '#a39b8a');
  }
  if (a.box && a.dir === 'up') carton(g, x + 2, y + 6);
  if (a.dir === 'left') {
    g.save();
    g.translate(x + 16, y);
    g.scale(-1, 1);
    g.drawImage(img, 0, 0);
    g.restore();
  } else g.drawImage(img, x, y);
  if (a.mug && !a.seated && a.dir !== 'up') {
    const mx = x + { left: 0, right: 12, down: 11 }[a.dir];
    box(g, mx, y + 11, 5, 5, C.white);
  }
  if (a.box && a.dir !== 'up') carton(g, x + { left: -4, right: 8, down: 2 }[a.dir], y + 10);
}
