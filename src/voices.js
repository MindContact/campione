// The device played like an instrument, outside a tracker: a tracker device
// plays one note at a time, so `Voices` keeps several of them and hands each
// key its own, steals the oldest when they run out, and gives the devices
// the tick they expect (TICK_RATE times a second) while it renders.
//
// Pure computation: runs in an AudioWorklet and in Node.

import device from './device.js';

// Ticks per second: a tracker at 125 BPM.
export const TICK_RATE = 50;

export class Voices {
  constructor(sampleRate, { voices = 8 } = {}) {
    this.sampleRate = sampleRate;
    this.stereo = device.channels === 2;
    this.instrument = device.createInstrument();
    this.settings = {};
    this.bend = 0;          // semitones, for every voice
    this.gain = 1;
    this.clock = 0;
    this.age = 0;
    this.tickSamples = sampleRate / TICK_RATE;
    this.voices = Array.from({ length: Math.max(1, voices) }, () => ({ device: null, note: -1, held: false, age: 0, level: 1 }));
    this.scratch = new Float32Array(128);
    this.scratchR = new Float32Array(128);
  }

  // What a tracker track would tell the device (a chip model, a clock...).
  configure(settings) {
    this.settings = settings;
    for (const v of this.voices) if (v.device) v.device.configure(settings);
  }

  // The sound: the device's instrument fields, missing ones from its defaults.
  setInstrument(fields = {}) {
    this.instrument = { ...device.createInstrument(), ...fields };
  }

  // A factory preset by name; false if there is none.
  setPreset(name) {
    const preset = device.presets().find((p) => p.name === name);
    if (preset) this.setInstrument(preset);
    return Boolean(preset);
  }

  // note: MIDI number (60 = C4); velocity 0..1.
  noteOn(note, velocity = 1) {
    const free = this.voices.filter((v) => !v.held);
    const v = (free.length ? free : this.voices).reduce((a, b) => (b.age < a.age ? b : a));
    if (!v.device) {
      v.device = device.create(this.sampleRate);
      v.device.configure(this.settings);
    }
    v.note = note;
    v.held = true;
    v.age = ++this.age;
    v.level = velocity;
    v.device.noteOn(this.instrument, note);
    return v;
  }

  noteOff(note) {
    for (const v of this.voices) {
      if (v.held && v.note === note) {
        v.held = false;
        v.device.noteOff();
      }
    }
  }

  allNotesOff() {
    for (const v of this.voices) {
      if (v.held) v.device.noteOff();
      v.held = false;
    }
  }

  // A command of the device's effect column ('H', 0x47), for the note
  // played last: call it right after noteOn.
  command(letter, param) {
    const v = this.voices.reduce((a, b) => (b.age > a.age ? b : a));
    if (v.device) v.device.command(letter, param);
  }

  tick() {
    for (const v of this.voices) if (v.device) v.device.tick(v.note + this.bend);
  }

  // Adds nothing to what is in the buffers: it overwrites them.
  render(left, right, n) {
    if (this.scratch.length < n) {
      this.scratch = new Float32Array(n);
      this.scratchR = new Float32Array(n);
    }
    left.fill(0, 0, n);
    right.fill(0, 0, n);
    let done = 0;
    while (done < n) {
      if (this.clock <= 0) {
        this.tick();
        this.clock += this.tickSamples;
      }
      const count = Math.min(n - done, Math.max(1, Math.ceil(this.clock)));
      const l = this.scratch.subarray(0, count);
      const r = this.scratchR.subarray(0, count);
      for (const v of this.voices) {
        if (!v.device) continue;
        if (this.stereo) v.device.render(l, r, count);
        else v.device.render(l, count);
        const g = v.level * this.gain;
        for (let i = 0; i < count; i++) {
          left[done + i] += l[i] * g;
          right[done + i] += (this.stereo ? r[i] : l[i]) * g;
        }
      }
      this.clock -= count;
      done += count;
    }
  }
}
