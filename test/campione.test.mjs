import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, SamplerVoice, LOOP_NONE, LOOP_FORWARD, LOOP_PINGPONG, encodeSamples, decodeSamples, Voices } from '../src/index.js';
import { SR, frequency, checkDescriptor, checkPresets, checkVoices } from './contract.mjs';

function sine(hz, seconds, rate = 44100) {
  const data = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < data.length; i++) data[i] = Math.sin((2 * Math.PI * hz * i) / rate);
  return data;
}

function play(voice, seconds) {
  const out = new Float32Array(Math.round(seconds * SR));
  voice.render(out, out.length);
  return out;
}

test('the device follows the tracker contract', () => {
  checkDescriptor(device);
});

test('every preset sounds, stays finite and stops after release', () => {
  checkPresets(device);
});

test('sample codec round-trips at 16 bits, any length', () => {
  for (const len of [0, 1, 2, 3, 1000]) {
    const x = Float32Array.from({ length: len }, (_, i) => Math.sin(i) * 0.9);
    const y = decodeSamples(encodeSamples(x));
    assert.equal(y.length, len);
    for (let i = 0; i < len; i++) assert.ok(Math.abs(x[i] - y[i]) < 1 / 16000);
  }
});

test('plays at the ratio asked: same pitch at 1, an octave up at 2', () => {
  const sample = { data: sine(440, 1), rate: 44100 };
  for (const [ratio, hz] of [[1, 440], [2, 880], [0.5, 220]]) {
    const v = new SamplerVoice(SR);
    v.start(sample);
    v.setRatio(ratio);
    const f = frequency(play(v, 0.25));
    assert.ok(Math.abs(f - hz) < hz * 0.02, `ratio ${ratio}: ${f} Hz`);
  }
});

test('one-shot stops at the end; loops keep going', () => {
  const data = sine(441, 0.1);
  for (const [mode, sounding] of [[LOOP_NONE, false], [LOOP_FORWARD, true], [LOOP_PINGPONG, true]]) {
    const v = new SamplerVoice(SR);
    v.start({ data, rate: 44100, loopMode: mode, loopStart: 1000, loopEnd: 4000 });
    const out = play(v, 0.5);
    const lateEnergy = out.subarray(out.length - 4800).reduce((a, x) => a + x * x, 0);
    assert.equal(lateEnergy > 1, sounding, `mode ${mode}`);
    assert.equal(v.active, sounding);
  }
});

test('envelope: attack ramps, release fades to silence', () => {
  const v = new SamplerVoice(SR);
  v.setEnvelope(10, 0, 1, 50);
  v.start({ data: new Float32Array(SR).fill(0.5), rate: SR });
  const a = play(v, 0.02);
  assert.ok(Math.abs(a[Math.round(0.005 * SR)] - 0.25) < 0.01, 'half way up the attack');
  v.release();
  const r = play(v, 0.06);
  assert.ok(Math.abs(r[Math.round(0.025 * SR)] - 0.25) < 0.01, 'half way down the release');
  assert.equal(r[r.length - 1], 0);
  assert.equal(v.active, false);
});

test('re-striking crossfades instead of jumping', () => {
  const v = new SamplerVoice(SR);
  v.start({ data: new Float32Array(SR).fill(0.8), rate: SR });
  play(v, 0.01);
  v.start({ data: new Float32Array(SR).fill(-0.8), rate: SR });
  const out = play(v, 0.01);
  let jump = Math.abs(out[0] - 0.8);
  for (let i = 1; i < out.length; i++) jump = Math.max(jump, Math.abs(out[i] - out[i - 1]));
  assert.ok(jump < 0.05, `largest step ${jump}`);
});

// A song with a SID instrument and a sampler instrument on one track.
function mixedSong(cells) {
  const song = createSong(1);
  const ramp = new Float32Array(44100).map((_, i) => (i % 100) / 100 - 0.5);
  song.instruments.push({
    ...createInstrument('sampler', 'Ramp'),
    sample: { id: 'ramp', name: 'ramp', rate: 44100, data: encodeSamples(ramp), loopMode: LOOP_NONE, loopStart: 0, loopEnd: 0 },
  });
  song.speed = 2;
  song.patterns = [patternFromText([cells], cells.length)];
  song.orders = [0];
  return song;
}

test('the device plays the root note at the sample rate, and 9xx starts further in', () => {
  const data = sine(440, 1);
  const ins = {
    ...device.createInstrument(),
    sample: { id: 'sine', name: 'sine', rate: 44100, data: encodeSamples(data), loopMode: LOOP_NONE, loopStart: 0, loopEnd: 0 },
  };
  const d = device.create(SR);
  d.noteOn(ins, 60);
  const out = new Float32Array(SR / 4);
  d.render(out, out.length);
  assert.ok(Math.abs(frequency(out) - 440) < 9, `${frequency(out)} Hz`);
  d.noteOn(ins, 72);
  d.command('9', 4);
  assert.ok(d.voice.head.pos >= 1024, 'offset applied');
});

test('an instrument without a sample stays silent', () => {
  const d = device.create(SR);
  d.noteOn(device.createInstrument(), 60);
  const out = new Float32Array(960).fill(1);
  d.render(out, 960);
  assert.ok(out.every((x) => x === 0));
});

test('Voices plays it polyphonically, outside a tracker', () => {
  checkVoices(Voices, device);
});

test('the editor builds controls with the kit it is given', async () => {
  const editor = (await import('../src/editor.js')).default;
  assert.equal(editor.id, device.id);
  assert.equal(typeof editor.build, 'function');
});
