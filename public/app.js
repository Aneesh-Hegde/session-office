import { ALARM, DESK_SCREEN, FRAME, HEADS, HEAD_SCREEN, METER, NEWS, PAPER, T, besideSpot, buildMap, drawActor, drawBackground, drawCleaner, drawFocus, drawPaper, drawRain, drawSleep, drawThing, findPath, nearest, officeSpots, spotsAround, walkable, within } from './world.js';
import { rackSlot, sizeOf } from './disks.js';
import { createScreens } from './screens.js';
import { createPanels } from './panels.js';
import { createKeys } from './keys.js';
import { createRadio, STATIONS } from './radio.js';
import { createTips } from './tips.js';
import { hasDrafts } from './chat.js';
import { createNotifier } from './notify.js';
import { createBrief } from './brief.js';
import { createFeed } from './feed.js';
import { createTablet, monthName } from './tablet.js';
import { createStage } from './stage.js';
import { clutterOf, changes, compact, fromLog, syncList } from './life.js';
import { createDog } from './dog.js';
import { createMeter } from './meter.js';
import { cupSlot, drawBeam, drawDog } from './props.js';
import { h, api, ago } from './ui.js';
import { portrait } from './sprites.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#office'), screen = canvas.getContext('2d');
const buffer = document.createElement('canvas'), g = buffer.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const state = { workers: [], sessions: [], byId: new Map(), online: true, alerts: {}, clashes: [], reminders: [], chains: [], schedules: [], leads: [], reviews: [], reviewed: [], mail: null, trophies: [], replies: [], memory: { rules: [], repos: [] }, month: null };
const actors = new Map();
const deskOf = new Map();
const boss = { id: 'boss', x: 5, y: 7, px: 5 * T, py: 7 * T, dir: 'down', path: [] };
let map = buildMap(20, []), background = drawBackground(map);
let called = null, hover = null, firstState = true, newcomers = new Map();
const cam = { x: 0, y: 0, zoom: 2, touched: false };
const keys = new Set();
const REST_AFTER = 2 * 86400000;
const numbers = new Map();
const loungeOf = new Map();
const headOf = new Map();

const papers = new Map();
const leavers = new Map();
const onPip = new Set();
const SIGNING = 2.6;
const COMPANY = 'Pretend To Work Inc.';
const TONES = { good: '#58d6a4', bad: '#ff8a80', ask: '#f0b13c', busy: '#6fe3a8', plain: '#cfcab4' };
const cleaner = { x: 23, y: 9, px: 23 * T, py: 9 * T, dir: 'right', path: [], rest: 2 };
const news = [];
const cheers = new Set();
let storm = false, mergedLast = null, paintedAt = new Date().getHours();
let bits = [], sync = null, newsClock = 0, nextBreak = 5;

const reviewBy = (id) => state.reviews.find((j) => j.reviewer === id && j.state === 'reviewing');
const isVisiting = (w) => papers.get(w.id)?.kind === 'pip' || w.report || w.waitingFor || (called === w.id && w.status !== 'busy');
const officeOf = (id) => map.heads[headOf.get(id)];
const seatOf = (id) => officeOf(id)?.seat || map.lounge[loungeOf.get(id)] || map.desks[deskOf.get(id)];

function moveHeads() {
  headOf.clear();
  HEADS.forEach(({ id }, i) => {
    const who = [state.leads.find((l) => l.id === id)?.sessionId, state.reviews.find((j) => j.lead === id && j.state === 'reviewing')?.reviewer].find((x) => state.byId.has(x) && !headOf.has(x));
    if (who) headOf.set(who, i);
  });
}

function guestSpot(id) {
  const job = state.reviews.find((j) => j.author === id && j.state === 'reviewing');
  return job && officeOf(job.reviewer)?.guest;
}

function settle() {
  moveHeads();
  const lastUsed = new Map(state.sessions.map((s) => [s.id, s.updatedAt]));
  for (const w of state.workers) w.resting = !headOf.has(w.id) && w.status === 'idle' && !w.report && Date.now() - Math.max(lastUsed.get(w.id) ?? Date.now(), w.startedAt || 0) > REST_AFTER;
  for (const id of loungeOf.keys()) if (!state.byId.get(id)?.resting) loungeOf.delete(id);
  const used = new Set(loungeOf.values());
  for (const w of state.workers) {
    if (!w.resting || loungeOf.has(w.id)) continue;
    const free = map.lounge.findIndex((_, i) => !used.has(i));
    if (free < 0) break;
    used.add(free);
    loungeOf.set(w.id, free);
  }
  assignDesks();
  const category = new Map(state.sessions.map((s) => [s.id, s.category]));
  for (const w of state.workers) Object.assign(w, { lastUsed: lastUsed.get(w.id), category: category.get(w.id) || 'Other' });
}

function number() {
  const needs = state.workers.filter((w) => w.report || w.waitingFor).sort((a, b) => (a.report?.at || 0) - (b.report?.at || 0));
  for (const id of numbers.keys()) if (!needs.some((w) => w.id === id)) numbers.delete(id);
  for (const w of needs) {
    if (numbers.has(w.id)) continue;
    const taken = new Set(numbers.values());
    let n = 1;
    while (taken.has(n)) n++;
    numbers.set(w.id, n);
  }
  for (const w of state.workers) w.number = numbers.get(w.id) || null;
}

function rebuild() {
  const fresh = buildMap(state.workers.length - headOf.size, state.sessions);
  if (fresh.H !== map.H) {
    for (const a of actors.values()) a.errand = null;
    Object.assign(cleaner, { x: 23, y: 9, px: 23 * T, py: 9 * T, path: [] });
  }
  const grew = fresh.H !== map.H;
  map = fresh;
  if (grew) dog.reset();
  background = drawBackground(map);
  if (!cam.touched) fit();
}

function assignDesks() {
  const ids = new Set(state.workers.filter((w) => !loungeOf.has(w.id) && !headOf.has(w.id)).map((w) => w.id));
  for (const id of deskOf.keys()) if (!ids.has(id)) deskOf.delete(id);
  const used = new Set(deskOf.values());
  let n = 0;
  for (const w of state.workers) {
    if (deskOf.has(w.id) || loungeOf.has(w.id) || headOf.has(w.id)) continue;
    while (used.has(n)) n++;
    used.add(n);
    deskOf.set(w.id, n);
  }
  if (Math.max(-1, ...used) >= map.desks.length || state.workers.length - headOf.size + 2 > map.desks.length) rebuild();
}

function sendTo(a, goal) {
  if (a.goal && a.goal.x === goal.x && a.goal.y === goal.y) return;
  const path = findPath(map, { x: a.x, y: a.y }, goal);
  if (!path) return;
  a.goal = goal;
  a.path = path;
}

function goHome() {
  boss.path = findPath(map, boss, map.boss) || [];
}

function besideAuthor(id) {
  const job = reviewBy(id), desk = job && state.byId.has(job.author) && seatOf(job.author);
  return desk && [[1, 0], [-1, 0], [1, 1], [-1, 1], [0, 1]].map(([x, y]) => ({ x: desk.x + x, y: desk.y + y })).find((s) => walkable(map, s.x, s.y) && !map.seat.has(s.y * map.W + s.x));
}

function standStill(a) {
  a.path = a.path.slice(0, 1);
  a.goal = a.path[0] || { x: a.x, y: a.y };
}

