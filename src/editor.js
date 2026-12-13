// Sampler instrument editor: waveform with the loop, loading a file or the
// built-in pluck, loop mode and points, tuning, envelope.

import { LOOP_NONE, LOOP_FORWARD, LOOP_PINGPONG, decodedSample } from './device.js';
import { sampleFromFile, pickAudioFile, pluckSample } from './sample-tools.js';

const LOOP_MODES = [[LOOP_NONE, 'Off'], [LOOP_FORWARD, 'Forward'], [LOOP_PINGPONG, 'Ping-pong']];
const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];

// MIDI note as the pattern shows it (MIDI 60 = C-4).
function noteName(midi) {
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}

function build(kit, ins) {
  const s = ins.sample;
  const canvas = kit.el('canvas', { className: 'wave-view' });
  const info = kit.el('small');
  const load = kit.el('button', { type: 'button', textContent: 'Load sample…' });
  load.addEventListener('click', async () => {
    load.blur();
    const file = await pickAudioFile();
    if (!file) return;
    try {
      const { sample, truncated } = await sampleFromFile(file);
      kit.edit(load, (i) => {
        i.sample = sample;
        if (i.name.startsWith('Instrument ')) i.name = sample.name;
      });
      kit.status(truncated ? 'sample cut to 30 s' : `loaded ${file.name}`);
      kit.rebuild();
    } catch (e) {
      kit.status(`cannot read ${file.name}: ${e.message}`);
    }
  });
  const pluck = kit.el('button', { type: 'button', textContent: 'Pluck', title: 'Replace with the built-in plucked string' });
  pluck.addEventListener('click', () => {
    kit.edit(pluck, (i) => { i.sample = pluckSample(); i.root = 60; });
    kit.rebuild();
  });

  const draw = () => drawWave(canvas, kit.instrument().sample);
  requestAnimationFrame(draw);
  kit.onRefresh(draw);
  const rows = [canvas, kit.el('div', { className: 'sample-tools' }, load, pluck, info)];
  if (s) {
    const frames = decodedSample(s).length;
    info.textContent = `${s.name} · ${(frames / s.rate).toFixed(2)} s`;
    rows.push(
      kit.select('Loop', LOOP_MODES, (i) => i.sample.loopMode, (i, v) => { i.sample.loopMode = v; }),
      kit.range('Start', 0, frames - 1, 1, (i) => i.sample.loopStart, (i, v) => {
        i.sample.loopStart = Math.min(v, i.sample.loopEnd - 2);
      }),
      kit.range('End', 1, frames, 1, (i) => i.sample.loopEnd, (i, v) => {
        i.sample.loopEnd = Math.max(v, i.sample.loopStart + 2);
      }),
    );
  } else {
    info.textContent = 'no sample';
  }
  return [
    kit.section('Sample', ...rows),
    kit.section('Tuning',
      kit.range('Root', 0, 119, 1, (i) => i.root, (i, v) => { i.root = v; }, noteName),
      kit.range('Fine', -100, 100, 1, (i) => i.fine, (i, v) => { i.fine = v; }, (v) => `${v > 0 ? '+' : ''}${v}¢`),
      kit.range('Volume', 0, 1.5, 0.01, (i) => i.volume, (i, v) => { i.volume = v; }, (v) => v.toFixed(2))),
    kit.section('Envelope',
      kit.range('Attack', 0, 2000, 1, (i) => i.env[0], (i, v) => { i.env[0] = v; }, (v) => `${v} ms`),
      kit.range('Decay', 0, 4000, 1, (i) => i.env[1], (i, v) => { i.env[1] = v; }, (v) => `${v} ms`),
      kit.range('Sustain', 0, 1, 0.01, (i) => i.env[2], (i, v) => { i.env[2] = v; }, (v) => v.toFixed(2)),
      kit.range('Release', 0, 4000, 1, (i) => i.env[3], (i, v) => { i.env[3] = v; }, (v) => `${v} ms`)),
  ];
}

// Min/max per pixel column, the loop shaded when it is on.
function drawWave(canvas, sample) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!sample) return;
  const data = decodedSample(sample);
  const n = data.length;
  if (sample.loopMode !== LOOP_NONE) {
    ctx.fillStyle = 'rgba(210,168,255,0.15)';
    const x0 = (sample.loopStart / n) * w;
    const x1 = (sample.loopEnd / n) * w;
    ctx.fillRect(x0, 0, x1 - x0, h);
    ctx.fillStyle = '#d2a8ff';
    ctx.fillRect(x0, 0, 1, h);
    ctx.fillRect(x1 - 1, 0, 1, h);
  }
  ctx.fillStyle = '#79c0ff';
  const mid = h / 2;
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * n);
    const b = Math.max(a + 1, Math.floor(((x + 1) / w) * n));
    let lo = 1;
    let hi = -1;
    for (let i = a; i < b && i < n; i++) {
      if (data[i] < lo) lo = data[i];
      if (data[i] > hi) hi = data[i];
    }
    if (hi < lo) continue;
    ctx.fillRect(x, mid - hi * mid, 1, Math.max(1, (hi - lo) * mid));
  }
}

// A new sampler instrument starts with the plucked string, so it sounds
// before any file is loaded.
function initInstrument(ins) {
  ins.sample = pluckSample();
}

export default { id: 'sampler', build, initInstrument };
