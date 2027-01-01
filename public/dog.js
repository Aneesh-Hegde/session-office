import { T, besideSpot, findPath, walkable } from './world.js';
import { longestWait } from './life.js';

export function createDog({ step, map, people, actor, still }) {
  const dog = { x: 3, y: 8, px: 3 * T, py: 8 * T, dir: 'left', path: [], asleep: true, up: 3 };
  const since = new Map();
  let key = '';

  function go(to) {
    const path = to && findPath(map(), dog, to);
    if (!path) return;
    dog.path = path;
    if (still() && path.length) Object.assign(dog, { x: to.x, y: to.y, px: to.x * T, py: to.y * T, path: [] });
  }

  return Object.assign(dog, {
    who: null,
    reset() {
      Object.assign(dog, { ...map().bed, px: map().bed.x * T, py: map().bed.y * T, path: [], who: null });
      key = '';
    },
    note(workers) {
      for (const id of since.keys()) if (!workers.some((w) => w.id === id && w.waitingFor)) since.delete(id);
      for (const w of workers) if (w.waitingFor && !since.has(w.id)) since.set(w.id, Date.now());
    },
    move(dt, busy) {
      const wait = busy ? null : longestWait(people(), since), a = wait && actor(wait.id);
      dog.who = a ? wait : null;
      const base = a ? a.path.at(-1) || a : map().bed, now = `${wait?.id}:${base.x},${base.y}`;
      if (now !== key && walkable(map(), dog.x, dog.y)) {
        key = now;
        const filled = (p) => people().some((w) => {
          const o = actor(w.id), end = o?.path.at(-1) || o;
          return end && end.x === p.x && end.y === p.y;
        });
        go(a ? besideSpot(map(), base, dog, filled) : base);
      }
      step(dog, dt, 70);
      const home = dog.x === map().bed.x && dog.y === map().bed.y;
      dog.asleep = !dog.who && !dog.path.length && home;
      if (dog.moving && (dog.dir === 'up' || dog.dir === 'down')) dog.dir = dog.last || 'right';
      if (!dog.path.length && a) dog.dir = a.px < dog.px ? 'left' : 'right';
      dog.last = dog.dir;
    },
  });
}