function direct() {
  const atSync = new Map(sync?.list.map((s, i) => [s.id, i === sync.at ? map.podium : map.crowd[i]]));
  const signing = (w) => papers.get(w.id)?.kind === 'pip';
  const visitors = state.workers.filter((w) => isVisiting(w) && !atSync.has(w.id)).sort((a, b) => signing(b) - signing(a) || (a.report?.at || Infinity) - (b.report?.at || Infinity));
  if (called) visitors.sort((a, b) => signing(b) - signing(a) || (b.id === called) - (a.id === called));
  const spots = spotsAround(map, papers.size || leavers.size ? map.boss : boss.path.at(-1) || boss, visitors.length + 6);
  const here = boss.path.at(-1) || boss, at = (p) => p.y * map.W + p.x;
  const taken = new Set([...leavers.values()].filter((l) => l.stage !== 'go' && l.a.goal).map((l) => at(l.a.goal)));
  const settled = new Set();
  const place = (w, spot) => {
    settled.add(w.id);
    taken.add(at(spot));
    sendTo(actors.get(w.id), spot);
  };
  for (const w of visitors) {
    const a = actors.get(w.id);
    if (signing(w)) {
      const free = spots.filter((s) => !taken.has(at(s)));
      const spot = free.find((s) => a.goal && at(s) === at(a.goal)) || free[0];
      if (spot) place(w, spot);
    } else if (w.id === called) {
      if (within(map, a.path[0] || a, here, 4)) {
        standStill(a);
        place(w, a.goal);
        continue;
      }
      const spot = besideSpot(map, here, a, (p) => taken.has(at(p)));
      if (spot) place(w, spot);
    } else if (a.goal && !map.seat.has(at(a.goal)) && !taken.has(at(a.goal)) && within(map, a.goal, here, 6)) place(w, a.goal);
  }
  for (const w of visitors) {
    if (settled.has(w.id)) continue;
    const spot = spots.find((s) => !taken.has(at(s)));
    if (spot) place(w, spot);
  }
  for (const w of state.workers) {
    const a = actors.get(w.id);
    if (atSync.has(w.id) || isVisiting(w) || w.status !== 'idle' || guestSpot(w.id)) a.errand = null;
    if (atSync.has(w.id)) sendTo(a, atSync.get(w.id));
    else if (!isVisiting(w)) sendTo(a, a.errand?.spot || (!headOf.has(w.id) && besideAuthor(w.id)) || (w.status === 'idle' && guestSpot(w.id)) || seatOf(w.id));
  }
}

function ceremony(id, kind) {
  papers.set(id, { kind, t: 0 });
  if (kind === 'pip') onPip.add(id);
  goHome();
  direct();
  return () => {
    papers.delete(id);
    onPip.delete(id);
    direct();
  };
}

function sendOff(id, a, w) {
  papers.delete(id);
  onPip.delete(id);
  const bye = `${w.name} signed and left. The conversation is in the server room.`;
  if (calm.matches) return notice(bye);
  const l = { a, name: w.name, bye, stage: 'come', t: 0 };
  a.busy = a.seated = false;
  leavers.set(id, l);
  const spots = officeSpots(map), same = (s, p) => p?.x === s.x && p.y === s.y;
  const others = [...actors.values(), ...[...leavers.values()].filter((x) => x.stage !== 'go').map((x) => x.a)].filter((x) => x !== a);
  sendTo(a, spots.find((s) => same(s, a.goal)) || spots.find((s) => !others.some((x) => same(s, x.goal))) || spots[0]);
}

function moveLeavers(dt) {
  for (const [id, l] of leavers) {
    step(l.a, dt, l.stage === 'go' ? 105 : 95);
    if (l.a.path.length) continue;
    if (l.stage === 'come') {
      l.wait = (l.wait || 0) + dt;
      if (boss.path.length && l.wait < 10) continue;
      l.stage = 'sign';
      face(l.a, { px: map.boss.x * T, py: map.boss.y * T });
    } else if (l.stage === 'sign') {
      l.t += dt;
      if (l.t < SIGNING) continue;
      l.stage = 'go';
      l.a.box = true;
      const rack = map.racks.find((r) => r.sessions.some((s) => s.id === id));
      sendTo(l.a, rack ? { x: rack.x / T, y: rack.y / T } : map.archiveDoor);
    } else {
      leavers.delete(id);
      notice(l.bye);
    }
  }
}

function tell(items) {
  if (!items.length) return;
  news.unshift(...items.map((n) => ({ at: Date.now(), ...n })));
  news.length = Math.min(news.length, 14);
  newsClock = 0;
}

async function startSync() {
  if (sync) return endSync();
  let log;
  try {
    log = await api('log');
  } catch (e) {
    return notice(e.message);
  }
  const { list, more } = syncList(state.workers, log, state.alerts, Date.now(), map.crowd.length);
  if (!list.length) return notice('Nobody has anything to report yet.');
  panels.close();
  sync = { list, more, at: -1, t: 0, paused: false, cam: { ...cam } };
  $('#tip').hidden = true;
  document.body.classList.add('syncing');
  stage.open(list);
  $('#live').textContent = `Sync up in the meeting room. ${list.length} to hear.`;
  boss.path = findPath(map, boss, map.chairman) || [];
  direct();
}

function endSync(done) {
  if (!sync) return;
  const { list, more, cam: old } = sync;
  sync = null;
  document.body.classList.remove('syncing');
  stage.close();
  Object.assign(cam, old);
  if (!cam.touched) fit();
  goHome();
  direct();
  canvas.focus();
  if (!done) return;
  const asking = list.filter((s) => s.tone === 'ask').length;
  const text = `Sync up done. ${asking ? `${asking} need${asking === 1 ? 's' : ''} your answer.` : 'Nobody is waiting for an answer.'}${more ? ` ${more} more did not fit in the room.` : ''}`;
  $('#live').textContent = text;
  notice(text);
}

function speak(at) {
  if (!sync) return;
  if (at >= sync.list.length) return endSync(true);
  sync.at = Math.max(0, at);
  sync.t = 0;
  const s = sync.list[sync.at];
  stage.show(sync.at);
  $('#live').textContent = `${s.name}: ${s.says}`;
  direct();
}

function pauseSync(on = !sync.paused) {
  sync.paused = on;
  stage.pause(on);
}

function moveSync(dt) {
  if (!sync) return;
  const area = stage.bottom(), room = innerHeight - area;
  const zoom = snapZoom(Math.min(innerWidth / (14.5 * T), room / (7.2 * T)));
  const goal = { zoom, x: 42 * T - innerWidth / 2 / zoom, y: (map.meeting.y - 1.1) * T - (area + Math.max(0, room - 7.2 * T * zoom) / 2) / zoom };
  const k = calm.matches || Math.abs(goal.zoom - cam.zoom) + Math.abs(goal.x - cam.x) / 40 + Math.abs(goal.y - cam.y) / 40 < 0.02 ? 1 : 1 - Math.exp(-dt * 6);
  for (const p of ['zoom', 'x', 'y']) cam[p] += (goal[p] - cam[p]) * k;
  if (sync.paused) return;
  sync.t += dt;
  if (sync.at < 0) {
    const here = sync.list.every((s) => !actors.get(s.id)?.path.length) && !boss.path.length;
    if (here || sync.t > 14) speak(0);
    return;
  }
  const s = sync.list[sync.at], lasts = Math.min(16, 6 + (s.says.length + Math.min(s.answer.length, 300)) * 0.03);
  stage.progress(sync.t / lasts);
  if (sync.t >= lasts || !state.byId.has(s.id)) speak(sync.at + 1);
}

function play() {
  const pads = map.breaks.filter((s) => s.game && ![...actors.values()].some((a) => a.errand?.spot === s));
  const free = state.workers.filter((w) => w.status === 'idle' && !isVisiting(w) && !actors.get(w.id).errand);
  if (!pads.length) return notice('Both controllers are taken.');
  if (!free.length) return notice('Nobody is free to play.');
  const names = pads.slice(0, free.length).map((spot) => {
    const [w] = free.splice(Math.floor(Math.random() * free.length), 1);
    actors.get(w.id).errand = { spot, t: 0 };
    return w.name;
  });
  direct();
  notice(`${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} off to play.`);
}

const DO = {
  worker: (w) => (w.report ? `Read what ${w.name} did` : w.waitingFor ? `Answer ${w.name}` : `Talk to ${w.name}`),
  rack: (s) => `Open ${s.rack.category}`,
  head: (s) => `Visit the ${state.leads.find((l) => l.id === s.lead)?.name || 'empty office'}`,
  paper: 'Read the bug bounty', computer: 'Check the error feed', news: 'Open Today', month: "See the month's biggest task", game: 'Send two people to play', music: 'Open music', coffee: 'Get a coffee', board: 'Open the backlog',
  sync: 'Start a sync up', water: 'Get some water', log: 'Read the work log', snack: 'Get a snack', mail: 'Open your pull requests', meter: 'See who used the most tokens', alarm: 'Read what set off the alarm', trophies: 'Look at the cups', dog: 'Pet the dog', door: 'Start someone new', cat: 'Pet the cat',
};
let near = null, mugTimer;
const screens = createScreens({ busy: () => state.workers.filter((w) => w.status === 'busy').map((w) => w.id), still: () => calm.matches, peek: $('#peek') });
const live = (w) => w?.status === 'busy' && !w.report && screens.has(w.id);

