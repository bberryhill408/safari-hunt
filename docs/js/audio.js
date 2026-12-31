// Short synthesized field sounds run through separate effects and environment buses.
let ac, out, fx, air, eng, noiseBuf, wind, rain, road;
let levels = { volume: 0.8, ambience: 0.7, effects: 1 };
export function mix(settings) {
  levels = settings;
  if (!ac) return;
  out.gain.setTargetAtTime(levels.volume, ac.currentTime, 0.04);
  fx.gain.setTargetAtTime(levels.effects, ac.currentTime, 0.04);
  air.gain.setTargetAtTime(levels.ambience, ac.currentTime, 0.04);
}
function loop(type, freq, Q, output) {
  const n = ac.createBufferSource(),
    f = ac.createBiquadFilter(),
    g = ac.createGain();
  n.buffer = noiseBuf;
  n.loop = true;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  g.gain.value = 0;
  n.connect(f).connect(g).connect(output);
  n.start(0, Math.random());
  return { f, g: g.gain };
}
export function unlock() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain();
      fx = ac.createGain();
      air = ac.createGain();
      const limiter = ac.createDynamicsCompressor();
      out.connect(limiter).connect(ac.destination);
      fx.connect(out);
      air.connect(out);
      mix(levels);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      wind = loop('bandpass', 460, 0.7, air);
      rain = loop('highpass', 3100, 0.45, air);
      road = loop('bandpass', 850, 0.52, fx);
      const f = ac.createBiquadFilter(),
        g = ac.createGain();
      g.gain.value = 0;
      f.type = 'lowpass';
      f.frequency.value = 150;
      f.connect(g).connect(fx);
      const cylinders = [0.5, 1, 1.01, 2.01].map((r, i) => {
        const o = ac.createOscillator(),
          v = ac.createGain();
        o.type = i === 0 ? 'triangle' : 'sawtooth';
        v.gain.value = [0.42, 0.3, 0.15, 0.09][i];
        o.connect(v).connect(f);
        o.start();
        return { r, freq: o.frequency };
      });
      eng = { cylinders, f, g: g.gain };
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
  } catch {
    ac = null;
  }
}
export function suspend(paused) {
  if (ac) (paused ? ac.suspend() : ac.resume()).catch(() => {});
}
let chirp = 3;
export function soundscape(dt, on, car, sky, distToWater) {
  if (!ac || !eng) return;
  const t = ac.currentTime,
    speed = Math.abs(car.v),
    load = car.load || 0;
  const rpm = 27 + Math.min(speed, 24) * 1.72 + (speed % 7) * 3 + load * 20;
  for (const { r, freq } of eng.cylinders) freq.setTargetAtTime(rpm * r, t, 0.07);
  eng.f.frequency.setTargetAtTime(130 + rpm * 1.6 + load * 360, t, 0.08);
  eng.g.setTargetAtTime(on ? 0.15 + load * 0.22 + speed * 0.005 : 0, t, 0.12);
  road.f.frequency.setTargetAtTime(car.surface === 'water' ? 2200 : car.slip > 0.4 ? 1450 : 620, t, 0.12);
  road.g.setTargetAtTime(on && car.grounded ? Math.min(0.15, speed * 0.003 + car.slip * 0.1) : 0, t, 0.1);
  wind.g.setTargetAtTime(0.022 + sky.wind * 0.09 + Math.max(0, 22 - distToWater) * 0.003, t, 0.45);
  rain.g.setTargetAtTime(sky.rain * 0.045, t, 0.35);
  if ((chirp -= dt) < 0) {
    chirp = 4 + Math.random() * 11;
    const pitch = sky.phase === 'night' ? 4100 : 1900 + Math.random() * 800;
    const stereo = ac.createStereoPanner?.();
    if (stereo) {
      stereo.pan.value = Math.random() * 2 - 1;
      stereo.connect(air);
    }
    for (let i = 0; i < 3; i++)
      tone('sine', pitch - i * 130, pitch + 420 - i * 200, 0.094, 0.016, i * 0.17, stereo || air);
  }
}
function burst(len, from, to, vol, type = 'lowpass', q = 0.7, delay = 0) {
  if (!ac) return;
  const s = ac.createBufferSource(),
    f = ac.createBiquadFilter(),
    g = ac.createGain(),
    t = ac.currentTime + delay;
  s.buffer = noiseBuf;
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(fx);
  s.start(t, Math.random());
  s.stop(t + len);
}
function tone(type, a, b, len, vol, delay = 0, bus = fx) {
  if (!ac) return;
  const o = ac.createOscillator(),
    g = ac.createGain(),
    t = ac.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(a, t);
  o.frequency.exponentialRampToValueAtTime(b, t + len);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.05, len / 4));
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + len);
}
export const sfx = {
  step(wet, soft) {
    burst(wet ? 0.25 : 0.12, wet ? 2900 : 1400, wet ? 980 : 210, soft ? 0.05 : 0.14, 'bandpass', 0.7);
    tone('sine', 105, 52, 0.09, soft ? 0.018 : 0.05);
  },
  shutter() {
    burst(0.05, 3600, 1000, 0.3);
    burst(0.024, 2400, 590, 0.29, 'highpass', 1, 0.08);
  },
  magnum() {
    burst(0.09, 6500, 1100, 1);
    burst(0.8, 900, 90, 0.52);
    tone('sine', 114, 34, 0.21, 0.8);
  },
  shot() {
    burst(0.16, 7000, 700, 1);
    burst(1.5, 1100, 90, 0.55);
    tone('sine', 150, 38, 0.28, 0.8);
  },
  ar() {
    burst(0.07, 6500, 1200, 0.7);
    burst(0.35, 1500, 160, 0.28);
    tone('sine', 190, 60, 0.09, 0.45);
  },
  enemy(d) {
    const v = Math.max(0.12, 0.75 - d * 0.011);
    burst(0.08, 4200 - d * 40, 700, v * 0.8);
    burst(0.5, 900, 110, v * 0.5);
    tone('sine', 150, 55, 0.1, v * 0.4);
  },
  horn() {
    for (const f of [310, 392]) {
      tone('sawtooth', f, f * 0.99, 0.35, 0.1);
      tone('sawtooth', f, f * 0.99, 0.7, 0.1, 0.45);
    }
  },
  bolt() {
    burst(0.05, 3500, 2000, 0.22, 'bandpass', 3);
    burst(0.06, 2600, 1500, 0.25, 'bandpass', 3, 0.13);
  },
  empty() {
    burst(0.04, 3000, 2000, 0.2, 'bandpass', 4);
  },
  hit() {
    tone('sine', 190, 70, 0.12, 0.4, 0.05);
  },
  kill() {
    tone('triangle', 523, 523, 0.2, 0.2, 0.15);
    tone('triangle', 784, 784, 0.4, 0.2, 0.27);
  },
  hurt() {
    burst(0.2, 900, 200, 0.6);
    tone('sawtooth', 130, 70, 0.25, 0.25);
  },
  crash() {
    burst(0.3, 1600, 150, 0.6);
    tone('sine', 90, 40, 0.3, 0.6);
  },
  door() {
    burst(0.08, 700, 200, 0.5);
    tone('sine', 110, 60, 0.12, 0.4);
  },
  call(kind) {
    if (kind === 'hyena') {
      for (let i = 0; i < 6; i++) tone('triangle', 480 + (i % 2) * 180, 820 - i * 40, 0.13, 0.16, i * 0.16);
      return;
    }
    if (kind === 'elephant') {
      tone('sawtooth', 380, 720, 0.8, 0.14);
      tone('square', 570, 1050, 0.8, 0.05);
      return;
    }
    if (kind === 'crocodile') {
      burst(0.7, 500, 160, 0.6);
      burst(0.5, 2500, 500, 0.4);
      return;
    }
    if (kind === 'baboon') {
      for (let i = 0; i < 3; i++) {
        tone('sawtooth', 300, 150, 0.16, 0.16, i * 0.3);
        burst(0.14, 900, 400, 0.3, 'bandpass', 2, i * 0.3);
      }
      return;
    }
    const low = kind === 'lion' ? 105 : kind === 'leopard' ? 140 : 80;
    tone('sawtooth', low, low * 0.55, 1.1, 0.3);
    burst(1.2, 520, 140, 0.55);
    tone('sawtooth', low * 1.1, low * 0.5, 0.7, 0.2, 0.6);
  },
};
