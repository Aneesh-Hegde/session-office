const HEAD = {
  down: [
    '....OOOOOOOO....',
    '...OHHHHHHHHO...',
    '..OHHHHHHHHHHO..',
    '..OHHHHHHHHHHO..',
    '..OHHLSSSSHHHO..',
    '..OHSSSSSSSSHO..',
    '..OHSESSSSESHO..',
    '..OSSESSSSESSO..',
    '...OSSSSSSSSO...',
    '....OSSDDSSO....',
  ],
  up: [
    '....OOOOOOOO....',
    '...OHHHHHHHHO...',
    '..OHHLLHHHHHHO..',
    '..OHLHHHHHHHHO..',
    '..OHHHHHHHHHHO..',
    '..OHHHHHHHHHHO..',
    '..OHHHHHHHHHHO..',
    '..OSHHHHHHHHSO..',
    '...OHHHHHHHHO...',
    '....OSSSSSSO....',
  ],
  side: [
    '....OOOOOOOO....',
    '...OHHHHHHHHO...',
    '..OHHHHHHHHHHO..',
    '..OHHHHHHHHHHO..',
    '..OHHHHHHSSSSO..',
    '..OHHHHHSSSSSO..',
    '..OHHHHSSSSESO..',
    '..OHHHSSSSSESO..',
    '...OHHSSSSSSO...',
    '....OSSSSSSO....',
  ],
};
const BODY = {
  down: ['...OTTTCCTTTO...', '..OTTTTTTTTTTO..', '..OTTTTTTTTTTO..', '..OSUTTTTTTUSO..', '...OUTTTTTTUO...'],
  up: ['...OTTTTTTTTO...', '..OTTTTTTTTTTO..', '..OTTTTTTTTTTO..', '..OSUTTTTTTUSO..', '...OUTTTTTTUO...'],
  side: ['....OTTTTTTO....', '....OTTTTTTO....', '....OTUUTTTO....', '....OTSSTTTO....', '....OTTTTTTO....'],
};
const LEGS = {
  front: [
    ['...OPPPPPPPPO...', '...OPPPOOPPPO...', '...OBBBOOBBBO...', '....OOO..OOO....'],
    ['...OPPPPPPPPO...', '...OPPPOOBBBO...', '...OBBBO.OOO....', '....OOO.........'],
    ['...OPPPPPPPPO...', '...OBBBOOPPPO...', '....OOO.OBBBO...', '.........OOO....'],
  ],
  side: [
    ['....OPPPPPPO....', '....OPPPPPPO....', '....OBBBBBBO....', '.....OOOOOO.....'],
    ['....OPPPPPPO....', '...OPPPOPPPO....', '..OBBBO.OBBBO...', '...OOO...OOO....'],
    ['....OPPPPPPO....', '.....OPPPPO.....', '.....OBBBBO.....', '......OOOO......'],
  ],
};
const STYLES = {
  short: {},
  long: { down: { 8: '..OHOSSSSSSOHO..', 9: '..OHHOSDDSOHHO..' }, up: { 7: '..OHHHHHHHHHHO..', 8: '..OHHHHHHHHHHO..', 9: '..OHHHHHHHHHHO..' }, side: { 8: '..OHHHSSSSSO....', 9: '..OHHHOSSSO.....' } },
  buzz: { down: { 1: '...OHHHHHHHHO...', 3: '..OHHHHHHHHHHO..', 4: '..OHSSSSSSSSHO..', 5: '..OSSSSSSSSSSO..', 6: '..OSSESSSSESSO..' }, up: { 6: '..OSHHHHHHHHSO..', 7: '..OSSSSSSSSSSO..', 8: '...OSSSSSSSSO...' }, side: { 6: '..OHHSSSSSSESO..', 7: '..OSSSSSSSSESO..', 8: '...OSSSSSSSSO...' } },
  headset: { down: { 1: '...OGGGGGGGGO...', 5: '..GHSSSSSSSSHG..', 6: '..GHSESSSSESHG..' }, up: { 1: '...OGGGGGGGGO...', 5: '..GHHHHHHHHHHG..', 6: '..GHHHHHHHHHHG..' }, side: { 1: '...OHGGHHHHHO...', 5: '..OHHGGHSSSSSO..', 6: '..OHHGGSSSSESO..' } },
};
const HAIR = [['#2b2233', '#4a3c57'], ['#5a3423', '#7f4d34'], ['#a4532a', '#c97645'], ['#e0b357', '#f4d487'], ['#1f3354', '#38568a'], ['#8b8fa6', '#b4b8cc'], ['#7a2f4c', '#a84a70'], ['#3c2a20', '#5f4636']];
const SKIN = [['#f6d3b5', '#dba583'], ['#e7b48c', '#c48b63'], ['#c98d62', '#a56c45'], ['#9c6540', '#7b4a2c'], ['#74472d', '#56311d']];
const SHIRT = [['#d9574f', '#ad3d3c'], ['#2f9d8f', '#207468'], ['#e9a13b', '#bd7a22'], ['#7d58c2', '#5c3d98'], ['#f0f2fa', '#c3c9de'], ['#3f7fd0', '#2c5ea3'], ['#4c9a55', '#36733e'], ['#d977a3', '#ac5580']];
const PANTS = ['#2a3150', '#4b4458', '#34506b', '#5b4a3c'];

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function lookFor(id) {
  if (id === 'boss') return { style: 'short', H: '#33241c', L: '#584033', S: '#d9a47a', D: '#b17d55', T: '#1c2647', U: '#121a35', C: '#e6b450', P: '#1c2647' };
  const h = hash(id);
  const pick = (list, shift) => list[(h >>> shift) % list.length];
  const [H, L] = pick(HAIR, 2), [S, D] = pick(SKIN, 7), [T, U] = pick(SHIRT, 11);
  return { style: pick(Object.keys(STYLES), 17), H, L, S, D, T, U, C: S, P: pick(PANTS, 21) };
}

function paint(rows, look) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = rows.length;
  const g = c.getContext('2d');
  const colors = { O: '#1b1c33', E: '#1b1c33', B: '#17182b', G: '#39e0c0', ...look };
  rows.forEach((row, y) => [...row].forEach((k, x) => {
    if (!colors[k]) return;
    g.fillStyle = colors[k];
    g.fillRect(x, y, 1, 1);
  }));
  return c;
}

const cache = new Map();
export function spritesFor(id) {
  if (cache.has(id)) return cache.get(id);
  const look = lookFor(id);
  const out = {};
  for (const dir of ['down', 'up', 'side']) {
    const head = HEAD[dir].map((r, i) => STYLES[look.style][dir]?.[i] || r);
    out[dir] = LEGS[dir === 'side' ? 'side' : 'front'].map((legs) => paint([...head, ...BODY[dir], ...legs], look));
  }
  cache.set(id, out);
  return out;
}

export function portrait(id, scale = 3) {
  const src = spritesFor(id).down[0];
  const c = document.createElement('canvas');
  c.width = 16 * scale;
  c.height = 15 * scale;
  c.className = 'portrait';
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, 16, 15, 0, 0, c.width, c.height);
  return c;
}
