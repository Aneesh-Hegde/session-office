import { h, ago, folder } from './ui.js';

const TONES = { Security: '#1f6f66', Infra: '#a8461f', Data: '#8a6412', Incidents: '#8d2f35', 'CI and PRs': '#5a4a8c', Tools: '#2f5f86', 'Load tests': '#5d6b22', Projects: '#8b3f6b', Docs: '#6a4a35', Other: '#3c4842' };
const SPARE = Object.values(TONES);

export function toneOf(category) {
  if (Object.hasOwn(TONES, category)) return TONES[category];
  let n = 0;
  for (const c of String(category)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return SPARE[n % SPARE.length];
}

export function sizeOf(bytes) {
  if (!(bytes > 0)) return '';
  if (bytes < 1048576) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
}

export function rackSlot(i, capacity) {
  let across = 3;
  while (58 / Math.ceil(capacity / across) < 5 && across < 6) across++;
  const down = Math.ceil(capacity / across), pitch = 58 / down, wide = 26 / across;
  return { x: 3 + Math.floor((i % across) * wide), y: -2 + Math.floor(Math.floor(i / across) * pitch), w: Math.max(3, Math.floor(wide) - 1), h: Math.max(2, Math.floor(pitch) - 1) };
}

export function disk(s, { status, open }) {
  const b = h('button', { type: 'button', class: 'disk', 'data-tip': s.lastPrompt ? s.lastPrompt.replace(/\s+/g, ' ').slice(0, 160) : 'Open this session', onclick: open },
    h('span', { class: 'shell' },
      h('span', { class: 'shutter' }),
      h('span', { class: 'sticker' }, h('strong', {}, s.title), h('small', {}, folder(s.cwd)),
        h('span', { class: 'facts' }, status ? h('b', {}, h('i', { class: `led ${status}` }), 'In the office') : h('time', {}, ago(s.updatedAt)), h('span', {}, sizeOf(s.size))))));
  b.style.setProperty('--tone', toneOf(s.category));
  return b;
}
