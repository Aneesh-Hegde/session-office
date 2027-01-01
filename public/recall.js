const sent = new Map();
const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');

export function remember(id, text) {
  if (text.trim()) sent.set(id, [...(sent.get(id) || []), { text: text.trim(), at: Date.now() }].slice(-50));
}

export function prompts(id, entries = []) {
  const said = entries.filter((e) => e.kind === 'you' || e.kind === 'command').map((e) => ({ text: e.text.trim(), at: e.at }));
  const own = (sent.get(id) || []).filter((s) => !said.some((e) => e.text === s.text && e.at > s.at - 5000));
  return [...said, ...own].sort((a, b) => a.at - b.at).map((e) => e.text).filter((t, i, all) => t && t !== all[i + 1]);
}

export const isCancel = (e) => e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c' && (MAC || !(getSelection()?.toString() || (e.target.selectionStart ?? 0) !== (e.target.selectionEnd ?? 0)));

export function createCancel({ id, box, worker, changed, stop, notice }) {
  let last = 0;
  return (e) => {
    if (!isCancel(e)) return false;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || box.readOnly || box.disabled) return true;
    const w = worker();
    if (box.value) {
      remember(id, box.value);
      box.value = '';
      changed();
    } else if (w?.waitingFor && w.waitingFor !== 'dialog open') notice('It is asking you something. Answer that first.');
    else if (w?.status !== 'busy' && w?.waitingFor !== 'dialog open') notice('Nothing is running here.');
    else if (Date.now() - last > 4000) {
      last = Date.now();
      stop();
    }
    return true;
  };
}

export function createRecall({ box, past, changed }) {
  let list = [], at = -1, draft = '', placed = -1;
  const browsing = () => at >= 0 && box.value === list[at];

  function step(by) {
    if (!browsing()) {
      if (by > 0) return;
      draft = box.value;
      list = past();
      at = list.length;
      if (draft && list[at - 1] === draft) at--;
    }
    const to = at + by;
    if (to < 0) return;
    at = to < list.length ? to : -1;
    box.value = at < 0 ? draft : list[at];
    placed = box.value.length;
    box.setSelectionRange(placed, placed);
    changed();
    box.scrollTop = box.scrollHeight;
  }

  return (e) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || box.readOnly || box.disabled) return false;
    const { value, selectionStart: from, selectionEnd: to } = box;
    if (from !== to) return false;
    if (!value || (browsing() && from === placed)) {
      e.preventDefault();
      step(by);
      return true;
    }
    const edge = by < 0 ? 0 : value.length, rest = by < 0 ? value.slice(0, from) : value.slice(from);
    setTimeout(() => {
      if (box.value !== value || box.selectionStart !== box.selectionEnd) return;
      const now = box.selectionStart;
      if (now === from || (now === edge && !rest.includes('\n'))) step(by);
    });
    return true;
  };
}
