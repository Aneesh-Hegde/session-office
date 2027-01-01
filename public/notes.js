export const COLORS = { yellow: '#ffd35c', cream: '#fbeed0', coral: '#f59a7c', mint: '#a5dcc0', blue: '#a6cdea' };
const NAMES = Object.keys(COLORS);

const hash = (s) => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

export function lookOf(t) {
  const n = hash(t.id);
  return { color: COLORS[t.color] ? t.color : NAMES[n % NAMES.length], tilt: ((n >>> 4) % 9) / 2.5 - 1.6, held: ['tape', 'pin', 'tape', 'none'][(n >>> 9) % 4] };
}

export const nextColor = (c) => NAMES[(NAMES.indexOf(c) + 1) % NAMES.length];
