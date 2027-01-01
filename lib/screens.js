import { plainLines } from './plain.js';
import { describeTool, readOutput } from './transcripts.js';

const LINES = 40, WIDE = 160, COLUMNS = 52;
const tidy = (s) => String(s ?? '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\t/g, '  ').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');
const split = (s) => tidy(s).split('\n').map((l) => l.trimEnd()).filter(Boolean);

export function screenLines(entries, most = LINES) {
  const out = [];
  const add = (kind, text) => out.push({ kind, text: text.slice(0, WIDE) });
  const block = (kind, lines, first, rest) => lines.forEach((l, i) => add(kind, `${i ? rest : first}${l}`));
  for (const e of entries.slice(-most)) {
    if (e.kind === 'you') block('you', split(e.text).slice(0, 4), '> ', '  ');
    else if (e.kind === 'text') plainLines(tidy(e.text), COLUMNS).slice(-most).forEach((l, i) => {
      const spans = [['', i ? '  ' : '⏺ '], ...l];
      out.push({ kind: 'text', text: spans.map(([, t]) => t).join(''), ...(l.some(([look]) => look) ? { spans } : {}) });
    });
    else if (e.kind === 'call') add('call', `⏺ ${e.name === 'Bash' ? `$ ${split(e.text)[0] || ''}` : describeTool(e.name, e.input)}`);
    else if (e.kind === 'result' && e.diff) {
      const lines = e.diff.files.flatMap((f) => f.hunks.flatMap((x) => x.lines)).filter((l) => /^[+-]/.test(l));
      for (const l of lines.slice(0, 8)) add(l[0] === '+' ? 'add' : 'del', `  ${tidy(l).replace(/\n/g, ' ')}`);
    } else if (e.kind === 'result') block(e.error ? 'bad' : 'result', split(e.text).slice(-4), '  ⎿ ', '    ');
  }
  return out.slice(-most);
}

export async function readScreens(ids) {
  const all = await Promise.all(ids.map(async (id) => {
    for (const bytes of [131072, 2097152]) {
      const o = await readOutput(id, { bytes }).catch(() => null);
      if (!o) return null;
      const lines = screenLines(o.entries);
      if (lines.length || !o.more) return [id, { size: o.size, lines }];
    }
    return null;
  }));
  return Object.fromEntries(all.filter((s) => s?.[1].lines.length));
}
