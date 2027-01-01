import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withTools } from './places.js';

export function systemOf(platform = process.platform, release = os.release()) {
  if (platform === 'darwin') return 'mac';
  if (platform === 'linux') return /microsoft/i.test(release) ? 'wsl' : 'linux';
  return platform === 'win32' ? 'windows' : 'other';
}
export const SYSTEM = systemOf();
export const NAMES = { mac: 'a Mac', linux: 'Linux', wsl: 'Linux inside Windows (WSL)', windows: 'Windows', other: 'an unknown system' };

export const has = (name) => withTools(process.env.PATH).split(path.delimiter).some((d) => path.isAbsolute(d) && fs.existsSync(path.join(d, name)));

const PACKAGES = [['apt-get', 'sudo apt-get install -y'], ['dnf', 'sudo dnf install -y'], ['pacman', 'sudo pacman -S --needed'], ['zypper', 'sudo zypper install -y'], ['apk', 'sudo apk add'], ['brew', 'brew install']];
const OTHER = { gh: { pacman: 'github-cli', apk: 'github-cli' } };
export function install(what, { system = SYSTEM, found = has } = {}) {
  const [tool, command] = system === 'mac' ? ['brew', 'brew install'] : PACKAGES.find(([t]) => found(t)) || [];
  return command ? `${command} ${OTHER[what]?.[tool] || what}` : `Install ${what} with your system's package manager`;
}

export function opener({ system = SYSTEM, found = has } = {}) {
  if (system === 'mac') return '/usr/bin/open';
  return ['wslview', 'xdg-open'].slice(system === 'wsl' ? 0 : 1).find(found) || null;
}

export function awakeCommand(pid, { system = SYSTEM, found = has } = {}) {
  if (system === 'mac') return ['/usr/bin/caffeinate', '-s', '-w', String(pid)];
  if (system === 'linux' && found('systemd-inhibit')) return ['systemd-inhibit', '--what=sleep:idle', '--who=Pretend To Work Inc.', '--why=Your phone is using the office', 'tail', `--pid=${pid}`, '-f', '/dev/null'];
  return null;
}

export function jobCommand(job, { system = SYSTEM } = {}) {
  return system === 'mac' ? ['launchctl', 'kickstart', `gui/${os.userInfo().uid}/${job}`] : ['systemctl', '--user', 'start', '--no-block', job];
}
