import { cellsOf, closes, fenceOf, isRule, isTable, sides } from '../public/markdown.js';

const INLINE = /(`+)([^`]+)\1|\*\*(?=\S)(.+?)\*\*|(?<![\w*])\*([^*\s][^*]*)\*|~~(?=\S)(.+?)~~|\[([^\]]+)\]\(https?:\/\/[^\s)]+\)|\\([\\`*_{}[\]()#+\-.!|~<>])/g;
const cellsWide = (c) => (/\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60]/u.test(c) ? 2 : /\p{M}|[\u200b-\u200d\ufe0f]/u.test(c) ? 0 : 1);
const size = (chars) => chars.reduce((n, [c]) => n + cellsWide(c), 0);
const chars = (text, look = '') => [...text].map((c) => [c, look]);

function letters(text, look = '') {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    out.push(...chars(text.slice(at, m.index), look));
    at = m.index + m[0].length;
    if (m[2] !== undefined) out.push(...chars(m[2], 'code'));
    else if (m[3] !== undefined) out.push(...letters(m[3], 'bold'));
    else if (m[6] !== undefined) out.push(...letters(m[6], 'link'));
    else out.push(...(m[7] !== undefined ? chars(m[7], look) : letters(m[4] ?? m[5], look)));
  }
  return [...out, ...chars(text.slice(at), look)];
}

function spans(list) {
  const out = [];
  for (const [c, look] of list) {
    if (out.at(-1)?.[0] === look) out.at(-1)[1] += c;
    else out.push([look, c]);
  }
  return out;
}

function wrap(list, wide) {
  const lines = [];
  while (size(list) > wide) {
    let n = 0, w = 0;
    while (w + cellsWide(list[n][0]) <= wide) w += cellsWide(list[n++][0]);
    const gap = list.slice(0, n + 1).findLastIndex(([c]) => c === ' ');
    const cut = gap > 0 ? gap : Math.max(1, n);
    lines.push(list.slice(0, cut));
    list = list.slice(gap > 0 ? cut + 1 : cut);
  }
  return [...lines, list];
}

function table(rows, side, wide) {
  const all = rows.map((r, y) => rows[0].map((_, x) => letters((r[x] ?? '').replace(/<br\s*\/?>/g, ' '), y ? '' : 'bold')));
  const widths = rows[0].map((_, x) => Math.max(1, ...all.map((r) => size(r[x]))));
  const room = wide - 3 * widths.length - 1;
  while (widths.reduce((a, b) => a + b, 0) > room && Math.max(...widths) > 4) widths[widths.indexOf(Math.max(...widths))]--;
  if (widths.reduce((a, b) => a + b, 0) > room) {
    return all.slice(1).flatMap((r, y) => [...(y ? [chars('─'.repeat(wide), 'line')] : []), ...r.flatMap((c, x) => (c.length ? wrap([...all[0][x], ...chars(all[0][x].length ? ': ' : ''), ...c], wide) : []))]);
  }
  const edge = (a, b, c) => chars(a + widths.map((w) => '─'.repeat(w + 2)).join(b) + c, 'line');
  const out = [edge('┌', '┬', '┐')];
  all.forEach((r, y) => {
    if (y) out.push(edge('├', '┼', '┤'));
    const cells = r.map((c, x) => wrap(c, widths[x]));
    for (let n = 0; n < Math.max(...cells.map((c) => c.length)); n++) {
      out.push([...cells.flatMap((c, x) => {
        const text = c[n] || [], free = Math.max(0, widths[x] - size(text)), left = side[x] === 'right' ? free : side[x] === 'center' ? free >> 1 : 0;
        return [...chars('│', 'line'), ...chars(' '.repeat(left + 1)), ...text, ...chars(' '.repeat(free - left + 1))];
      }), ...chars('│', 'line')]);
    }
  });
  return [...out, edge('└', '┴', '┘')];
}

export function plainLines(text, wide) {
  const lines = text.split('\n'), out = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trimEnd(), open = !fence && fenceOf(l);
    if (fence) {
      if (closes(l, fence)) fence = null;
      else if (l) out.push(chars(l, 'code'));
    } else if (open) fence = open[2];
    else if (!l) continue;
    else if (isRule(l)) out.push(chars('─'.repeat(wide), 'line'));
    else if (/^\s*#{1,6}\s/.test(l)) out.push(...wrap(letters(l.replace(/^\s*#+\s*/, ''), 'bold'), wide));
    else if (isTable(l, lines[i + 1])) {
      const rows = [cellsOf(l)], side = sides(lines[i + 1]);
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(cellsOf(lines[i]));
      i--;
      out.push(...table(rows, side, wide));
    } else {
      const [, lead, rest] = /^(\s*(?:(?:>\s?)+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?)(.*)$/.exec(l), quote = lead.includes('>');
      const first = quote ? lead.replace(/>\s?/g, '│ ') : lead.replace(/^(\s*)[*+]/, '$1-').replace(/\[ \]/, '☐').replace(/\[[xX]\]/, '☑'), next = quote ? first : ' '.repeat(first.length);
      wrap(letters(rest), Math.max(10, wide - first.length)).forEach((x, n) => out.push([...chars(n ? next : first, quote ? 'line' : ''), ...x]));
    }
  }
  return out.map(spans);
}
