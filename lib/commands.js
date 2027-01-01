import { spawn } from 'node:child_process';
import readline from 'node:readline';

const KEEP = 10 * 60000;
const ASK = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config'];
const IN_TAB = [
  ['help', 'Show help'], ['status', 'Show version, model, account and connections'], ['permissions', 'See and change what is allowed'], ['memory', 'Open the memory files'], ['plugin', 'Manage plugins'],
  ['resume', 'Switch to an older conversation'], ['rewind', 'Go back to an earlier point'], ['hooks', 'See the hooks'], ['export', 'Save the conversation'], ['diff', 'See the changes'], ['tasks', 'See background work'],
];
const PHONE = new Set(['compact', 'context', 'recap']);
export const helpers = new Set();

export const commandIn = (text) => /^\/([\w:.-]+)(?=\s|$)/.exec(text)?.[1] || null;

export function choicesIn(hint, models = []) {
  if (/^<model>$/.test(hint)) return models;
  const list = /^[<[]((?:[\w-]+\|)+[\w-]+)(?: \[on\|off\])?[>\]]$/.exec(hint)?.[1];
  return list ? list.split('|').map((value) => ({ value, text: '' })) : [];
}

export function tidy({ commands = [], models = [] }) {
  const picks = models.map((m) => ({ value: m.value, text: m.displayName || '' }));
  const list = commands.filter((c) => /^[\w:.-]+$/.test(c.name) && !/^(__|workflow-launch)/.test(c.name)).map((c) => {
    const hint = c.argumentHint || '';
    return { name: c.name, aliases: c.aliases || [], text: String(c.description || '').replace(c.descriptionEnding || '', '').slice(0, 300), hint: hint.length > 60 ? `${hint.slice(0, 60)}…` : hint, builtin: !!c.builtin, choices: choicesIn(hint, picks) };
  });
  const known = new Set(list.flatMap((c) => [c.name, ...c.aliases]));
  return [...list, ...IN_TAB.filter(([name]) => !known.has(name)).map(([name, text]) => ({ name, aliases: [], text, hint: '', builtin: true, tab: true, choices: [] }))];
}

function ask(bin, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ASK, { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
    helpers.add(child.pid);
    const end = (act, value) => {
      clearTimeout(timer);
      act(value);
      child.kill();
    };
    const timer = setTimeout(() => end(reject, new Error('Claude Code did not list its commands.')), 15000);
    child.on('error', (e) => end(reject, e));
    child.on('close', () => {
      setTimeout(() => helpers.delete(child.pid), 15000).unref();
      end(reject, new Error('Claude Code did not list its commands.'));
    });
    child.stdin.on('error', () => {});
    child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'commands', request: { subtype: 'initialize' } })}\n`);
    readline.createInterface({ input: child.stdout }).on('line', (l) => {
      let m;
      try {
        m = JSON.parse(l);
      } catch {
        return;
      }
      if (m.type !== 'control_response') return;
      if (m.response?.response?.commands) end(resolve, tidy(m.response.response));
      else end(reject, new Error('Claude Code did not list its commands.'));
    });
  });
}

export class Commands {
  constructor({ bin, env, now = Date.now }) {
    Object.assign(this, { bin, env, now, kept: new Map() });
  }

  in(cwd) {
    const had = this.kept.get(cwd);
    if (had && this.now() - had.at < KEEP) return had.list;
    const list = ask(this.bin, cwd, this.env());
    this.kept.set(cwd, { at: this.now(), list });
    list.catch(() => this.kept.get(cwd)?.list === list && this.kept.delete(cwd));
    return list;
  }

  async fromPhone(cwd, name) {
    const c = (await this.in(cwd).catch(() => [])).find((x) => x.name === name);
    return !!c && (!c.builtin || PHONE.has(name));
  }
}
