// A one-voice sample player: linear interpolation, forward and ping-pong
// loops, a linear ADSR in milliseconds, and a short crossfade when a note
// cuts the previous one, so re-striking does not click.
//
// Self-contained, no Web API: a tracker talks to it through device.js.
//
//   const voice = new SamplerVoice(48000);
//   voice.setEnvelope(5, 0, 1, 200);
//   voice.start({ data, rate: 44100, loopMode: LOOP_FORWARD, loopStart, loopEnd });
//   voice.setRatio(2);           // an octave up
//   voice.render(buffer, n);     // writes n mono samples
//   voice.release();

export const LOOP_NONE = 0;
export const LOOP_FORWARD = 1;
export const LOOP_PINGPONG = 2;

const IDLE = 0;
const ATTACK = 1;
const DECAY = 2;
const SUSTAIN = 3;
const RELEASE = 4;

const FADE_SECONDS = 0.004;

// Where a playhead is in a sample, and how it moves.
function makeHead() {
  return { sample: null, pos: 0, dir: 1, loopStart: 0, loopEnd: 0, mode: LOOP_NONE, playing: false };
}

function setupHead(head, sample) {
  const len = sample.data.length;
  head.sample = sample;
  head.pos = 0;
  head.dir = 1;
  head.mode = sample.loopMode || LOOP_NONE;
  head.loopStart = Math.max(0, Math.min(len - 1, sample.loopStart || 0));
  head.loopEnd = Math.max(head.loopStart + 1, Math.min(len, sample.loopEnd || len));
  if (head.loopEnd - head.loopStart < 2) head.mode = LOOP_NONE;
  head.playing = len > 1;
}

// One interpolated sample from the head, then the head moves by `step`.
function readHead(head, step) {
  const data = head.sample.data;
  const i = head.pos | 0;
  const frac = head.pos - i;
  const a = data[i];
  const b = i + 1 < data.length ? data[i + 1] : a;
  const value = a + (b - a) * frac;

  head.pos += step * head.dir;
  if (head.mode === LOOP_FORWARD) {
    const span = head.loopEnd - head.loopStart;
    while (head.pos >= head.loopEnd) head.pos -= span;
  } else if (head.mode === LOOP_PINGPONG) {
    if (head.dir > 0 && head.pos >= head.loopEnd - 1) {
      head.pos = 2 * (head.loopEnd - 1) - head.pos;
      head.dir = -1;
    } else if (head.dir < 0 && head.pos < head.loopStart) {
      head.pos = 2 * head.loopStart - head.pos;
      head.dir = 1;
    }
  } else if (head.pos >= data.length - 1) {
    head.playing = false;
  }
  return value;
}

export class SamplerVoice {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.head = makeHead();
    this.tail = makeHead();
    this.tailGain = 0;
    this.tailStep = 0;
    this.fadeStep = 1 / (FADE_SECONDS * sampleRate);
    this.ratio = 1;
    this.state = IDLE;
    this.level = 0;
    this.setEnvelope(0, 0, 1, 20);
    this.attackNow = this.attackStep;
  }

  get active() {
    return this.state !== IDLE || this.tailGain > 0;
  }

  // attack, decay, release in milliseconds; sustain 0..1.
  setEnvelope(attack, decay, sustain, release) {
    const perMs = this.sampleRate / 1000;
    this.attackStep = attack > 0 ? 1 / (attack * perMs) : 1;
    this.decayMs = decay;
    this.sustain = Math.max(0, Math.min(1, sustain));
    this.releaseMs = release;
    this.decayStep = decay > 0 ? (1 - this.sustain) / (decay * perMs) : 1;
  }

  // sample: { data: Float32Array, rate, loopMode, loopStart, loopEnd }
  start(sample) {
    if (this.state !== IDLE && this.head.playing && this.level > 0) {
      // Hand the sounding note to the tail, which fades out under the new one.
      Object.assign(this.tail, this.head);
      this.tailGain = this.level;
      this.tailStep = this.step();
    }
    setupHead(this.head, sample);
    this.level = 0;
    this.state = ATTACK;
    // While the tail fades out the new note fades in at least as slowly,
    // or a zero attack would jump anyway.
    this.attackNow = this.tailGain > 0 ? Math.min(this.attackStep, this.fadeStep) : this.attackStep;
  }

  // Jumps the playhead (sample offset), in frames of the sample.
  setOffset(frames) {
    const head = this.head;
    if (!head.sample) return;
    if (frames >= head.sample.data.length - 1) head.playing = false;
    else head.pos = frames;
  }

  // Playback speed relative to the sample's own rate; 2 is an octave up.
  setRatio(ratio) {
    this.ratio = ratio;
  }

  release() {
    if (this.state === IDLE || this.state === RELEASE) return;
    this.state = RELEASE;
    const samples = (this.releaseMs * this.sampleRate) / 1000;
    this.releaseStep = samples > 0 ? this.level / samples : 1;
  }

  stop() {
    this.state = IDLE;
    this.level = 0;
    this.tailGain = 0;
  }

  step() {
    const sample = this.head.sample;
    return sample ? (this.ratio * sample.rate) / this.sampleRate : 0;
  }

  // Writes n samples into out.
  render(out, n) {
    const head = this.head;
    const step = this.step();
    for (let i = 0; i < n; i++) {
      let v = 0;
      if (this.state !== IDLE) {
        if (!head.playing) {
          this.state = IDLE;
          this.level = 0;
        } else {
          switch (this.state) {
            case ATTACK:
              this.level += this.attackNow;
              if (this.level >= 1) {
                this.level = 1;
                this.state = DECAY;
              }
              break;
            case DECAY:
              this.level -= this.decayStep;
              if (this.level <= this.sustain) {
                this.level = this.sustain;
                this.state = SUSTAIN;
              }
              break;
            case RELEASE:
              this.level -= this.releaseStep;
              if (this.level <= 0) {
                this.level = 0;
                this.state = IDLE;
              }
              break;
            default: break;
          }
          v = readHead(head, step) * this.level;
        }
      }
      if (this.tailGain > 0) {
        if (this.tail.playing) v += readHead(this.tail, this.tailStep) * this.tailGain;
        this.tailGain -= this.fadeStep;
      }
      out[i] = v;
    }
  }
}
