export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

export async function api(path, data) {
  let res;
  try {
    res = await fetch(`/api/${path}`, data && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  } catch {
    throw new Error('Could not reach the office server. Start it with /office in Claude Code, or npm start.');
  }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}

export function ago(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function dayOf(ms) {
  const d = new Date(ms), now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' });
}

export const folder = (cwd) => (cwd || '').split('/').pop() || cwd;

export function duration(ms) {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function dialog(label, ...kids) {
  const back = document.activeElement;
  const d = h('dialog', { 'aria-label': label, onclose: () => {
    d.remove();
    if (document.activeElement === document.body) back?.focus?.();
  }, onclick: (e) => {
    if (e.target === d) d.close();
  } }, ...kids);
  document.body.append(d);
  d.showModal();
  return d;
}
