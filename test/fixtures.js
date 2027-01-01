import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function setup({ sessions = 3, agents = [] } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'office-')));
  const cwd = path.join(root, 'work');
  const projects = path.join(root, 'projects');
  const dir = path.join(projects, cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(cwd);
  fs.mkdirSync(dir, { recursive: true });
  const titles = ['Fix login redirect', 'Upgrade Postgres', 'Trim Docker images', 'Write release notes', 'Tune cache limits', 'Audit IAM roles', 'Flaky checkout test', 'Queue backlog alert'];
  for (let i = 1; i <= sessions; i++) {
    const row = (type, content, uuid) => JSON.stringify({ type, uuid, cwd, sessionId: sid(i), timestamp: new Date().toISOString(), message: { role: type, content } });
    const file = path.join(dir, `${sid(i)}.jsonl`);
    fs.writeFileSync(file, [
      row('user', `Please ${titles[i % 8].toLowerCase()}`, 'a'),
      row('assistant', [{ type: 'tool_use', id: 't0', name: 'Bash', input: { command: 'npm test', description: 'Run the test suite' } }], 'b'),
      row('user', [{ type: 'tool_result', tool_use_id: 't0', content: 'ok 1\nok 2\nok 3\nok 4\nok 5\nok 6' }], 'r'),
      row('assistant', [{ type: 'text', text: `Answer ${i}` }], 'c'),
      JSON.stringify({ type: 'ai-title', aiTitle: `${titles[i % 8]}`, sessionId: sid(i) }),
    ].join('\n') + '\n');
    const at = Date.now() / 1000 - i * 20000;
    fs.utimesSync(file, at, at);
  }
  const agentsFile = path.join(root, 'agents.json'), calls = path.join(root, 'calls.jsonl');
  const setAgents = (list) => fs.writeFileSync(agentsFile, JSON.stringify(list.map((a, i) => ({ pid: i + 1, cwd, kind: 'interactive', startedAt: i, status: 'idle', ...a }))));
  setAgents(agents);
  Object.assign(process.env, { OFFICE_PROJECTS: projects, FAKE_AGENTS: agentsFile, FAKE_CALLS: calls });
  const append = (n, type, text, extra) => fs.appendFileSync(path.join(dir, `${sid(n)}.jsonl`), JSON.stringify({ type, uuid: String(Math.random()), cwd, timestamp: new Date(Date.now() + 5).toISOString(), message: { role: type, content: [{ type: 'text', text }] } }) + '\n' + (extra ? JSON.stringify(extra) + '\n' : ''));
  const use = (n, id, name, input) => fs.appendFileSync(path.join(dir, `${sid(n)}.jsonl`), JSON.stringify({ type: 'assistant', uuid: id, cwd, timestamp: new Date().toISOString(), message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } }) + '\n');
  const row = (n, type, uuid, content, extra) => fs.appendFileSync(path.join(dir, `${sid(n)}.jsonl`), JSON.stringify({ type, uuid, cwd, timestamp: new Date().toISOString(), message: { role: type, content }, ...extra }) + '\n');
  return { row, use, append, root, cwd, projects, setAgents, calls: () => fs.readFileSync(calls, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}