function screenOf(id) {
  const o = officeOf(id), desk = map.desks[deskOf.get(id)], s = o ? HEAD_SCREEN : DESK_SCREEN;
  if (!o && !desk) return null;
  return { x: (o ? o.desk : desk.x - 1) * T + s.x, y: (o ? 5 : desk.y - 1) * T + s.y, w: s.w, h: s.h };
}

function peekAt() {
  if (sync || dragging || panels.current() || tablet.isOpen() || document.querySelector('dialog[open]')) return null;
  const id = hover?.kind === 'worker' ? hover.id : near?.kind === 'worker' ? near.id : near?.kind === 'head' ? [...headOf].find(([, i]) => HEADS[i].id === near.lead)?.[0] : null;
  const w = state.byId.get(id);
  return live(w) && screenOf(id) ? w : null;
}

function look() {
  near = null;
  if (sync || panels.current() || tablet.isOpen()) return;
  const people = [...actors.values()].filter((a) => state.byId.has(a.id)).map((a) => ({ kind: 'worker', id: a.id, x: a.x, y: a.y, px: a.px, py: a.py, up: 6, reach: 3 }));
  const spots = storm ? map : { ...map, uses: map.uses.filter((u) => u.kind !== 'alarm') };
  near = nearest(spots, boss, [...people, { kind: 'dog', x: dog.x, y: dog.y, px: dog.px, py: dog.py, up: 3, shy: 0.6 }, { kind: 'cat', x: cleaner.x, y: cleaner.y, px: cleaner.px, py: cleaner.py, up: 2, shy: 0.6 }]);
  if (near) near.says = near.kind === 'worker' ? DO.worker(state.byId.get(near.id)) : near.kind === 'rack' ? DO.rack(near) : near.kind === 'head' ? DO.head(near) : DO[near.kind];
}

function drink(text) {
  boss.mug = true;
  clearTimeout(mugTimer);
  mugTimer = setTimeout(() => (boss.mug = false), 60000);
  notice(text);
}

function interact(target) {
  const act = {
    worker: () => talkTo(target.id), head: () => panels.open('head', target.lead), rack: () => (target.session ? panels.open('chat', target.id) : panels.open('archive', target.rack.category)), paper: () => brief.open(), computer: () => feed.open(), news: () => panels.open('today'), month: () => tablet.open('month'), game: play,
    music: () => panels.open('music'), meeting: () => panels.open('board'), board: () => panels.open('board'), sync: startSync, log: () => panels.open('log'), door: () => panels.open('hire'),
    coffee: () => drink('Fresh coffee for the boss.'), water: () => drink('You got some water.'), snack: () => notice('You got a snack. It fell on the second try.'),
    mail: () => panels.open('prs'), meter: () => tablet.open('leaders'), alarm: () => brief.open(), trophies: () => tablet.open('month'),
    dog: () => {
      if (!calm.matches) for (let i = 0; i < 9; i++) bits.push({ x: dog.px + 9, y: dog.py - 2, vx: (Math.random() - 0.5) * 50, vy: -35 - Math.random() * 30, c: '#ff8fa8', t: 0 });
      notice(dog.who ? `Good dog. ${dog.who.name} has waited for you the longest.` : 'Good dog. Nobody is waiting for you.');
    },
    cat: () => {
      if (!calm.matches) for (let i = 0; i < 9; i++) bits.push({ x: cleaner.px + 9, y: cleaner.py - 4, vx: (Math.random() - 0.5) * 50, vy: -35 - Math.random() * 30, c: '#ff8fa8', t: 0 });
      notice('The cat purrs.');
    },
  }[target.kind];
  act?.();
  return !!act;
}

const dog = createDog({ step, map: () => map, people: () => state.workers, actor: (id) => actors.get(id), still: () => calm.matches });
const meter = createMeter();
const alarm = () => (storm ? (brief.state() === 'fresh' ? 'loud' : 'quiet') : null);

function moveCleaner(dt) {
  if (calm.matches) return;
  step(cleaner, dt, 26);
  if (cleaner.path.length || (cleaner.rest -= dt) > 0) return;
  cleaner.rest = 2 + Math.random() * 4;
  const to = { x: 1 + Math.floor(Math.random() * (map.W - 2)), y: 4 + Math.floor(Math.random() * (map.H - 6)) };
  if (walkable(map, to.x, to.y) && !map.seat.has(to.y * map.W + to.x)) cleaner.path = findPath(map, cleaner, to) || [];
}

function takeBreaks(dt) {
  for (const a of actors.values()) {
    if (!a.errand || a.path.length) continue;
    a.dir = a.errand.spot.dir || 'up';
    a.errand.t += dt;
    if (a.errand.t < (a.errand.spot.stay || 3)) continue;
    a.mug = !!a.errand.spot.mug;
    a.errand = null;
    direct();
  }
  if (calm.matches || sync || (nextBreak -= dt) > 0) return;
  nextBreak = 6 + Math.random() * 7;
  const out = [...actors.values()].filter((a) => a.errand);
  const free = state.workers.filter((w) => w.status === 'idle' && !isVisiting(w) && !headOf.has(w.id) && actors.get(w.id).seated);
  const spots = map.breaks.filter((s) => !out.some((a) => a.errand.spot === s));
  if (out.length > 2 || !free.length) return;
  const a = actors.get(free[Math.floor(Math.random() * free.length)].id);
  a.errand = { spot: spots[Math.floor(Math.random() * spots.length)], t: 0 };
  direct();
}

