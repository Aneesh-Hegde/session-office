import fs from 'node:fs/promises';
import path from 'node:path';
import { isSessionId, PROJECTS } from './transcripts.js';

export class Usage {
  constructor({ dir = PROJECTS } = {}) {
    this.dir = dir;
    this.reset(0);
  }

  reset(day) {
    this.day = day;
    this.offsets = new Map();
    this.seen = new Map();
  }

  async read(name, day) {
    const session = name.split(path.sep)[1]?.replace(/\.jsonl$/, '');
    if (!isSessionId(session)) return;
    const file = path.join(this.dir, name);
    const stat = await fs.stat(file).catch(() => null);
    if (!stat || stat.mtimeMs < day) return;
    let at = this.offsets.get(file) || 0;
    if (stat.size < at) at = 0;
    if (stat.size === at) return;
    const handle = await fs.open(file);
    let rest = Buffer.alloc(0), pos = at;
    try {
      while (pos < stat.size) {
        const buf = Buffer.alloc(Math.min(4194304, stat.size - pos));
        const { bytesRead } = await handle.read(buf, 0, buf.length, pos);
        if (!bytesRead) break;
        pos += bytesRead;
        const all = Buffer.concat([rest, buf.subarray(0, bytesRead)]);
        const end = all.lastIndexOf(10) + 1;
        rest = all.subarray(end);
        for (const line of all.toString('utf8', 0, end).split('\n')) if (line.includes('"usage"')) this.count(line, session, day);
      }
    } finally {
      await handle.close();
    }
    this.offsets.set(file, pos - rest.length);
  }

  count(line, session, day) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      return;
    }
    const u = r.message?.usage;
    if (r.type !== 'assistant' || !u || !r.message.id || !(Date.parse(r.timestamp) >= day)) return;
    this.seen.set(r.message.id, { session: this.seen.get(r.message.id)?.session || session, written: u.output_tokens || 0, read: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), cached: u.cache_read_input_tokens || 0 });
  }

  today() {
    this.running ||= this.scan().finally(() => (this.running = null));
    return this.running;
  }

  async scan() {
    const day = new Date().setHours(0, 0, 0, 0);
    if (day !== this.day) this.reset(day);
    const names = (await fs.readdir(this.dir, { recursive: true }).catch(() => [])).filter((n) => n.endsWith('.jsonl'));
    for (const n of names) await this.read(n, day);
    const by = new Map(), total = { written: 0, read: 0, cached: 0 };
    for (const { session, ...u } of this.seen.values()) {
      if (!by.has(session)) by.set(session, { id: session, written: 0, read: 0, cached: 0 });
      for (const k of Object.keys(total)) {
        by.get(session)[k] += u[k];
        total[k] += u[k];
      }
    }
    return { total, sessions: [...by.values()].sort((a, b) => b.written - a.written) };
  }
}
