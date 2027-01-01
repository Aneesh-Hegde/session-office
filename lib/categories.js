import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './office.js';

const DEFAULTS = [
  { name: 'Projects', words: ['major project', 'dead reckoning', 'hackathon'] },
  { name: 'Load tests', words: ['load ?test', 'locust', 'openapi', 'schemathesis', 'k6'] },
  { name: 'Tools', words: ['skills?\\b', 'claude', 'mcp\\b', 'plugin', 'office', 'side project'] },
  { name: 'Security', words: ['secur', 'trivy', 'cve', 'secrets?\\b', 'vault', 'iam\\b', 'vulnerab'] },
  { name: 'Incidents', words: ['[45]xx', 'rca\\b', 'latency', 'crash', 'fail', 'errors?\\b', 'sentry', 'grafana', 'alerts?\\b', 'langfuse', 'logs?\\b', 'monitor', 'bug', 'dashboard', 'metrics'] },
  { name: 'CI and PRs', words: ['prs?\\b', 'pull request', 'review', 'github', 'ci\\b', 'merge', 'pipeline', 'rebase', 'commits?\\b'] },
  { name: 'Data', words: ['db\\b', 'databases?', 'postgres', 'migrat', 'redis', 'sql', 'mongo', 'backup'] },
  { name: 'Infra', words: ['infra', 'terraform', 'eks\\b', 'kube', 'k8s', 'nat\\b', 'vpc', 'nodes?\\b', 'helm', 'argo', 'aws', 's3', 'pvc', 'deploy', 'cluster', 'gateway', 'vpn', 'docker', 'istio', 'alb\\b', 'pods?\\b', 'environments?\\b', 'namespace'] },
  { name: 'Docs', words: ['docs?\\b', 'document', 'report', 'blog', 'research', 'proposal', 'survey', 'form\\b', 'wiki', 'slides?', 'pdf', 'talk\\b', 'resume'] },
];
export const OTHER = 'Other';

export class Categories {
  constructor({ dataDir }) {
    this.file = path.join(dataDir, 'categories.json');
    this.rules = DEFAULTS;
    this.moved = {};
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (saved.rules) this.rules = saved.rules;
      this.moved = saved.moved || {};
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Could not read data/categories.json, using the built-in categories:', e.message);
      this.broken = e.code !== 'ENOENT';
    }
    this.tests = this.rules.map((r) => ({ name: r.name, test: new RegExp(`\\b(${r.words.join('|')})`, 'i') }));
  }

  of({ id, title = '', lastPrompt = '' }) {
    if (this.moved[id]) return this.moved[id];
    for (const text of [title, lastPrompt]) {
      const hit = this.tests.find((r) => r.test.test(text));
      if (hit) return hit.name;
    }
    return OTHER;
  }

  move(id, { category }) {
    const name = typeof category === 'string' ? category.trim().replace(/\s+/g, ' ').slice(0, 24) : '';
    if (!name) throw new UserError('Choose a category.');
    if (this.broken) throw new UserError('data/categories.json could not be read. Fix it, then restart the office.');
    const known = [...this.rules.map((r) => r.name), ...Object.values(this.moved), OTHER].find((n) => n.toLowerCase() === name.toLowerCase());
    this.moved[id] = known || name;
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ rules: this.rules, moved: this.moved }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}
