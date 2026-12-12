// Hexline device for sampler instruments: wraps a SamplerVoice (see
// voice.js) in the device interface (Hexline's docs/devices.md). The instrument carries its
// sample in the song (sample-data.js); decoded PCM is cached by sample id,
// since the song is sent again after every edit.
//
// Instrument fields: sample { id, name, rate, data, loopMode, loopStart,
// loopEnd }, root (MIDI note that plays at the sample's own rate), fine
// (cents), volume (0..1), env [attack ms, decay ms, sustain 0..1, release ms].
// Command 9xx starts the sample xx * 256 frames in, as in FastTracker 2.

import { SamplerVoice, LOOP_NONE, LOOP_FORWARD, LOOP_PINGPONG } from './voice.js';

export { LOOP_NONE, LOOP_FORWARD, LOOP_PINGPONG };
import { decodeSamples } from './sample-data.js';
import { pluck, bell, vox } from './generators.js';

const CACHE_LIMIT = 64;

const cache = new Map();

export function decodedSample(sample) {
  if (!sample || !sample.data) return null;
  const key = `${sample.id}:${sample.data.length}`;
  let data = cache.get(key);
  if (!data) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    data = decodeSamples(sample.data);
    cache.set(key, data);
  }
  return data;
}

class SamplerDevice {
  constructor(sampleRate) {
    this.voice = new SamplerVoice(sampleRate);
    this.inst = null;
    this.gain = 1;
  }

  configure(_track) {}

  noteOn(inst, pitch) {
    const s = inst.sample;
    const data = decodedSample(s);
    if (!data || data.length < 2) {
      this.voice.release();
      return;
    }
    this.inst = inst;
    this.gain = inst.volume === undefined ? 1 : inst.volume;
    const env = inst.env || [0, 0, 1, 20];
    this.voice.setEnvelope(env[0], env[1], env[2], env[3]);
    this.voice.start({
      data,
      rate: s.rate,
      loopMode: s.loopMode,
      loopStart: s.loopStart,
      loopEnd: s.loopEnd,
    });
    this.tick(pitch);
  }

  noteOff() {
    this.voice.release();
  }

  command(letter, param) {
    if (letter === '9') this.voice.setOffset(param * 256);
  }

  tick(pitch) {
    const ins = this.inst;
    if (!ins) return;
    const semis = pitch - (ins.root === undefined ? 60 : ins.root) + (ins.fine || 0) / 100;
    this.voice.setRatio(Math.pow(2, semis / 12));
  }

  render(buffer, n) {
    if (!this.voice.active) {
      buffer.fill(0, 0, n);
      return;
    }
    this.voice.render(buffer, n);
    const g = this.gain;
    if (g !== 1) for (let i = 0; i < n; i++) buffer[i] *= g;
  }
}

export default {
  api: 1,
  id: 'sampler',
  name: 'Sampler',
  tag: 'SMP',

  // sample: null, or { id, name, rate, data (sample-data.js), loopMode,
  // loopStart, loopEnd } with loop points in frames.
  createInstrument() {
    return { sample: null, root: 60, fine: 0, volume: 1, env: [0, 0, 1, 80] };
  },

  presets() {
    const base = { sample: null, root: 60, fine: 0, volume: 1, env: [0, 0, 1, 80] };
    return [
      { name: 'Pluck', ...base, sample: pluck() },
      { name: 'Bell', ...base, sample: bell(), env: [0, 0, 1, 600] },
      { name: 'Vox pad', ...base, sample: vox(), env: [400, 0, 1, 900], volume: 0.8 },
    ];
  },

  commands: {
    9: { name: 'sample offset', describe: (p) => `start ${p * 256} frames in` },
  },

  create(sampleRate) {
    return new SamplerDevice(sampleRate);
  },
};
