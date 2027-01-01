const read = () => {
  try {
    return localStorage.notify === 'on';
  } catch {
    return false;
  }
};

export function createNotifier({ button, notice, onOpen }) {
  let on = read() && window.Notification?.permission === 'granted';
  let seen = null;
  const draw = () => {
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'Notifications on' : 'Notify me';
  };
  button.onclick = async () => {
    if (!window.Notification) return notice('This browser cannot show notifications.');
    if (!on && (await Notification.requestPermission()) !== 'granted') return notice('Notifications are blocked. Allow them for this page in your browser settings.');
    on = !on;
    try {
      localStorage.notify = on ? 'on' : 'off';
    } catch {}
    draw();
    if (on) notice('You will be told when a session needs you and the office is not in front.');
  };
  draw();

  return (workers, alerts = {}, clashes = []) => {
    const now = new Map(workers.filter((w) => w.waitingFor || w.report).map((w) => [w.waitingFor ? `${w.id}:${w.waitingFor}` : `${w.id}:${w.report.at}`, w]));
    for (const w of workers) if (alerts[w.id]) now.set(`${w.id}:${alerts[w.id].kind}`, { id: w.id, name: w.name, body: alerts[w.id].text });
    for (const c of clashes) now.set(`clash:${c.root}:${c.sessions.join()}`, { id: c.sessions[0], name: `Two sessions are changing ${c.repo}`, body: c.files[0] ? `Both changed ${c.files[0]}` : 'Check that they do not undo each other' });
    const fresh = seen ? [...now].filter(([k]) => !seen.has(k)) : [];
    seen = new Set(now.keys());
    if (!on || document.hasFocus()) return;
    for (const [, w] of fresh) {
      const n = new Notification(w.name, { body: w.body || (w.report?.reminder && w.report.text) || (w.waitingFor ? 'Needs your answer' : w.report.ok ? 'Finished' : 'Did not finish'), tag: w.id });
      n.onclick = () => {
        window.focus();
        n.close();
        onOpen(w.id);
      };
    }
  };
}