function moveBits(dt) {
  for (const id of cheers) {
    const a = actors.get(id);
    if (!state.byId.get(id)?.report) cheers.delete(id);
    else if (!a.path.length && !a.seated) {
      cheers.delete(id);
      const colors = Object.values(TONES);
      if (!calm.matches) for (let i = 0; i < 26; i++) bits.push({ x: a.px + 8, y: a.py - 20, vx: (Math.random() - 0.5) * 130, vy: -40 - Math.random() * 60, c: colors[i % colors.length], t: 0 });
    }
  }
  for (const b of bits) {
    b.t += dt;
    b.vy += 130 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  bits = bits.filter((b) => b.t < 1.3);
}

function partied(url) {
  try {
    if (localStorage.partied === url) return true;
    localStorage.partied = url;
  } catch {}
  return false;
}

function celebrate(p) {
  notice(`Merged: ${p.repo} #${p.number}, ${p.title}`);
  tell([{ id: 'merged', name: `${p.repo} #${p.number}`, text: 'was merged', tone: 'good' }]);
  if (calm.matches) return;
  const colors = Object.values(TONES);
  for (const a of [boss, ...actors.values()]) for (let i = 0; i < 14; i++) bits.push({ x: a.px + 8, y: a.py - 16, vx: (Math.random() - 0.5) * 120, vy: -50 - Math.random() * 70, c: colors[i % colors.length], t: -Math.random() * 0.5 });
}

function receive(snapshot) {
  const before = state.byId, oldAlerts = state.alerts;
  state.workers = snapshot.workers;
  state.tasks = snapshot.tasks || [];
  const oldPast = new Set(state.reviewed.map((p) => p.id)), oldReviews = new Map(state.reviews.map((j) => [j.id, j.state]));
  for (const k of ['clashes', 'reminders', 'chains', 'schedules', 'leads', 'reviews', 'reviewed']) state[k] = snapshot[k] || [];
  state.alerts = snapshot.alerts || {};
  state.replies = snapshot.replies || [];
  state.memory = snapshot.memory || { rules: [], repos: [] };
  state.month = snapshot.month || null;
  state.mail = snapshot.mail || null;
  state.trophies = snapshot.trophies || [];
  storm = !!(snapshot.brief?.isToday && snapshot.brief.storm);
  if (snapshot.merged && snapshot.merged.url !== mergedLast) {
    if (Date.now() - snapshot.merged.at < 900000 && !partied(snapshot.merged.url)) celebrate(snapshot.merged);
    mergedLast = snapshot.merged.url;
  }
  brief.update(snapshot.brief);
  feed.update(snapshot.feed);
  state.byId = new Map(state.workers.map((w) => [w.id, w]));
  if (!firstState) {
    const fresh = changes(before, state.workers, oldAlerts, state.alerts).map((n) => (papers.get(n.id)?.kind === 'layoff' && !state.byId.has(n.id) ? { ...n, text: 'was let go' } : n));
    tell(fresh);
    for (const n of fresh) if (n.tone === 'good') cheers.add(n.id);
  }
  for (const s of sync?.list || []) {
    const w = state.byId.get(s.id);
    if (s.tone === 'busy' && w?.status === 'busy' && w.activity) s.says = `Working: ${w.activity}`;
  }
  if (sync) stage.says();
  settle();
  number();
  notify(state.workers, state.alerts, state.clashes);
  for (const [id, a] of actors) {
    if (state.byId.has(id)) continue;
    if (papers.get(id)?.kind === 'layoff') sendOff(id, a, before.get(id));
    actors.delete(id);
  }
  for (const [id, l] of leavers) {
    if (!state.byId.has(id)) continue;
    newcomers.set(id, { x: l.a.x, y: l.a.y });
    leavers.delete(id);
  }
  for (const id of onPip) if (state.byId.get(id)?.status !== 'busy' && !papers.has(id)) onPip.delete(id);
  dog.note(state.workers);
  for (const w of state.workers) {
    let a = actors.get(w.id);
    if (!a) {
      const at = firstState ? seatOf(w.id) : newcomers.get(w.id) || map.door;
      a = { id: w.id, x: at.x, y: at.y, px: at.x * T, py: at.y * T, dir: 'up', path: [] };
      actors.set(w.id, a);
      newcomers.delete(w.id);
    }
    a.busy = w.status === 'busy';
  }
  if (called && !state.byId.has(called)) called = null;
  if (!firstState) for (const j of state.reviews) if (j.state !== oldReviews.get(j.id) && ['offered', 'reviewing', 'fixing', 'paused'].includes(j.state)) notice(panels.actions.leads.says(j));
  if (!firstState) for (const p of state.reviewed) if (!oldPast.has(p.id)) {
    const text = panels.actions.leads.done(p);
    notice(text);
    tell([{ id: p.reviewer, name: state.leads.find((l) => l.id === p.lead)?.name || 'A lead', text: `finished ${p.name}`, tone: 'good' }]);
  }
  firstState = false;
  tablet.update();
  direct();
  renderStrip();
  panels.refresh();
  const waiting = state.workers.filter((w) => w.report || w.waitingFor).length;
  document.title = waiting ? `(${waiting}) ${COMPANY}` : COMPANY;
  const busy = state.workers.filter((w) => w.status === 'busy').length;
  $('#me span').textContent = state.online ? `${busy} working, ${waiting} waiting for you` : 'Office server is offline';
  if (snapshot.error) notice(snapshot.error);
  $('#stale').hidden = snapshot.stale === false;
  loadedPage ??= snapshot.page;
  if (snapshot.page && snapshot.page !== loadedPage && !snapshot.stale) {
    if (!panels.current() && !document.querySelector('dialog[open]') && !radio.playing() && !hasDrafts()) location.reload();
    else $('#fresh').hidden = false;
  }
}

let loadedPage = null;
let stripKey = '';
function renderStrip() {
  const needs = (w) => w.report || w.waitingFor;
  const list = [...state.workers.filter(needs).sort((a, b) => a.number - b.number), ...state.workers.filter((w) => w.status === 'busy')];
  const key = JSON.stringify(list.map((w) => [w.id, w.name, w.activity, w.report?.at, w.waitingFor, w.number, state.alerts[w.id]]));
  if (key === stripKey) return;
  stripKey = key;
  const focused = document.activeElement?.dataset?.worker;
  $('#strip').replaceChildren(...list.map((w) =>
    h('button', { class: `tile${needs(w) || state.alerts[w.id] ? ' report' : ''}`, 'data-worker': w.id, onclick: () => talkTo(w.id) },
      portrait(w.id), w.number && h('kbd', {}, w.number),
      h('div', {}, h('strong', {}, w.name), h('span', {}, w.waitingFor ? 'Needs your answer' : w.report?.reminder ? w.report.text : w.report ? (w.report.needsInput ? 'Has a question for you' : w.report.ok ? 'Finished, come and see' : 'Did not finish') : state.alerts[w.id]?.text || w.activity)))));
  if (focused) $(`#strip [data-worker="${focused}"]`)?.focus();
}

let noticeTimer;
export function notice(text) {
  const n = $('#notice');
  n.textContent = text;
  n.hidden = false;
  n.popover = 'manual';
  if (n.matches(':popover-open')) n.hidePopover();
  n.showPopover();
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (n.hidden = true), 4500);
}

function talkTo(id) {
  const w = state.byId.get(id);
  if (!w) return;
  called = w.status === 'busy' ? null : id;
  direct();
  panels.open('chat', id);
}

const tablet = createTablet({ state, notice, actions: new Proxy({}, { get: (_, k) => panels.actions[k] }), openChat: (id) => panels.open('chat', id) });
const radio = createRadio(() => panels.refresh());
const panels = createPanels({
  root: $('#panel'), state, notice, tablet: (...to) => tablet.open(...to),
  onClose() {
    called = null;
    direct();
    document.body.classList.remove('has-panel', 'wide');
    for (const b of document.querySelectorAll('#bar [data-open]')) b.setAttribute('aria-pressed', 'false');
    if (!cam.touched) fit();
    canvas.focus();
  },
  onOpen(kind, id) {
    endSync();
    const talking = kind === 'chat';
    if (!talking || id !== called) {
      called = talking && state.byId.get(id)?.status !== 'busy' ? id : null;
      direct();
    }
    document.body.classList.add('has-panel');
    document.body.classList.toggle('on-board', kind === 'board');
    document.body.classList.toggle('wide', ['chat', 'board', 'today', 'menu', 'org', 'head', 'archive'].includes(kind));
    for (const b of document.querySelectorAll('#bar [data-open]')) b.setAttribute('aria-pressed', String(b.dataset.open === kind));
    if (!cam.touched) fit();
    else if (talking) follow(true);
  },
  onSent: (id) => !state.byId.has(id) && newcomers.set(id, map.archiveDoor),
  ceremony, loadSessions, radio, syncUp: startSync, find: () => keyboard.find(), brief: () => brief.open(), feed: () => feed.open(), help: () => keyboard.help(),
});
const feed = createFeed({ state, notice, actions: panels.actions, openChat: (id) => panels.open('chat', id) });
const brief = createBrief({ notice, openToday: () => panels.open('today'), deliver });
let courier = null;
function deliver() {
  const ready = () => notice("Today's bug bounty is ready. It is on the stand in your office.");
  if (calm.matches) return ready();
  courier = { id: 'courier', x: map.door.x, y: map.door.y, px: map.door.x * T, py: map.door.y * T, dir: 'up', path: findPath(map, map.door, map.mailbox) || [], paper: true, ready };
}

function moveCourier(dt) {
  if (!courier) return;
  step(courier, dt, 100);
  if (courier.path.length) return;
  if (!courier.paper) return (courier = null);
  courier.paper = false;
  courier.ready();
  courier.path = findPath(map, courier, map.door) || [];
}


async function loadSessions() {
  try {
    state.sessions = await api('sessions');
    rebuild();
    if (state.workers.length) {
      settle();
      direct();
      panels.refresh();
    }
  } catch (e) {
    notice(e.message);
  }
  return state.sessions;
}

const viewWidth = () => innerWidth - (document.body.classList.contains('has-panel') && innerWidth > 760 ? $('#panel').offsetWidth : 0);

function clampCam() {
  const vw = viewWidth() / cam.zoom, vh = innerHeight / cam.zoom;
  const w = map.W * T, hgt = map.H * T, top = 74 / cam.zoom, bottom = 78 / cam.zoom;
  cam.x = w <= vw ? (w - vw) / 2 : Math.max(0, Math.min(w - vw, cam.x));
  cam.y = hgt + top + bottom <= vh ? (hgt - vh) / 2 : Math.max(-top, Math.min(hgt - vh + bottom, cam.y));
}

