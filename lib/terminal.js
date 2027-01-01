import * as ghostty from './ghostty.js';
import { SYSTEM } from './system.js';
import * as tmux from './tmux.js';

export { pickTab } from './ghostty.js';
const mac = SYSTEM === 'mac';

async function inTab(session, onPane, onGhostty) {
  const pane = session.pid && (await tmux.findPane(session.pid));
  if (pane) return onPane(pane);
  return mac ? onGhostty() : 'missing';
}

async function showPane(p) {
  const client = await tmux.bringForward(p);
  if (!mac) return 'ok';
  const tab = (await ghostty.listTabs().catch(() => [])).find((t) => t.pid === client);
  if (tab) await ghostty.focusById(tab.id, tab.pid);
  return 'ok';
}

export const typeInto = (session, text, pictures = []) => {
  const safe = ghostty.clean(text, pictures);
  return inTab(session, (p) => tmux.typeIn(p, safe, pictures), () => ghostty.typeInto(session, safe, pictures));
};
export const pressKey = (session, key) => inTab(session, (p) => tmux.press(p, key), () => ghostty.pressKey(session, key));
export const closeTab = (session) => inTab(session, tmux.close, () => ghostty.closeTab(session));
export const focusTab = (session) => inTab(session, showPane, () => ghostty.focusTab(session));

export async function listWindows(pids) {
  const panes = (await tmux.listPanes(pids)).map(({ id, window, index, selected, pid, cwd, title, program }) => ({ id, window, label: window, index, selected, pid, cwd, title, program }));
  if (!mac) return panes;
  try {
    return [...(await ghostty.listWindows()), ...panes];
  } catch (e) {
    if (panes.length) return panes;
    throw e;
  }
}

export async function focusById(id, pid) {
  if (!id.startsWith('tmux-')) return mac ? ghostty.focusById(id, pid) : 'missing';
  const pane = (await tmux.listPanes([pid])).find((p) => p.id === id);
  return pane?.pid === pid ? showPane(pane) : 'missing';
}
