import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ME = process.env.OFFICE_COMMAND || 'node bin/office.js';
const TOOLS = ['.local/bin', '.claude/local'].map((d) => path.join(os.homedir(), d)).concat('/opt/homebrew/bin', '/usr/local/bin');

export function readSettings(dataDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
  } catch {
    return {};
  }
}

export function places({ env = process.env, root = ROOT, user = os.homedir() } = {}) {
  const own = path.join(root, 'data'), dataDir = env.OFFICE_DATA || (fs.existsSync(own) ? own : path.join(user, '.session-office'));
  const saved = readSettings(dataDir), usual = path.join(user, 'Documents', 'code');
  return { dataDir, port: Number(env.PORT) || saved.port || 4545, home: env.OFFICE_HOME || saved.home || (fs.existsSync(usual) ? usual : user) };
}

export const withTools = (PATH = '') => [...new Set([...PATH.split(path.delimiter).filter(Boolean), ...TOOLS])].join(path.delimiter);
