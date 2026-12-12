// Getting samples into instruments: audio files decoded by the browser, and
// the built-in plucked string so a new sampler instrument sounds before any
// file is loaded.

import { encodeSamples } from './sample-data.js';
import { LOOP_NONE } from './voice.js';
import { pluck } from './generators.js';

export const SAMPLE_RATE = 44100;
export const MAX_SECONDS = 30;

function makeSample(name, floats) {
  return {
    id: crypto.randomUUID(),
    name,
    rate: SAMPLE_RATE,
    data: encodeSamples(floats),
    loopMode: LOOP_NONE,
    loopStart: 0,
    loopEnd: floats.length,
  };
}

// Any format the browser decodes, mixed to mono at 44.1 kHz and cut at
// MAX_SECONDS. Returns { sample, truncated }.
export async function sampleFromFile(file) {
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const length = Math.min(buffer.length, MAX_SECONDS * SAMPLE_RATE);
  const mono = new Float32Array(length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  const name = file.name.replace(/\.[^.]+$/, '');
  return { sample: makeSample(name, mono), truncated: buffer.length > length };
}

// The built-in plucked string (generators.js), as a fresh sample.
export function pluckSample() {
  return { ...pluck(), id: crypto.randomUUID() };
}

export function pickAudioFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*,.wav,.mp3,.ogg,.flac';
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}
