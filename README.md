# campione

*[Italiano](README.it.md)*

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
| `src/voices.js` | `Voices`, `TICK_RATE`: the device played with several voices, outside a tracker. `setInstrument(fields)`, `setPreset(name)`, `configure(settings)`, `noteOn(note, velocity)`, `noteOff(note)`, `allNotesOff()`, `command(letter, param)`, `bend`, `gain`, `render(left, right, n)` |
| `src/worklet.js` | the AudioWorklet processor `'campione'`: `Voices` behind a message port |
| `src/node.js` | `createCampioneNode(ctx, { voices })`: loads the worklet, returns the node |
| `src/editor.js` | the instrument editor for a host page (default export): `{ id, build(kit, instrument) }` |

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

## In a page

`src/node.js` loads the worklet and gives back an `AudioWorkletNode` that
plays the device with several voices, no tracker needed:

```js
import { createCampioneNode } from './campione/src/node.js';

const ctx = new AudioContext();
const node = await createCampioneNode(ctx, { voices: 8 });
node.connect(ctx.destination);
node.port.postMessage({ type: 'preset', name: 'Pluck' });
node.port.postMessage({ type: 'noteOn', note: 60, velocity: 0.9 });
node.port.postMessage({ type: 'noteOff', note: 60 });
```

The messages: `instrument` (the fields of the table above), `preset`,
`configure`, `noteOn`, `noteOff`, `allNotesOff`, `command`, `bend`, `gain`;
they are listed at the top of `src/worklet.js`.

Without a worklet (in Node, in a test, in your own processor) use `Voices`:

```js
import { Voices } from './campione/src/index.js';

const voices = new Voices(48000, { voices: 8 });
voices.setPreset('Pluck');
voices.noteOn(60);
voices.render(left, right, 128);        // stereo, overwrites the buffers
voices.noteOff(60);
```

## As a plugin

A host that speaks Hexline's device interface takes two modules: the device
(`src/device.js`, pure computation, for the audio thread) and the editor of
its instrument (`src/editor.js`, DOM, for the page). The editor exports
`{ id, build(kit, instrument) }`: `build` returns the controls, made with
the `kit` the host passes (`kit.range`, `kit.select`, `kit.section`...,
described in Hexline's `docs/devices.md`), so it carries no styles and no
framework (the waveform is a `canvas` with class `wave-view`, for the host
to size). In Hexline the two lines are:

```js
import sampler from '../../lib/campione/src/device.js';     // src/devices/index.js
import sampler from '../../lib/campione/src/editor.js';     // src/devices/editors.js
```

## Development

```bash
npm test        # node:test, no dependencies
npm run demo    # serves the repo on :8146, open /examples/ (node tools/serve.mjs [port])
```

The page in `examples/` plays a short phrase with each preset.

## License

[MIT](LICENSE) © MindContact | Roberto Luttino
