// Samples made from scratch, for the sampler's factory presets: no files
// to ship. Pure computation; results are cached, a preset list asks often.

import { encodeSamples } from './sample-data.js';
import { LOOP_NONE, LOOP_FORWARD } from './voice.js';

export const RATE = 44100;
const cache = new Map();

function sample(id, name, floats, loop = null) {
  return {
    id: `factory-${id}`,
    name,
    rate: RATE,
    data: encodeSamples(floats),
    loopMode: loop ? LOOP_FORWARD : LOOP_NONE,
    loopStart: loop ? loop[0] : 0,
    loopEnd: loop ? loop[1] : floats.length,
  };
}

function normalize(out, peakTo = 0.9) {
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * peakTo;
  return out;
}

function cached(id, make) {
  if (!cache.has(id)) cache.set(id, make());
  return cache.get(id);
}

// Karplus-Strong plucked string on C-4 (MIDI 60), 1.5 s.
export function pluck() {
  return cached('pluck', () => {
    const length = Math.round(1.5 * RATE);
    const period = Math.round(RATE / 261.6256);
    const out = new Float32Array(length);
    const line = new Float32Array(period);
    let seed = 12345;
    for (let i = 0; i < period; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      line[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    for (let i = 0; i < length; i++) {
      const k = i % period;
      out[i] = line[k];
      line[k] = 0.996 * 0.5 * (line[k] + line[(k + 1) % period]);
    }
    return sample('pluck', 'pluck', normalize(out));
  });
}

// Bell on C-4: inharmonic partials, the high ones dying first, 3 s.
export function bell() {
  return cached('bell', () => {
    const length = 3 * RATE;
    const f = 261.6256;
    const partials = [[0.56, 1, 2.2], [0.92, 0.7, 1.6], [1, 1, 2.5], [1.19, 0.6, 1.1], [1.71, 0.5, 0.8], [2, 0.4, 0.7], [2.74, 0.35, 0.5], [3, 0.3, 0.4], [3.76, 0.25, 0.3]];
    const out = new Float32Array(length);
    for (const [ratio, amp, decay] of partials) {
      const w = (2 * Math.PI * f * ratio) / RATE;
      for (let i = 0; i < length; i++) out[i] += Math.sin(w * i) * amp * Math.exp(-i / (decay * RATE));
    }
    return sample('bell', 'bell', normalize(out));
  });
}

// Breathy "ooh" on C-4 with a loop, for pads: a few harmonics with slow
// detuned beating and a little noise.
export function vox() {
  return cached('vox', () => {
    const length = 2 * RATE;
    const f = 261.6256;
    const out = new Float32Array(length);
    const harmonics = [[1, 1], [2, 0.5], [3, 0.12], [4, 0.08]];
    let seed = 99;
    let lp = 0;
    for (let i = 0; i < length; i++) {
      let s = 0;
      for (const [h, a] of harmonics) {
        s += Math.sin((2 * Math.PI * f * h * i) / RATE) * a;
        s += Math.sin((2 * Math.PI * (f * h + 0.5) * i) / RATE) * a * 0.6;
      }
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      lp += ((seed / 0x7fffffff - 0.5) - lp) * 0.05;
      out[i] = s + lp * 0.8;
    }
    // Loop on whole periods in the steady middle part.
    const period = RATE / f;
    const start = Math.round(Math.round(0.5 * RATE / period) * period);
    const end = Math.round(Math.round(1.8 * RATE / period) * period);
    return sample('vox', 'vox', normalize(out, 0.7), [start, end]);
  });
}
