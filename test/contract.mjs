// The tracker device contract (Hexline's docs/devices.md, api 1), checked on
// a descriptor: shape, JSON instrument, presets that sound, stay finite and
// stop after the release. Shared helpers for the tests of this library.

import assert from 'node:assert/strict';

export const SR = 48000;
export const TICK = 960;

// Plays `pitch` for `ticks` ticks, then releases for `tail` ticks.
// Returns { left, right }.
export function play(def, inst, pitch, { ticks = 25, tail = 0, commands = [] } = {}) {
  const d = def.create(SR);
  d.configure({ name: 't', model: 6581, volume: 1, pan: 0, sends: [] });
  const stereo = def.channels === 2;
  const total = (ticks + tail) * TICK;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  d.noteOn(inst, pitch);
  for (const [letter, param] of commands) d.command(letter, param);
  for (let t = 0; t < ticks + tail; t++) {
    if (t === ticks) d.noteOff();
    d.tick(pitch);
    const l = left.subarray(t * TICK, (t + 1) * TICK);
    if (stereo) d.render(l, right.subarray(t * TICK, (t + 1) * TICK), TICK);
    else { d.render(l, TICK); right.set(l, t * TICK); }
  }
  return { left, right };
}

export const energy = (a, from = 0, to = a.length) => {
  let e = 0;
  for (let i = from; i < to; i++) e += a[i] * a[i];
  return e / Math.max(1, to - from);
};

// Rising zero crossings per second.
export function frequency(buf, rate = SR) {
  let n = 0;
  for (let i = 1; i < buf.length; i++) if (buf[i - 1] <= 0 && buf[i] > 0) n++;
  return n / (buf.length / rate);
}

export function checkDescriptor(def) {
  assert.equal(def.api, 1);
  assert.equal(typeof def.create, 'function');
  assert.ok(def.id && def.name && def.tag && def.tag.length <= 3);
  const ins = def.createInstrument();
  assert.doesNotThrow(() => JSON.stringify(ins), 'instrument is JSON');
  assert.deepEqual(JSON.parse(JSON.stringify(ins)), ins, 'instrument survives a JSON round trip');
  for (const [letter, cmd] of Object.entries(def.commands || {})) {
    assert.match(letter, /^[9G-JL-Z]$/, `${letter} is a device letter`);
    assert.equal(typeof cmd.describe(0x47), 'string', `${letter} describe`);
  }
}

export function checkPresets(def) {
  const presets = def.presets();
  assert.ok(presets.length >= 2, 'has presets');
  for (const p of presets) {
    const ins = { ...def.createInstrument(), ...p };
    const { left, right } = play(def, ins, 57, { ticks: 50, tail: 500 });
    for (let i = 0; i < left.length; i++) {
      assert.ok(Number.isFinite(left[i]) && Number.isFinite(right[i]), `${p.name} finite`);
      assert.ok(Math.abs(left[i]) < 4 && Math.abs(right[i]) < 4, `${p.name} in range`);
    }
    const held = energy(left, 0, 50 * TICK);
    assert.ok(held > 1e-5, `${p.name} sounds`);
    // 10 s after the release: 40 dB down at least.
    assert.ok(energy(left, left.length - 20 * TICK) < held * 1e-4, `${p.name} fades after release`);
  }
}
