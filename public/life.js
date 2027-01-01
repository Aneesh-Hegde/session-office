const short = (s, n = 140) => {
  const one = String(s || '').replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one;
};

const outcome = (r) => (r.reminder ? ['is back, as you asked', 'ask'] : r.needsInput ? ['has a question', 'ask'] : r.ok ? ['finished', 'good'] : ['got stuck', 'bad']);

export const laneOf = (t) => (t.status === 'done' ? 'done' : t.status === 'doing' || t.mine || t.answered || t.failed ? 'given' : 'todo');

export function changes(before, workers, oldAlerts = {}, alerts = {}) {
  const out = [];
  const now = new Set(workers.map((w) => w.id));
  for (const w of workers) {
    const old = before.get(w.id);
    if (!old) out.push({ id: w.id, name: w.name, text: 'walked in', tone: 'plain' });
    if (w.report && w.report.at !== old?.report?.at) {
      const [text, tone] = outcome(w.report);
      out.push({ id: w.id, name: w.name, text, tone });
    } else if (w.waitingFor && !old?.waitingFor) out.push({ id: w.id, name: w.name, text: 'needs your answer', tone: 'ask' });
    else if (old && w.status === 'busy' && old.status !== 'busy') out.push({ id: w.id, name: w.name, text: 'started working', tone: 'busy' });
    if (alerts[w.id] && alerts[w.id].text !== oldAlerts[w.id]?.text) out.push({ id: w.id, name: w.name, text: short(alerts[w.id].text, 60), tone: 'bad' });
  }
  for (const [id, w] of before) if (!now.has(id)) out.push({ id, name: w.name, text: 'left the floor', tone: 'plain' });
  return out;
}

export function fromLog(log, now = Date.now()) {
  return log.filter((r) => now - r.at < 86400000).sort((a, b) => b.at - a.at).slice(0, 12).map((r) => {
    const [text, tone] = outcome(r);
    return { id: r.sessionId, name: r.name, text, tone, at: r.at };
  });
}

export function syncList(workers, log, alerts = {}, now = Date.now(), most = 12) {
  const last = new Map();
  for (const r of log) if (!last.has(r.sessionId) || last.get(r.sessionId).at < r.at) last.set(r.sessionId, r);
  const all = [];
  for (const w of workers) {
    const r = last.get(w.id);
    const task = short(w.report?.task || r?.task);
    const add = (rank, says, tone) => all.push({ id: w.id, name: w.name, says, tone, rank, task: short(w.task || w.report?.task || r?.task, 400), answer: String(w.report?.text || r?.text || '').slice(0, 4000), fresh: !!w.report || rank === 5 });
    if (w.waitingFor) add(0, 'I need your answer before I can go on.', 'ask');
    else if (w.report) add(1, w.report.reminder ? short(w.report.text) || 'You asked me to come back.' : `${w.report.needsInput ? 'I have a question about' : w.report.ok ? 'Finished' : 'I got stuck on'}: ${task || 'my last task'}`, outcome(w.report)[1]);
    else if (alerts[w.id]) add(2, short(alerts[w.id].text), 'bad');
    else if (w.status === 'waiting') add(3, 'I am waiting for an answer from you.', 'ask');
    else if (w.status === 'busy') add(4, `Working: ${short(w.activity) || 'on my task'}`, 'busy');
    else if (r && now - r.at < 86400000) add(5, `${r.ok ? 'Finished' : 'Stopped on'}: ${task || 'my last task'}. Free now.`, r.ok ? 'good' : 'plain');
  }
  all.sort((a, b) => a.rank - b.rank);
  return { list: all.slice(0, most), more: Math.max(0, all.length - most) };
}

const HOUR = 3600000;
export const clutterOf = (since, now = Date.now()) => (since ? [4 * HOUR, 24 * HOUR, 72 * HOUR, 168 * HOUR].filter((h) => now - since >= h).length : 0);

export function longestWait(workers, since = new Map()) {
  const all = workers.filter((w) => w.report || w.waitingFor).map((w) => ({ id: w.id, name: w.name, at: Math.min(w.report?.at || Infinity, since.get(w.id) || Infinity) }));
  return all.sort((a, b) => a.at - b.at)[0] || null;
}

export function compact(n) {
  if (n < 1000) return String(Math.round(n));
  const [size, unit] = n < 999500 ? [n / 1000, 'k'] : [n / 1000000, 'M'];
  return `${size < 9.95 ? size.toFixed(1).replace(/\.0$/, '') : Math.round(size)}${unit}`;
}