function snapZoom(z) {
  const d = devicePixelRatio || 1;
  return Math.max(1, Math.min(6, Math.round(z * d) / d));
}

function fit() {
  const d = devicePixelRatio || 1;
  const want = Math.min(viewWidth() / (map.W * T), innerHeight / (map.H * T));
  cam.zoom = Math.max(1.5, Math.floor(want * d) / d);
  follow(true);
}

function follow(hard) {
  const tx = boss.px + 8 - viewWidth() / cam.zoom / 2, ty = boss.py + 8 - innerHeight / cam.zoom / 2;
  const k = hard ? 1 : 0.12;
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  clampCam();
}

function resize() {
  const d = devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * d);
  canvas.height = Math.round(innerHeight * d);
  if (!cam.touched) fit();
  else clampCam();
}

const DIRS = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], h: [-1, 0], j: [0, 1], k: [0, -1], l: [1, 0] };

function step(a, dt, speed) {
  let left = speed * dt;
  a.moving = false;
  while (left > 0 && a.path.length) {
    const n = a.path[0];
    const dx = n.x * T - a.px, dy = n.y * T - a.py;
    const dist = Math.abs(dx) + Math.abs(dy);
    a.moving = true;
    if (dx) a.dir = dx > 0 ? 'right' : 'left';
    else if (dy) a.dir = dy > 0 ? 'down' : 'up';
    if (dist <= left) {
      a.px = n.x * T;
      a.py = n.y * T;
      a.x = n.x;
      a.y = n.y;
      a.path.shift();
      left -= dist;
    } else {
      a.px += Math.sign(dx) * Math.min(left, Math.abs(dx));
      if (!dx) a.py += Math.sign(dy) * Math.min(left, Math.abs(dy));
      left = 0;
    }
  }
}

function face(a, b) {
  const dx = b.px - a.px, dy = b.py - a.py;
  a.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
}

function update(dt) {
  if (!boss.path.length && !sync) {
    for (const k of keys) {
      const d = DIRS[k];
      if (d && walkable(map, boss.x + d[0], boss.y + d[1]) && !map.seat.has((boss.y + d[1]) * map.W + boss.x + d[0])) {
        boss.path = [{ x: boss.x + d[0], y: boss.y + d[1] }];
        direct();
        break;
      }
    }
  }
  step(boss, dt, sync ? 170 : 95);
  if (sync && !boss.path.length) face(boss, { px: map.podium.x * T, py: map.podium.y * T });
  if (boss.moving && !dragging && !sync) follow(false);
  moveLeavers(dt);
  moveSync(dt);
  takeBreaks(dt);
  moveBits(dt);
  moveCleaner(dt);
  dog.move(dt, !!sync);
  meter.spin(calm.matches ? 0 : dt);
  moveCourier(dt);
  look();
  if (hover?.kind !== 'news') newsClock += dt;
  const speaker = sync?.list[sync.at]?.id;
  for (const w of state.workers) {
    const a = actors.get(w.id);
    if (calm.matches && a.path.length) {
      const end = a.path.at(-1);
      Object.assign(a, { x: end.x, y: end.y, px: end.x * T, py: end.y * T, path: [] });
    }
    step(a, dt, sync ? 150 : 78);
    const seat = seatOf(w.id);
    const home = !a.path.length && seat.x === a.x && seat.y === a.y;
    a.seated = home && !loungeOf.has(w.id) && !isVisiting(w);
    if (a.seated) {
      a.dir = headOf.has(w.id) ? 'down' : 'up';
      a.mug = false;
    } else if (sync?.list.some((s) => s.id === w.id)) {
      if (!a.path.length && speaker === w.id) a.dir = 'down';
      else if (!a.path.length) face(a, { px: map.podium.x * T, py: map.podium.y * T });
    }
    else if (!a.path.length && isVisiting(w)) face(a, boss);
    else if (!a.path.length && state.byId.has(reviewBy(w.id)?.author)) {
      const desk = seatOf(reviewBy(w.id).author);
      face(a, { px: desk.x * T, py: desk.y * T });
    }
    else if (!a.path.length && guestSpot(w.id) && !home) a.dir = 'up';
    else if (home) a.dir = 'down';
    const paper = papers.get(w.id);
    if (paper?.kind === 'pip' && w.status === 'busy' && !a.path.length && !a.seated) {
      paper.t += dt;
      if (paper.t > SIGNING || calm.matches) {
        papers.delete(w.id);
        direct();
      }
    }
  }
}

const world = (x, y) => ({ x: x / cam.zoom + cam.x, y: y / cam.zoom + cam.y });

function hit(sx, sy) {
  const p = world(sx, sy);
  const near = [...actors.values()].filter((a) => p.x >= a.px - 2 && p.x <= a.px + 18 && p.y >= a.py - 8 && p.y <= a.py + 17).sort((a, b) => b.py - a.py)[0];
  if (near) return { kind: 'worker', id: near.id };
  if (p.x >= dog.px && p.x <= dog.px + 16 && p.y >= dog.py && p.y <= dog.py + 15) return { kind: 'dog' };
  if (p.x >= METER.x && p.x <= METER.x + METER.w && p.y >= METER.y && p.y <= METER.y + METER.h) return { kind: 'meter' };
  if (p.x >= 10 * T && p.x <= 11 * T && p.y >= 7 * T - 6 && p.y <= 9 * T) return { kind: 'mail' };
  if (p.x >= ALARM.x && p.x <= ALARM.x + 10 && p.y >= ALARM.y && p.y <= ALARM.y + 11) return { kind: 'alarm' };
  const shelf = { x: p.x - map.trophies.x, y: p.y - map.trophies.y };
  if (shelf.x >= 0 && shelf.x <= 64 && shelf.y >= -10 && shelf.y <= 14) {
    const cup = state.trophies.findIndex((_, i) => {
      const c = cupSlot(i);
      return shelf.x >= c.x && shelf.x <= c.x + c.w && shelf.y >= c.y && shelf.y <= c.y + c.h;
    });
    return { kind: 'trophies', cup };
  }
  for (const [id, n] of deskOf) {
    const s = map.desks[n];
    if (s && p.x >= (s.x - 1) * T && p.x <= (s.x + 2) * T && p.y >= (s.y - 1) * T + DESK_SCREEN.y && p.y <= s.y * T) return { kind: 'worker', id };
  }
  for (const id of headOf.keys()) {
    const s = screenOf(id);
    if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return { kind: 'worker', id };
  }
  for (const r of map.racks) {
    if (p.x < r.x || p.x > r.x + 32 || p.y < r.top - 8 || p.y > r.top + 64) continue;
    const s = r.sessions.find((_, i) => {
      const d = rackSlot(i, r.capacity), x = p.x - r.x - d.x, y = p.y - r.top - d.y;
      return x >= 0 && x <= d.w && y >= 0 && y <= d.h;
    });
    return { kind: 'rack', rack: r, id: s?.id, session: s };
  }
  if (p.x >= 6 * T + 10 && p.x <= 8 * T && p.y >= 7 * T + 1 && p.y <= 8 * T) return { kind: 'computer' };
  if (p.x >= PAPER.x && p.x <= PAPER.x + PAPER.w && p.y >= PAPER.y && p.y <= PAPER.y + PAPER.h) return { kind: 'paper' };
  if (p.x >= NEWS.x && p.x <= NEWS.x + NEWS.w && p.y >= NEWS.y && p.y <= NEWS.y + NEWS.h) return { kind: 'news' };
  if (p.x >= FRAME.x && p.x <= FRAME.x + FRAME.w && p.y >= FRAME.y && p.y <= FRAME.y + FRAME.h) return { kind: 'month' };
  const room = p.y >= 3 * T && p.y < 9 * T && HEADS.find((o) => p.x >= o.left * T && p.x < (o.right + 1) * T);
  if (room) return { kind: 'head', lead: room.id };
  if (p.x >= 2 * T && p.x <= 6 * T && p.y >= 13 * T - 1 && p.y <= 15 * T) return { kind: 'game' };
  if (p.x >= 8 * T - 4 && p.x <= 9 * T + 4 && p.y >= 13 * T - 2 && p.y <= 15 * T) return { kind: 'music' };
  if (p.x > map.meeting.x * T && p.x < 49 * T && p.y > (map.meeting.y - 1) * T && p.y < (map.H - 1) * T) return { kind: 'meeting', x: Math.floor(p.x / T), y: Math.floor(p.y / T) };
  return { kind: 'floor', x: Math.floor(p.x / T), y: Math.floor(p.y / T) };
}

