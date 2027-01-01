import { execFile } from 'node:child_process';
import path from 'node:path';

const LIST = `if application "Ghostty" is not running then return ""
set o to ""
set sep to character id 9
tell application "Ghostty"
  repeat with t in (get every terminal)
    set o to o & (id of t) & sep & (pid of t) & sep & (name of t) & linefeed
  end repeat
end tell
return o`;

const WINDOWS = `if application "Ghostty" is not running then return ""
set o to ""
set sep to character id 9
tell application "Ghostty"
  repeat with w in windows
    set wid to id of w
    repeat with b in tabs of w
      set {n, chosen} to {index, selected} of b
      set {ids, pids, titles, dirs} to {id, pid, name, working directory} of terminals of b
      repeat with i from 1 to count of ids
        set o to o & wid & sep & n & sep & chosen & sep & (item i of ids) & sep & (item i of pids) & sep & (item i of dirs) & sep & (item i of titles) & linefeed
      end repeat
    end repeat
  end repeat
end tell
return o`;

const onTab = (body) => `on run argv
  set wanted to (item 2 of argv) as integer
  tell application "Ghostty"
    set t to first terminal whose id is (item 1 of argv)
    if (pid of t) is not wanted then return "missing"
${body}
  end tell
  return "ok"
end run`;
export const TYPE = onTab(`    input text (item 3 of argv) to t
    repeat with i from 4 to (count of argv)
      delay 0.3
      if (pid of t) is not wanted then return "missing"
      input text (item i of argv) to t
      delay 0.9
    end repeat
    delay 0.4
    if (pid of t) is not wanted then return "missing"
    send key "enter" to t`);
const PRESS = onTab('    send key (item 3 of argv) to t');
const FOCUS = onTab('    focus t');
export const CLOSE = onTab('    close t');

const run = (bin, args) =>
  new Promise((resolve, reject) =>
    execFile(bin, args, { timeout: 15000 }, (err, out, stderr) => {
      if (!err) return resolve(out);
      reject(new Error(/-1743/.test(stderr) ? 'macOS blocked it. Allow this terminal to control Ghostty in System Settings, Privacy & Security, Automation.' : 'Ghostty did not respond.'));
    }),
  );

export function pickTab(tabs, { pid, name, background, otherPids = [] }) {
  const own = tabs.find((t) => t.pid === pid);
  if (own || !background) return own || null;
  const shown = tabs.filter((t) => t.title.replace(/^[^\p{L}\p{N}]+\s/u, '') === name && !otherPids.includes(t.pid));
  return shown.length === 1 ? shown[0] : null;
}

export async function listTabs() {
  return (await run('osascript', ['-e', LIST])).split('\n').filter(Boolean).map((l) => {
    const [id, pid, ...title] = l.split('\t');
    return { id, pid: Number(pid), title: title.join('\t') };
  });
}

export async function listWindows() {
  return (await run('osascript', ['-e', WINDOWS])).split('\n').filter(Boolean).map((l) => {
    const [window, index, selected, id, pid, cwd, ...title] = l.split('\t');
    return { window, index: Number(index), selected: selected === 'true', id, pid: Number(pid), cwd, title: title.join('\t') };
  });
}

export const focusById = async (id, pid) => (await run('osascript', ['-e', FOCUS, id, String(pid)])).trim();

async function act(session, script, ...args) {
  const found = pickTab(await listTabs(), session);
  if (!found) return 'missing';
  const command = await run('ps', ['-o', 'comm=', '-p', String(found.pid)]).catch(() => '');
  if (path.basename(command.trim()) !== 'claude') return 'missing';
  return (await run('osascript', ['-e', script, found.id, String(found.pid), ...args])).trim();
}

export const pressKey = (session, key) => act(session, PRESS, key);
export const closeTab = (session) => act(session, CLOSE);
export const focusTab = (session) => act(session, FOCUS);

export const clean = (text, pictures = []) => `${text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')}${pictures.length ? ' ' : ''}`;
export const typeInto = (session, text, pictures = []) => act(session, TYPE, text, ...pictures);
