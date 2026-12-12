# campione

A one-voice sample player in plain JavaScript: linear interpolation,
forward and ping-pong loops, an ADSR in milliseconds and a short crossfade
when a note cuts the previous one, so re-striking does not click. With it
come a codec that keeps 16-bit PCM as text inside JSON, three samples made
from scratch (a plucked string, a bell, a voice pad) and a tracker device.

The name: *campione* is "sample" in Italian.

No dependencies, no build: ES modules that run in an AudioWorklet in the
browser and in Node, where you can test and render offline. Born inside
[Hexline](https://github.com/MindContact/hexline), the tracker that plays it.

## Modules

| Module | What it exports |
|---|---|
| `src/voice.js` | `SamplerVoice`, `LOOP_NONE`, `LOOP_FORWARD`, `LOOP_PINGPONG`: the voice. `setEnvelope(a, d, s, r)`, `start(sample)`, `setRatio(r)`, `setOffset(frames)`, `release()`, `render(buffer, n)`, `active` |
| `src/sample-data.js` | `encodeSamples(floats)`, `decodeSamples(text)`: mono 16-bit PCM as base64, with its own encoder (an AudioWorklet has no `atob`) |
| `src/generators.js` | `pluck()`, `bell()`, `vox()`: generated samples, ready for an instrument; `RATE` |
| `src/sample-tools.js` | browser only, imported by path: `sampleFromFile(file)`, `pickAudioFile()`, `pluckSample()`: audio files decoded by the browser, mixed to mono at 44.1 kHz, 30 s at most |
| `src/device.js` | the tracker device (default export) and `decodedSample(sample)`, the decoded PCM cached by sample id |

## As a tracker device

`src/device.js` exports a descriptor in Hexline's device interface
(`docs/devices.md` there, api 1): `id` `'sampler'`, `createInstrument()`,
`presets()`, `commands` and `create(sampleRate)`. An instance plays one note
at a time: `noteOn(instrument, pitch)`, `noteOff()`, `command(letter, param)`,
`tick(pitch)` once per tick and `render(...)` in blocks.

```js
import device from './campione/src/device.js';

const synth = device.create(48000);
const instrument = { ...device.createInstrument(), ...device.presets()[0] };
synth.noteOn(instrument, 60);           // MIDI note
synth.tick(60);                         // once per tick: 50 times a second at 125 BPM
synth.render(buffer, 960);              // mono
synth.noteOff();
```

## The instrument

| Field | Meaning |
|---|---|
| `sample` | `null`, or `{ id, name, rate, data, loopMode, loopStart, loopEnd }`: `data` from `encodeSamples`, loop points in frames |
| `root` | MIDI note that plays the sample at its own rate (60) |
| `fine` | cents |
| `volume` | 0–1 |
| `env` | `[attack ms, decay ms, sustain 0–1, release ms]` |

Command `9xx` starts the sample `xx` × 256 frames in.

## Using it directly

```js
import { SamplerVoice, LOOP_FORWARD } from './campione/src/index.js';

const voice = new SamplerVoice(48000);
voice.setEnvelope(5, 0, 1, 200);
voice.start({ data, rate: 44100, loopMode: LOOP_FORWARD, loopStart: 0, loopEnd: data.length });
voice.setRatio(2);                  // an octave up
voice.render(buffer, 128);          // writes 128 mono samples
voice.release();
```

## Development

```bash
npm test        # node:test, no dependencies
npm run demo    # serves the repo on :8146, open /examples/ (node tools/serve.mjs [port])
```

The page in `examples/` plays a short phrase with each preset.