function label(text, x, y, { dot, fill, color = '#fff', max, size = 12, weight = 600 }) {
  screen.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const room = max - (dot ? 12 : 0) - (fill ? 14 : 0);
  let t = text;
  if (screen.measureText(t).width > room) {
    while (t.length > 1 && screen.measureText(`${t}…`).width > room) t = t.slice(0, -1);
    t = `${t.trimEnd()}…`;
  }
  const w = screen.measureText(t).width + (dot ? 12 : 0);
  const left = x - w / 2;
  if (fill) {
    screen.fillStyle = fill;
    screen.beginPath();
    screen.roundRect(left - 7, y - size + 1 - 4, w + 14, size + 9, 6);
    screen.fill();
  }
  if (dot) {
    screen.fillStyle = '#10211b';
    screen.beginPath();
    screen.arc(left + 4, y - size * 0.34, 5, 0, 7);
    screen.fill();
    screen.fillStyle = dot;
    screen.beginPath();
    screen.arc(left + 4, y - size * 0.34, 3.5, 0, 7);
    screen.fill();
  }
  const tx = left + (dot ? 12 : 0);
  if (!fill) {
    screen.lineWidth = 3.5;
    screen.lineJoin = 'round';
    screen.strokeStyle = '#10211b';
    screen.strokeText(t, tx, y);
  }
  screen.fillStyle = color;
  screen.fillText(t, tx, y);
}

