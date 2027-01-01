const CHORDS = [[57, 60, 64, 67], [50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64]];
const BEAT = 60 / 74;
export const STATIONS = { lofi: 'Lo-fi beats', rain: 'Rain on the window', hum: 'Deep focus hum' };
const freq = (n) => 440 * 2 ** ((n - 69) / 12);

export function createRadio(onChange) {
  let ctx, out, noise, timer, playing = null, stops = [], volume = 0.5;
  try {
    volume = Number(localStorage.volume ?? 0.5);
  } catch {}

  function setup() {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function tone(bus, type, f, at, length, level, soft = 0.02) {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    a.gain.setValueAtTime(0, at);
    a.gain.linearRampToValueAtTime(level, at + soft);
    a.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(a).connect(bus);
    o.start(at);
    o.stop(at + length + 0.05);
    return o;
  }

  function hiss(bus, type, f, level, at, length) {
    const s = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), a = ctx.createGain();
    s.buffer = noise;
    filter.type = type;
    filter.frequency.value = f;
    a.gain.value = level;
    s.connect(filter).connect(a).connect(bus);
    if (length) {
      a.gain.setValueAtTime(level, at);
      a.gain.exponentialRampToValueAtTime(0.0001, at + length);
      s.start(at, Math.random() * 3);
      s.stop(at + length);
    } else {
      s.loop = true;
      s.start();
      stops.push(s);
    }
    return a;
  }

  function lofi(bus) {
    const warm = ctx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 1100;
    warm.connect(bus);
    hiss(bus, 'bandpass', 3200, 0.006);
    let beat = 0, next = ctx.currentTime + 0.1;
    const plan = () => {
      while (next < ctx.currentTime + 2.5) {
        const chord = CHORDS[Math.floor(beat / 4) % 4], b = beat % 4;
        if (b === 0) {
          for (const n of chord) tone(warm, 'triangle', freq(n), next + Math.random() * 0.03, BEAT * 4, 0.11, 0.08);
          tone(warm, 'sine', freq(chord[0] - 12), next, BEAT * 3, 0.26);
        }
        if (b === 0 || b === 2) {
          const kick = tone(bus, 'sine', 110, next, 0.28, 0.42, 0.004);
          kick.frequency.setValueAtTime(110, next);
          kick.frequency.exponentialRampToValueAtTime(42, next + 0.16);
        } else hiss(bus, 'bandpass', 1700, 0.16, next, 0.16);
        for (const off of [0, 0.56]) hiss(bus, 'highpass', 7500, 0.045, next + off * BEAT, 0.05);
        if (Math.random() < 0.45) tone(warm, 'sine', freq(chord[Math.floor(Math.random() * 4)] + 12), next + 0.56 * BEAT, 1.1, 0.12);
        beat++;
        next += BEAT;
      }
    };
    plan();
    timer = setInterval(plan, 400);
  }

  function rain(bus) {
    hiss(bus, 'lowpass', 900, 0.22);
    hiss(bus, 'highpass', 5000, 0.035);
    let next = ctx.currentTime;
    const plan = () => {
      while (next < ctx.currentTime + 2.5) {
        hiss(bus, 'bandpass', 1800 + Math.random() * 3500, 0.05 + Math.random() * 0.12, next, 0.03);
        next += 0.03 + Math.random() * 0.16;
      }
    };
    plan();
    timer = setInterval(plan, 400);
  }

  function hum(bus) {
    for (const [f, level] of [[73.4, 0.2], [110.3, 0.13], [146.5, 0.09], [220.6, 0.035]]) {
      const o = ctx.createOscillator(), a = ctx.createGain(), slow = ctx.createOscillator(), depth = ctx.createGain();
      o.frequency.value = f;
      a.gain.value = level;
      slow.frequency.value = 0.04 + Math.random() * 0.06;
      depth.gain.value = level * 0.5;
      slow.connect(depth).connect(a.gain);
      o.connect(a).connect(bus);
      o.start();
      slow.start();
      stops.push(o, slow);
    }
    hiss(bus, 'lowpass', 300, 0.12);
  }

  let bus;
  function silence() {
    clearInterval(timer);
    if (!bus) return;
    const old = bus, end = ctx.currentTime + 0.4;
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    for (const s of stops) s.stop(end);
    stops = [];
    setTimeout(() => old.disconnect(), 500);
    bus = null;
  }

  const radio = {
    playing: () => playing,
    volume: () => volume,
    level(v) {
      volume = v;
      if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
      try {
        localStorage.volume = v;
      } catch {}
    },
    play(station) {
      if (!ctx) setup();
      ctx.resume();
      silence();
      bus = ctx.createGain();
      bus.connect(out);
      ({ lofi, rain, hum })[station](bus);
      playing = station;
      try {
        localStorage.station = station;
      } catch {}
      onChange();
    },
    stop() {
      silence();
      playing = null;
      onChange();
    },
    toggle() {
      if (playing) return radio.stop();
      let last;
      try {
        last = localStorage.station;
      } catch {}
      radio.play(STATIONS[last] ? last : 'lofi');
    },
  };
  return radio;
}
