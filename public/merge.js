const quote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

export const firstBranch = (r, title) => (r.branch && r.branch !== r.base ? r.branch : `feat/${slug(title) || 'update'}`);
export const firstMessage = (title) => `feat: ${String(title || 'update').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toLowerCase()).slice(0, 60)}`;

export function mergeCommands(r, files, branch, message) {
  const own = r.branch && r.branch !== r.base && branch === r.branch;
  const about = `Changes ${files.length} file${files.length === 1 ? '' : 's'}: ${files.slice(0, 8).join(', ')}${files.length > 8 ? ' and more' : ''}.`;
  const create = `gh pr create --title ${quote(message)} --body ${quote(about)}`;
  return [
    `cd ${quote(r.root)}`,
    !own && `git checkout -b ${quote(branch)}`,
    `git add -- ${files.map(quote).join(' ')}`,
    `git commit -S -m ${quote(message)}`,
    `git push -u origin ${quote(branch)}`,
    own ? `[ -n "$(gh pr list --head ${quote(branch)} --json url --jq '.[].url')" ] || ${create}` : create,
    `gh pr merge ${quote(branch)} --merge --delete-branch`,
    `git checkout ${quote(r.base)} && git pull`,
  ].filter(Boolean).join('\n');
}

export function leaders(workers, usage, log, by = 'written', now = new Date()) {
  const start = new Date(now).setHours(0, 0, 0, 0), written = new Map((usage?.sessions || []).map((s) => [s.id, s.written])), done = new Map();
  for (const r of log) if (r.ok && !r.reminder && r.at >= start) done.set(r.sessionId, (done.get(r.sessionId) || 0) + 1);
  const other = by === 'written' ? 'done' : 'written';
  return workers.map((w) => ({ id: w.id, name: w.name, written: written.get(w.id) || 0, done: done.get(w.id) || 0 })).filter((w) => w.written || w.done).sort((a, b) => b[by] - a[by] || b[other] - a[other] || a.name.localeCompare(b.name));
}