function plate(text, [x, y], color) {
  screen.font = `700 ${Math.max(8, 5 * cam.zoom)}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  screen.textAlign = 'center';
  screen.fillStyle = color;
  screen.fillText(text, x, y);
  screen.textAlign = 'left';
}

function sign(text, x, y) {
  screen.font = `600 ${Math.round(10 * cam.zoom)}px Pixelify, sans-serif`;
  screen.textAlign = 'center';
  screen.letterSpacing = '0.5px';
  const p = [(x - cam.x) * cam.zoom, (y - cam.y) * cam.zoom];
  const w = screen.measureText(text).width + 16 * cam.zoom;
  screen.fillStyle = '#f0b13c';
  screen.fillRect(p[0] - w / 2 - cam.zoom, p[1] - 11 * cam.zoom, w + 2 * cam.zoom, 17 * cam.zoom);
  screen.fillStyle = '#183127';
  screen.fillRect(p[0] - w / 2, p[1] - 10 * cam.zoom, w, 15 * cam.zoom);
  screen.fillStyle = '#eef2e9';
  screen.fillText(text, p[0], p[1] + cam.zoom);
  screen.textAlign = 'left';
  screen.letterSpacing = '0px';
}

function clip(text, room) {
  if (screen.measureText(text).width <= room) return text;
  let t = text;
  while (t.length > 1 && screen.measureText(`${t}…`).width > room) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function drawNews(at) {
  const z = cam.zoom, [x, y] = at(NEWS.x + 5, NEWS.y);
  const w = (NEWS.w - 10) * z, top = y + 15 * z, tall = (NEWS.h - 17) * z;
  const size = Math.max(9, 6.6 * z), gap = tall / Math.max(1, Math.floor(tall / (size * 1.32)));
  const face = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
  screen.save();
  screen.textAlign = 'left';
  screen.fillStyle = '#eef2e9';
  screen.font = `600 ${8.5 * z}px Pixelify, sans-serif`;
  screen.fillText(COMPANY, x, y + 10 * z);
  screen.beginPath();
  screen.rect(x - 2 * z, top, w + 4 * z, tall);
  screen.clip();
  if (!news.length) {
    screen.font = `500 ${size}px ${face}`;
    screen.fillStyle = '#cfcab4';
    screen.fillText('No news yet today', x, top + size);
  } else {
    const rows = Math.floor(tall / gap + 0.01);
    const turn = calm.matches || news.length <= rows ? 0 : Math.max(0, newsClock - 3) / 2.4;
    const part = turn % 1, slide = Math.floor(turn) + (part > 0.8 ? (part - 0.8) / 0.2 : 0);
    const loop = news.length > rows ? news.length + 1 : news.length;
    for (let i = 0; i <= rows; i++) {
      const n = news[(Math.floor(slide) + i) % loop];
      if (!n || (news.length <= rows && i >= news.length)) continue;
      const ly = top + size + (i - (slide % 1)) * gap;
      const time = new Date(n.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      screen.font = `500 ${size}px ${face}`;
      screen.fillStyle = '#60ab8e';
      screen.fillText(time, x, ly);
      const tx = x + size * 3.1, tail = clip(` ${n.text}`, w * 0.55), tw = screen.measureText(tail).width;
      screen.font = `600 ${size}px ${face}`;
      const name = clip(n.name, w - size * 3.1 - tw);
      screen.fillStyle = '#eef2e9';
      screen.fillText(name, tx, ly);
      const nw = screen.measureText(name).width;
      screen.font = `500 ${size}px ${face}`;
      screen.fillStyle = TONES[n.tone];
      screen.fillText(tail, tx + nw, ly);
    }
  }
  screen.restore();
}

function render(t) {
  if (buffer.width !== map.W * T || buffer.height !== map.H * T) {
    buffer.width = map.W * T;
    buffer.height = map.H * T;
  }
  const clock = calm.matches ? 0 : t;
  const hour = new Date().getHours();
  if (hour !== paintedAt) {
    paintedAt = hour;
    background = drawBackground(map);
  }
  g.drawImage(background, 0, 0);
  if (storm) drawRain(g, clock);
  const owners = new Map([...deskOf].map(([id, n]) => [n, state.byId.get(id)]));
  const ctx = { head: (i) => state.byId.get([...headOf].find(([, n]) => n === i)?.[0]), month: state.month?.list[0]?.id, paper: courier?.paper ? 'old' : brief.state(), deskOwner: (i) => owners.get(i), tasks: state.tasks || [], music: radio.playing(), players: [...actors.values()].filter((a) => a.errand?.spot.game && !a.path.length).length, onFloor: (id) => state.byId.has(id), mail: state.mail, meter, alarm: alarm(), trophies: state.trophies, hoverCup: hover?.kind === 'trophies' ? hover.cup : -1, hoverSession: hover?.kind === 'rack' ? hover.id : null };
  const scene = map.things.map((o) => ({ y: o.y, draw: () => drawThing(g, o, clock, ctx) }));
  map.desks.forEach((d, i) => scene.push({ y: (d.y + 1) * T + (owners.get(i) && isVisiting(owners.get(i)) ? -1 : 1), draw: () => drawThing(g, { kind: 'chair', x: d.x * T, top: d.y * T }, clock, ctx) }));
  for (const a of [...actors.values(), ...[...leavers.values()].map((l) => l.a), ...(courier ? [courier] : []), boss]) scene.push({ y: a.py + T, draw: () => drawActor(g, a, clock) });
  scene.push({ y: cleaner.py + T, draw: () => drawCleaner(g, cleaner, clock) });
  scene.push({ y: dog.py + T, draw: () => drawDog(g, dog, clock) });
  if (dog.asleep) scene.push({ y: map.H * T, draw: () => drawSleep(g, { px: dog.px - 8, py: dog.py + 8 }, clock) });
  for (const l of leavers.values()) if (l.stage === 'sign') scene.push({ y: map.H * T, draw: () => drawPaper(g, l.a, 'layoff', l.t / SIGNING) });
  for (const [id, p] of papers) if (p.t) scene.push({ y: map.H * T, draw: () => actors.has(id) && drawPaper(g, actors.get(id), p.kind, p.t / SIGNING) });
  for (const id of loungeOf.keys()) {
    const a = actors.get(id);
    if (a && !a.path.length && a.dir === 'down' && !isVisiting(state.byId.get(id))) scene.push({ y: map.H * T, draw: () => drawSleep(g, a, clock) });
  }
  scene.sort((a, b) => a.y - b.y);
  for (const s of scene) s.draw();
  if (hour >= 19 || hour < 7) {
    g.fillStyle = 'rgba(10,18,34,.24)';
    g.fillRect(0, 3 * T, buffer.width, buffer.height);
  }
  if (storm) drawBeam(g, ALARM, clock, calm.matches || alarm() === 'quiet');
  if (near) drawFocus(g, near, clock);
  for (const b of bits) {
    g.fillStyle = b.c;
    g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2);
  }

  const d = devicePixelRatio || 1;
  screen.setTransform(1, 0, 0, 1, 0, 0);
  screen.imageSmoothingEnabled = false;
  screen.fillStyle = '#10211b';
  screen.fillRect(0, 0, canvas.width, canvas.height);
  const ox = Math.round(-cam.x * cam.zoom * d) / d, oy = Math.round(-cam.y * cam.zoom * d) / d;
  screen.setTransform(d, 0, 0, d, 0, 0);
  screen.drawImage(buffer, ox, oy, buffer.width * cam.zoom, buffer.height * cam.zoom);

  sign('Lounge', 3.6 * T, 12.6 * T);
  for (const o of HEADS) sign(o.sign, (o.desk + 1.5) * T, 22);
  sign('Server room', 42 * T, 22);
  sign(COMPANY, (map.door.x + 6.5) * T, (map.H - 1) * T + 10);
  sign('Meeting room', 42 * T, (map.meeting.y - 0.4) * T);

  const at = (x, y) => [ox + x * cam.zoom, oy + y * cam.zoom];
  drawNews(at);
  for (const w of state.workers) {
    const s = live(w) && screenOf(w.id);
    if (!s) continue;
    const [x, y] = at(s.x + 1, s.y + 1);
    screens.draw(screen, w, clock, { x, y, wide: (s.w - 2) * cam.zoom, tall: (s.h - 2) * cam.zoom, scale: cam.zoom });
  }
  const paper = courier?.paper ? 'old' : brief.state(), [sx, sy] = at(PAPER.x + PAPER.w / 2, PAPER.y + PAPER.h);
  label(paper === 'fresh' ? 'New bug bounty' : 'Bug bounty', sx, sy + 14, { max: 150, size: 11, ...(paper === 'fresh' ? { fill: '#f0b13c', color: '#10211b' } : {}) });
  if (meter.total !== null) plate(compact(meter.total), at(METER.x + METER.w / 2, METER.y + 26.5), '#1a2a22');
  if (state.mail?.count) plate(state.mail.count, at(10.5 * T, 8 * T + 11.5), '#ffffff');
  if (courier) label('Paperboy', ...at(courier.px + 8, courier.py + 24), { max: 120, size: 11 });
  for (const r of map.racks) {
    if (!r.category) continue;
    const [x, y] = at(r.x + 16, r.top - 10);
    label(r.category, x, y, { max: 3 * T * cam.zoom - 2, size: 11 });
  }
  const room = 4 * T * cam.zoom - 6;
  let late = null;
  if (radio.playing()) label(STATIONS[radio.playing()], ...at(8.5 * T, 12.8 * T), { fill: '#7d58c2', max: 150, size: 11 });
  for (const w of state.workers) {
    const a = actors.get(w.id);
    const [x, y] = at(a.px + 8, a.py + 16);
    const said = sync?.list.findIndex((s) => s.id === w.id) ?? -1;
    if (said >= 0) {
      if (said === sync.at) late = () => label(w.name, x, y - 25 * cam.zoom, { fill: '#f0b13c', color: '#10211b', max: 220, size: 14 });
      else label(w.name, x, y + 13, { max: 2 * T * cam.zoom - 6 });
      continue;
    }
    const bubble = headOf.has(w.id) ? 25 : 30;
    label(w.name, x, y + 13, { dot: w.report ? '#f0b13c' : w.status === 'busy' ? '#6fe3a8' : w.status === 'waiting' ? '#f0b13c' : '#cfcab4', max: (loungeOf.has(w.id) || a.errand?.spot.game) && !a.path.length ? 3 * T * cam.zoom - 6 : room });
    if (papers.get(w.id)?.t) label('Signing the PIP', x, y - 50 * cam.zoom, { fill: '#f0b13c', color: '#10211b', max: 150 });
    else if ((w.report || w.waitingFor) && !a.seated) label(`${w.number}  ${w.waitingFor || w.report.needsInput ? 'Question' : w.report.reminder ? 'Reminder' : w.report.ok ? 'All done' : 'Got stuck'}`, x, y - 25 * cam.zoom, { fill: '#f0b13c', color: '#10211b', max: 150 });
    else if (called === w.id && !a.seated && !a.path.length) label('Yes, boss?', x, y - 25 * cam.zoom, { fill: '#eef2e9', color: '#10211b', max: 150 });
    else if (w.status === 'busy' && !a.seated && !a.path.length && reviewBy(w.id)) label(reviewBy(w.id).how === 'improve' ? 'Improving' : 'Reviewing', x, y - 25 * cam.zoom, { fill: '#7d58c2', max: 150 });
    else if (w.status === 'busy' && a.seated && reviewBy(w.id)) label(`${reviewBy(w.id).how === 'improve' ? 'Improving' : 'Reviewing'} ${reviewBy(w.id).name}`, x, y - bubble * cam.zoom, { fill: '#7d58c2', max: 6 * T * cam.zoom, size: 11 });
    else if (w.status === 'busy' && a.seated && (!live(w) || state.alerts[w.id] || onPip.has(w.id))) label(state.alerts[w.id]?.text || `${onPip.has(w.id) ? 'PIP: ' : ''}${w.activity || 'Working'}`, x, y - bubble * cam.zoom, { ...(state.alerts[w.id] ? { fill: '#f0b13c', color: '#10211b' } : { fill: '#183127' }), max: room + 4, size: 11, weight: 500 });
  }
  for (const l of leavers.values()) {
    const [x, y] = at(l.a.px + 8, l.a.py + 16);
    label(l.name, x, y + 13, { dot: '#cfcab4', max: room });
    if (l.stage === 'sign') label(l.t < SIGNING * 0.78 ? 'Signing the layoff' : 'Signed', x, y - 50 * cam.zoom, { fill: '#d9574f', max: 160 });
    else if (l.stage === 'go') label('Bye, boss!', x, y - 25 * cam.zoom, { fill: '#eef2e9', color: '#10211b', max: 150 });
  }
  const [bx, by] = at(boss.px + 8, boss.py + 16);
  label('You', bx, by + 13, { max: 80 });
  late?.();
  if (near) label(`E   ${near.says}`, bx, by - 27 * cam.zoom, { fill: '#eef2e9', color: '#10211b', max: 260 });
  const seen = peekAt(), from = seen && screenOf(seen.id);
  if (!from) return screens.peek(null);
  const [fx, fy] = at(from.x, from.y);
  screens.peek(seen, clock, { x: fx, y: fy, w: from.w * cam.zoom, h: from.h * cam.zoom }, [{ x: bx - 90, y: by - 40 * cam.zoom, w: 180, h: 40 * cam.zoom + 16 }]);
}

let last = performance.now();
function frame(t) {
  update(Math.min(0.05, (t - last) / 1000));
  last = t;
  render(t);
  requestAnimationFrame(frame);
}

let dragging = false, press = null;
canvas.addEventListener('pointerdown', (e) => {
  press = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (press) {
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (dragging || Math.hypot(dx, dy) > 6) {
      dragging = cam.touched = true;
      cam.x = press.cx - dx / cam.zoom;
      cam.y = press.cy - dy / cam.zoom;
      clampCam();
    }
  }
  hover = dragging ? null : hit(e.clientX, e.clientY);
  canvas.style.cursor = dragging ? 'grabbing' : hover.kind === 'floor' ? 'default' : 'pointer';
  showTip(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => {
  hover = null;
  $('#tip').hidden = true;
});
canvas.addEventListener('pointercancel', () => (press = null, dragging = false));
canvas.addEventListener('pointerup', (e) => {
  const was = dragging;
  press = null;
  dragging = false;
  if (was) return;
  const target = hit(e.clientX, e.clientY);
  if (!interact(target) && walkable(map, target.x, target.y) && !map.seat.has(target.y * map.W + target.x)) {
    boss.path = findPath(map, boss, target) || [];
    direct();
  }
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!e.ctrlKey && !e.metaKey) {
    cam.x += e.deltaX / cam.zoom;
    cam.y += e.deltaY / cam.zoom;
  } else {
    const before = world(e.clientX, e.clientY);
    zoomSum += e.deltaY;
    if (Math.abs(zoomSum) < 20) return;
    cam.zoom = snapZoom(cam.zoom - Math.sign(zoomSum) * 0.5);
    zoomSum = 0;
    const after = world(e.clientX, e.clientY);
    cam.x += before.x - after.x;
    cam.y += before.y - after.y;
  }
  cam.touched = true;
  clampCam();
}, { passive: false });
let zoomSum = 0;

function showTip(x, y) {
  const tip = $('#tip');
  const w = hover?.kind === 'worker' && state.byId.get(hover.id);
  const s = hover?.kind === 'rack' && hover.rack.category && hover.rack;
  const free = hover?.kind === 'floor' && walkable(map, hover.x, hover.y) && !map.seat.has(hover.y * map.W + hover.x);
  const boss = hover?.kind === 'head' && state.leads.find((l) => l.id === hover.lead);
  const cup = hover?.kind === 'trophies' && state.trophies[hover.cup];
  const watching = live(w) && !panels.current() && screenOf(w.id);
  const place = { head: [boss?.name || 'An empty office', boss ? panels.actions.leads.busyWith(boss.id) : 'No head yet', 'Click to give it work or read its reports'], meeting: ['Meeting room', 'Click to open your backlog'], music: ['Jukebox', 'Click for music'], dog: ['Office dog', dog.who ? `Waiting with ${dog.who.name}` : 'Nobody is waiting for you', 'Click to pet it'],
    mail: ['Pull requests', !state.mail ? 'GitHub has not answered yet' : state.mail.count ? `${state.mail.count} open${state.mail.failed ? `, ${state.mail.failed} with failed checks` : ''}` : 'None open', 'Click to see them (g r)'],
    meter: ['Token meter', meter.total === null ? 'Reading…' : `${compact(meter.total)} written today, ${compact(meter.rate * 60)} a minute now`, 'Click to see who used the most'],
    alarm: ['Alarm', storm ? 'The bug bounty has a new or rising S1' : 'No new or rising S1 today', 'Click to read the bug bounty (b)'],
    trophies: cup ? [`Cup for ${monthName(cup.month)} ${cup.month.slice(0, 4)}`, cup.name, 'Click to see all the cups'] : ['Trophy shelf', state.trophies.length ? `${state.trophies.length} ${state.trophies.length === 1 ? 'cup' : 'cups'} so far` : 'The first cup arrives when this month ends', 'Click to see them'], game: ['PS5', 'Click to send two free people to play'], news: ['What is new', 'Click to open Today'], paper: brief.tip(), month: state.month?.list[0] ? [`Biggest task of ${monthName(state.month.month)}`, state.month.list[0].name, 'Click to see the others'] : ['An empty frame', 'The month\'s biggest task goes here'], computer: ['Your computer', 'Errors since the last bug bounty', 'Click to open the feed (g f)'] }[hover?.kind] || (free && ['', 'Click to walk here']);
  tip.hidden = !!watching || !(w || s || place);
  if (tip.hidden) return;
  if (place) tip.replaceChildren(...(place[0] ? [h('strong', {}, place[0])] : []), ...place.slice(1).map((line) => h('span', {}, line)));
  else if (w) tip.replaceChildren(h('strong', {}, w.name), h('span', {}, w.waitingFor ? 'Needs your answer' : w.report ? 'Waiting for you' : w.status === 'busy' ? w.activity : w.status === 'waiting' ? 'Needs your answer' : w.resting ? `Resting in the lounge. Last used ${ago(Math.max(w.lastUsed || 0, w.startedAt || 0))}.` : 'Free, pretending to work'), clutterOf(w.startedAt) > 1 && h('span', {}, `Open for ${Math.floor((Date.now() - w.startedAt) / 86400000)} d`), h('span', {}, w.report ? 'Click to read the answer' : w.waitingFor ? 'Click to answer' : w.status === 'busy' ? 'Click to watch it work' : 'Click to call them in and talk'));
  else if (hover.session) tip.replaceChildren(h('strong', {}, hover.session.title), h('span', {}, [s.category, ago(hover.session.updatedAt), sizeOf(hover.session.size)].filter(Boolean).join(', ')), h('span', {}, 'Click to open this disk'));
  else tip.replaceChildren(h('strong', {}, s.category), h('span', {}, `${s.total} saved ${s.total === 1 ? 'session' : 'sessions'}. Click to see them.`));
  tip.style.left = `${Math.min(x + 14, innerWidth - 310)}px`;
  tip.style.top = `${hover.kind === 'news' ? (NEWS.y + NEWS.h + 6 - cam.y) * cam.zoom : Math.min(y + 14, innerHeight - 80)}px`;
}

const keyboard = createKeys({
  syncUp: startSync, brief: () => brief.open(), feed: () => feed.open(), tablet: () => openTablet(), state, panels, notice, numbers, radio,
  walk(k) {
    if (!DIRS[k.toLowerCase()]) return false;
    keys.add(k.toLowerCase());
    return true;
  },
  stopWalking: (k) => (k ? keys.delete(k.toLowerCase()) : keys.clear()),
  useNearest: () => (near ? interact(near) : notice('Walk closer to something, then press E.')),
  letGoNearest() {
    const close = [...actors.values()].map((a) => [Math.abs(a.x - boss.x) + Math.abs(a.y - boss.y), a.id]).sort((a, b) => a[0] - b[0])[0];
    if (close && close[0] <= 4) panels.letGo(close[1]);
    else notice('Walk closer to someone, then press X.');
  },
});
createTips();
$('#fresh button').onclick = () => location.reload();
$('#sync').onclick = () => startSync();
const stage = createStage({
  root: $('#stage'), tones: TONES,
  go: (to) => speak(to), back: () => speak(sync.at - 1), next: () => speak(sync.at + 1), pause: (on) => pauseSync(on), end: () => endSync(),
  talk: (id) => panels.open('chat', id),
});
addEventListener('keydown', (e) => {
  if (!sync || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return;
  e.stopImmediatePropagation();
  const onButton = e.target.closest?.('#stage button') && (e.key === 'Enter' || e.key === ' ');
  const act = { Escape: () => endSync(), ArrowRight: () => speak(sync.at + 1), l: () => speak(sync.at + 1), ArrowLeft: () => speak(sync.at - 1), h: () => speak(sync.at - 1), ' ': () => pauseSync(), Enter: () => sync.at >= 0 && panels.open('chat', sync.list[sync.at].id) }[e.key];
  if (!act || onButton) return;
  e.preventDefault();
  act();
}, true);
const openTablet = () => tablet.open(state.workers.some((w) => w.waitingFor) || !state.workers.some((w) => w.report) ? 'approvals' : 'replies');
$('#tablet').onclick = openTablet;
$('#find').onclick = () => keyboard.find();
$('#keys').onclick = () => keyboard.help();
const notify = createNotifier({ button: $('#notify'), notice, onOpen: (id) => panels.open('chat', id) });
addEventListener('resize', resize);

$('#me').append(portrait('boss'), h('div', {}, h('strong', {}, 'You'), h('span', {}, 'Opening the office')));
for (const b of document.querySelectorAll('#bar [data-open]')) b.onclick = () => (panels.current() === b.dataset.open ? panels.close() : panels.open(b.dataset.open));

const stream = new EventSource('/api/events');
stream.onmessage = (e) => {
  state.online = true;
  receive(JSON.parse(e.data));
};
stream.onerror = () => {
  state.online = false;
  $('#me span').textContent = 'Office server is offline';
};

resize();
loadSessions();
setInterval(loadSessions, 60000);
api('log').then((log) => news.push(...fromLog(log)), () => {});
document.fonts.load('600 20px Pixelify');
requestAnimationFrame(frame);
