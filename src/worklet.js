// The AudioWorklet processor: `Voices` behind a message port, to play the
// device from a page without a tracker.
//
// Registered as 'campione'. Messages it accepts on its port:
//   { type: 'instrument', instrument }   the sound (the device's fields)
//   { type: 'preset', name }             a factory preset by name
//   { type: 'configure', settings }      track settings of the device, if any
//   { type: 'noteOn', note, velocity }   { type: 'noteOff', note }
//   { type: 'allNotesOff' }
//   { type: 'command', letter, param }   for the note played last
//   { type: 'bend', semitones }          pitch bend of every voice
//   { type: 'gain', gain }               linear output gain
//
// Registration is guarded so the file can be imported outside a worklet.

import { Voices } from './voices.js';

if (typeof registerProcessor === 'function') {
  class CampioneProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      const opts = (options && options.processorOptions) || {};
      this.voices = new Voices(sampleRate, { voices: opts.voices || 8 });
      this.voices.gain = 0.8;
      this.port.onmessage = (e) => this.onMessage(e.data);
    }

    onMessage(m) {
      const v = this.voices;
      switch (m.type) {
        case 'instrument': v.setInstrument(m.instrument); break;
        case 'preset': v.setPreset(m.name); break;
        case 'configure': v.configure(m.settings); break;
        case 'noteOn': v.noteOn(m.note, m.velocity === undefined ? 1 : m.velocity); break;
        case 'noteOff': v.noteOff(m.note); break;
        case 'allNotesOff': v.allNotesOff(); break;
        case 'command': v.command(m.letter, m.param); break;
        case 'bend': v.bend = m.semitones; break;
        case 'gain': v.gain = m.gain; break;
        default: break;
      }
    }

    process(_inputs, outputs) {
      const left = outputs[0][0];
      const right = outputs[0][1] || new Float32Array(left.length);
      this.voices.render(left, right, left.length);
      return true;
    }
  }

  registerProcessor('campione', CampioneProcessor);
}
