import { h } from './ui.js';

const TOKENS = /(\/\/.*|\/\*.*?\*\/|(?<=^|\s)#(?![\w-]*[;{]).*)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(\d[\w.]*)\b|\b(const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|def|elif|except|raise|with|as|lambda|pass|yield|fn|func|pub|struct|enum|interface|type|public|private|static|void|and|or|not|is|then|fi|done|esac|local)\b|\b(true|false|null|undefined|None|True|False|nil)\b|([A-Za-z_$][\w$]*)(?=\()/g;
const KINDS = [null, 'c', 's', 'n', 'k', 'n', 'f'];
const LONG = 600;
const PLAIN = /\.(md|txt|csv|log|svg)$/i;

export function paint(text, plain) {
  if (plain || text.length > LONG) return [{ text }];
  const out = [];
  let at = 0;
  for (const m of text.matchAll(TOKENS)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: m[0], kind: KINDS[m.slice(1).findIndex((x) => x !== undefined) + 1] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

export function changedPart(a, b) {
  let from = 0, tail = 0;
  const most = Math.min(a.length, b.length);
  while (from < most && a[from] === b[from]) from++;
  while (tail < most - from && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  if ((from + tail) * 3 < Math.max(a.length, b.length)) return null;
  return { a: [from, a.length - tail], b: [from, b.length - tail] };
}

export function rowsOf(hunks) {
  const rows = [];
  hunks.forEach((hunk, n) => {
    if (n) rows.push({ kind: 'gap' });
    let old = hunk.oldStart, now = hunk.newStart, dels = [], adds = [];
    const pair = () => {
      if (dels.length === adds.length) dels.forEach((d, i) => {
        const part = changedPart(d.text, adds[i].text);
        if (part) [d.mark, adds[i].mark] = [part.a, part.b];
      });
      dels = [];
      adds = [];
    };
    for (const line of hunk.lines) {
      const text = line.slice(1);
      if (line[0] === '\\') continue;
      if (line[0] === '-') {
        if (adds.length) pair();
        rows.push({ kind: 'del', n: old++, text });
        dels.push(rows.at(-1));
      } else if (line[0] === '+') {
        rows.push({ kind: 'add', n: now++, text });
        adds.push(rows.at(-1));
      } else {
        pair();
        rows.push({ kind: 'same', n: now, text });
        old++;
        now++;
      }
    }
    pair();
  });
  return rows;
}

export function parseHunks(text) {
  const hunks = [];
  for (const line of text.split('\n')) {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (m) hunks.push({ oldStart: Number(m[1]), newStart: Number(m[2]), lines: [] });
    else if (/^[ +\-\\]/.test(line)) {
      if (!hunks.length) hunks.push({ oldStart: 1, newStart: 1, lines: [] });
      hunks.at(-1).lines.push(line);
    }
  }
  return hunks;
}

function code(r, plain) {
  const span = (t, mark) => (t.kind || mark ? h('span', { class: [t.kind && `t-${t.kind}`, mark && 'mark'].filter(Boolean).join(' ') }, t.text) : t.text);
  if (!r.mark || r.mark[0] === r.mark[1]) return paint(r.text, plain).map((t) => span(t));
  const out = [], [from, to] = r.mark;
  let at = 0;
  for (const t of paint(r.text, plain)) {
    for (const [a, b, mark] of [[0, from, false], [from, to, true], [to, Infinity, false]]) {
      const x = Math.max(a, at), y = Math.min(b, at + t.text.length);
      if (y > x) out.push(span({ ...t, text: r.text.slice(x, y) }, mark));
    }
    at += t.text.length;
  }
  return out;
}

export function diffTable(hunks, file = '') {
  const plain = PLAIN.test(file), rows = rowsOf(hunks);
  const wide = String(Math.max(1, ...rows.map((r) => r.n || 0))).length;
  return h('div', { class: 'patch', style: `--n:${wide}ch` }, rows.map((r) => (r.kind === 'gap' ? h('div', { class: 'gap' }, '...') : h('div', { class: r.kind }, h('i', {}, r.n), h('b', {}, { add: '+', del: '-', same: ' ' }[r.kind]), h('code', {}, code(r, plain))))));
}

export function patches({ files, more = 0 }, short) {
  const out = files.map((f) => {
    const lines = f.hunks.flatMap((x) => x.lines), count = (s) => lines.filter((l) => l[0] === s).length;
    return h('div', { class: 'changed' }, h('p', {}, f.gone ? 'Deleted ' : f.isNew ? 'Created ' : 'Updated ', h('strong', {}, short(f.path)), h('span', { class: 'plus' }, ` +${count('+')}`), h('span', { class: 'minus' }, ` -${count('-')}`)), f.hunks.length ? diffTable(f.hunks, f.path) : '', f.cut && h('p', { class: 'cut' }, 'The rest of this change is too long to show.'));
  });
  if (more) out.push(h('p', { class: 'cut' }, `… and ${more} more file${more === 1 ? '' : 's'}`));
  return out;
}
