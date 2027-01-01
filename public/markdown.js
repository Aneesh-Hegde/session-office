const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MARK = /^(\s*)([-*+]|\d+[.)])(\s+)(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^(\s*)(`{3,}|~{3,})\s*([\w+-]*)[^`]*$/;
const LINE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const depth = (l) => /^\s*/.exec(l)[0].length;
const dedent = (l, n) => l.slice(Math.min(n, depth(l)));

export const isRule = (l) => RULE.test(l);
export const fenceOf = (l) => FENCE.exec(l);
export const closes = (l, mark) => l.trim().length >= mark.length && l.trim() === mark[0].repeat(l.trim().length);
export const isTable = (l, next = '') => l.includes('|') && next.includes('|') && LINE.test(next);
export const cellsOf = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
export const sides = (l) => cellsOf(l).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));

function inline(s) {
  const kept = [], keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  const link = (url, html) => keep(`<a href="${esc(url)}" target="_blank" rel="noreferrer">${html}</a>`);
  s = s.replace(/\u0000/g, '')
    .replace(/(?<!`)(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (_, t, c) => keep(`<code>${esc(c)}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, (_, c) => keep(esc(c)))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, url) => link(url, style(esc(t))))
    .replace(/https?:\/\/[^\s<>"'`\u0000|*]+/g, (url) => {
      const end = /[.,;:!?)\]]*$/.exec(url)[0], clean = url.slice(0, url.length - end.length);
      return link(clean, esc(clean)) + end;
    });
  s = style(esc(s)).replace(/&#60;br\s*\/?&#62;/g, '<br>').replace(/\n/g, '<br>');
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[i]);
  return s;
}

const style = (s) => s
  .replace(/\*\*\*(?=\S)([\s\S]+?)\*\*\*/g, '<strong><em>$1</em></strong>')
  .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(>])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/(^|[\s(>])_([^_\s][^_]*)_(?=$|[\s).,;:!?<])/g, '$1<em>$2</em>')
  .replace(/~~(?=\S)([\s\S]+?)~~/g, '<del>$1</del>');

const special = (l, next) => FENCE.test(l) || RULE.test(l) || /^\s*(#{1,6}\s|>)/.test(l) || MARK.test(l) || isTable(l, next);

function code(lines, lang) {
  const text = lang === 'diff' ? lines.map((l) => (/^[+-]/.test(l) ? `<span class="${l[0] === '+' ? 'plus' : 'minus'}">${esc(l)}</span>` : esc(l))).join('\n') : esc(lines.join('\n'));
  return `<pre><code>${text}</code></pre>`;
}

function listAt(lines, i) {
  const [, lead, mark] = MARK.exec(lines[i]), base = lead.length, ordered = /\d/.test(mark), items = [];
  let inside = 0, fence = null;
  for (; i < lines.length; i++) {
    const l = lines[i], m = MARK.exec(l);
    if (fence) {
      items.at(-1).push(dedent(l, inside));
      if (closes(l, fence)) fence = null;
    } else if (!l.trim()) {
      const next = lines.slice(i + 1).find((x) => x.trim());
      const more = next !== undefined && (depth(next) > base + 1 || (depth(next) >= base && !RULE.test(next) && MARK.test(next) && /\d/.test(MARK.exec(next)[2]) === ordered));
      if (!more) break;
      items.at(-1).push('');
    } else if (m && !RULE.test(l) && m[1].length <= base + 1) {
      if (/\d/.test(m[2]) !== ordered) break;
      inside = m[1].length + m[2].length + Math.min(m[3].length, 4);
      items.push([m[4]]);
      fence = fenceOf(m[4])?.[2] || null;
    } else if (depth(l) > base + 1 || (depth(l) && !special(l, lines[i + 1]))) {
      items.at(-1).push(dedent(l, inside));
      fence = fenceOf(l)?.[2] || null;
    } else break;
  }
  const body = items.map((item) => {
    let n = 0;
    while (n < item.length && item[n].trim() && !special(item[n], item[n + 1])) n++;
    const tick = /^\[([ xX])\]\s+/.exec(item[0]), text = item.slice(0, n).map((l) => l.trim()).join(' ');
    return `<li${tick ? ' class="checkable"' : ''}>${tick ? (tick[1] === ' ' ? '☐ ' : '☑ ') : ''}${inline(tick ? text.slice(tick[0].length) : text)}${blocks(item.slice(n))}</li>`;
  }).join('');
  return [ordered ? `<ol start="${parseInt(mark, 10)}">${body}</ol>` : `<ul>${body}</ul>`, i];
}

function blocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i], fence = fenceOf(l);
    if (!l.trim()) {
      i++;
    } else if (fence) {
      const inner = [];
      while (++i < lines.length && !closes(lines[i], fence[2])) inner.push(dedent(lines[i], fence[1].length));
      i++;
      out.push(code(inner, fence[3]));
    } else if (/^\s*#{1,6}\s/.test(l)) {
      out.push(`<h4>${inline(l.replace(/^\s*#+\s*/, '').replace(/\s+#+\s*$/, ''))}</h4>`);
      i++;
    } else if (RULE.test(l)) {
      out.push('<hr>');
      i++;
    } else if (/^\s*>/.test(l)) {
      const inner = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) inner.push(lines[i].replace(/^\s*> ?/, ''));
      out.push(`<blockquote>${blocks(inner)}</blockquote>`);
    } else if (isTable(l, lines[i + 1])) {
      const head = cellsOf(l), side = sides(lines[i + 1]), rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(cellsOf(lines[i]));
      const row = (tag, cells) => `<tr>${head.map((_, n) => `<${tag}${side[n] ? ` class="${side[n]}"` : ''}>${inline(cells[n] ?? '')}</${tag}>`).join('')}</tr>`;
      out.push(`<div class="scroll"><table>${row('th', head)}${rows.map((r) => row('td', r)).join('')}</table></div>`);
    } else if (MARK.test(l)) {
      const [html, next] = listAt(lines, i);
      out.push(html);
      i = next;
    } else {
      const para = [l.trim()];
      while (++i < lines.length && lines[i].trim() && !special(lines[i], lines[i + 1])) para.push(lines[i].trim());
      out.push(`<p>${inline(para.join('\n'))}</p>`);
    }
  }
  return out.join('');
}

export const markdown = (src) => blocks(src.replace(/\r/g, '').replace(/\t/g, '    ').split('\n'));
