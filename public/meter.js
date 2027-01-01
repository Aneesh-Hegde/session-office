import { api } from './ui.js';

const EVERY = 20000;

export function createMeter() {
  const meter = { total: null, rate: 0, turn: 0 };
  let last = null, asking = false;
  async function read() {
    if (asking || document.hidden) return;
    asking = true;
    try {
      const { total } = await api('usage'), now = { at: Date.now(), written: total.written };
      if (last) meter.rate = Math.max(0, ((now.written - last.written) / (now.at - last.at)) * 1000);
      last = now;
      meter.total = now.written;
    } catch {
      meter.rate = 0;
    }
    asking = false;
  }
  setTimeout(read, 1500);
  setInterval(read, EVERY);
  meter.spin = (dt) => (meter.turn = (meter.turn + dt * (meter.rate > 0 ? Math.min(2.5, 0.15 + meter.rate / 120) : 0)) % 1);
  return meter;
}
