import { execFile } from 'node:child_process';
import path from 'node:path';
import { UserError } from './office.js';
import { SYSTEM } from './system.js';
import { focusById, listWindows, pickTab } from './terminal.js';

const run = (bin, args, timeout = 12000) => new Promise((resolve, reject) => execFile(bin, args, { timeout }, (err, out, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(out))));

export function matchTabs(tabs, workers) {
  const otherPids = workers.filter((w) => w.pid && w.source !== 'background').map((w) => w.pid);
  const owner = new Map();
  for (const w of workers) {
    const tab = w.pid && pickTab(tabs, { pid: w.pid, name: w.name, background: w.source === 'background', otherPids });
    if (tab) owner.set(tab.id, w.id);
  }
  return tabs.map((t) => ({ ...t, sessionId: owner.get(t.id) || null }));
}

const PAGE = (action) => `(() => {
  const q = (s) => document.querySelector(s);
  const media = [...document.querySelectorAll('video, audio')].find((m) => m.duration);
  const button = q('[data-testid=control-button-playpause]');
  const click = (...all) => all.map(q).find(Boolean)?.click();
  const action = '${action}';
  if (action === 'toggle') button ? button.click() : media && (media.paused ? media.play() : media.pause());
  if (action === 'next') click('[data-testid=control-button-skip-forward]', 'ytmusic-player-bar .next-button', '.ytp-next-button');
  if (action === 'previous') click('[data-testid=control-button-skip-back]', 'ytmusic-player-bar .previous-button', '.ytp-prev-button');
  const m = navigator.mediaSession?.metadata;
  return JSON.stringify({ playing: media ? !media.paused : navigator.mediaSession?.playbackState === 'playing' || /pause/i.test(button?.ariaLabel || ''), song: m?.title || '', artist: m?.artist || '' });
})()`;

const BRAVE = `function run([wanted, action, look]) {
  const app = Application('Brave Browser');
  if (!app.running()) return JSON.stringify({ open: false, tabs: [] });
  const sites = [['https://open.spotify.com/', 'Spotify'], ['https://music.youtube.com/', 'YouTube Music'], ['https://www.youtube.com/watch', 'YouTube']];
  const tabs = [];
  let scripting = true;
  for (const w of app.windows()) {
    const urls = w.tabs.url();
    urls.forEach((url, i) => {
      const site = sites.find(([start]) => url.startsWith(start));
      if (!site) return;
      const tab = w.tabs[i];
      const t = { id: String(tab.id()), site: site[1], title: tab.title() };
      try {
        Object.assign(t, JSON.parse(tab.execute({ javascript: t.id === wanted ? action : look })));
      } catch (e) {
        scripting = false;
      }
      tabs.push(t);
    });
  }
  return JSON.stringify({ open: true, scripting, tabs });
}`;

export async function music({ id = '', action = 'look' } = {}) {
  if (!['look', 'toggle', 'next', 'previous'].includes(action) || !/^\d*$/.test(id)) throw new UserError('Unknown music control.');
  if (SYSTEM !== 'mac') return { open: false, unsupported: true, tabs: [] };
  try {
    return JSON.parse(await run('osascript', ['-l', 'JavaScript', '-e', BRAVE, id, PAGE(action), PAGE('look')]));
  } catch (e) {
    if (/-1743/.test(e.stderr)) return { open: true, blocked: true, tabs: [] };
    if (/-2700|can't be found|-10814/.test(e.stderr) && !e.killed) return { open: false, tabs: [] };
    return { open: true, silent: true, tabs: [] };
  }
}

export async function tabs(workers) {
  let list;
  try {
    list = await listWindows(workers.map((w) => w.pid).filter(Boolean));
  } catch (e) {
    throw new UserError(e.message);
  }
  const names = new Map();
  const unnamed = list.filter((t) => t.program === undefined && t.pid);
  if (unnamed.length) {
    const out = await run('ps', ['-o', 'pid=,comm=', '-p', unnamed.map((t) => t.pid).join(',')]).catch(() => '');
    for (const l of out.split('\n')) {
      const m = /^\s*(\d+)\s+(.+)$/.exec(l);
      if (m) names.set(Number(m[1]), path.basename(m[2]).replace(/^-/, ''));
    }
  }
  return matchTabs(list, workers).map((t) => ({ ...t, program: t.program ?? names.get(t.pid) ?? '' }));
}

export async function showTab(id, pid) {
  if (!/^([0-9A-F-]{36}|tmux-\d+-\d+)$/i.test(id) || !Number.isInteger(pid)) throw new UserError('That tab could not be found.');
  const answer = await focusById(id, pid).catch((e) => {
    throw new UserError(e.message);
  });
  if (answer !== 'ok') throw new UserError('That tab was closed or is running something else now.');
}
