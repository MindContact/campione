// The demo: the device played offline for a short phrase, then the buffer
// handed to the browser. No worklet needed to hear a preset.

import device from '../src/device.js';

const TICKS_PER_SECOND = 50;
const NOTES = [48, 55, 60, 64, 67, 72];
const HELD = 10;      // ticks a note is held
const GAP = 4;        // ticks between notes
const TAIL = 100;     // ticks left to ring at the end

let ctx = null;
let source = null;

function renderPhrase(instrument, sampleRate) {
  const tick = Math.round(sampleRate / TICKS_PER_SECOND);
  const d = device.create(sampleRate);
  d.configure({ model: 6581 });
  const stereo = device.channels === 2;
  const total = (NOTES.length * (HELD + GAP) + TAIL) * tick;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  let pitch = NOTES[0];
  for (let t = 0; t * tick < total; t++) {
    const step = t % (HELD + GAP);
    const index = Math.floor(t / (HELD + GAP));
    if (index < NOTES.length) {
      if (step === 0) { pitch = NOTES[index]; d.noteOn(instrument, pitch); }
      if (step === HELD) d.noteOff();
    }
    d.tick(pitch);
    const l = left.subarray(t * tick, (t + 1) * tick);
    if (stereo) d.render(l, right.subarray(t * tick, (t + 1) * tick), tick);
    else { d.render(l, tick); right.set(l, t * tick); }
  }
  return { left, right };
}

function playPreset(preset) {
  // Browsers only start audio from a user gesture: the context is made on
  // the first click.
  if (!ctx) ctx = new AudioContext();
  if (source) source.stop();
  const { left, right } = renderPhrase({ ...device.createInstrument(), ...preset }, ctx.sampleRate);
  const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
}

const list = document.getElementById('presets');
for (const preset of device.presets()) {
  const b = document.createElement('button');
  b.textContent = preset.name;
  b.onclick = () => {
    playPreset(preset);
    for (const other of list.children) other.classList.toggle('on', other === b);
  };
  list.append(b);
}
document.getElementById('stop').onclick = () => { if (source) source.stop(); };

// For checks from the console.
window.demo = { device, renderPhrase, playPreset };
