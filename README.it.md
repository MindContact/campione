# campione

*[English](README.md)*

Un lettore di campioni a una voce in JavaScript puro: interpolazione lineare,
loop in avanti e ping-pong, un ADSR in millisecondi e un breve crossfade
quando una nota taglia la precedente, così il riattacco non fa clic. Lo
accompagnano un codec che tiene il PCM a 16 bit come testo dentro il JSON,
tre campioni fatti da zero (una corda pizzicata, una campana, un pad di voci)
e un device per tracker.

Il nome: *campione*, in inglese "sample".

Nessuna dipendenza, nessuna build: moduli ES che girano in un AudioWorklet
nel browser e in Node, dove si può provare e renderizzare offline. Nato
dentro [Hexline](https://github.com/MindContact/hexline), il tracker che lo
suona.

## Moduli

| Modulo | Cosa esporta |
|---|---|
| `src/voice.js` | `SamplerVoice`, `LOOP_NONE`, `LOOP_FORWARD`, `LOOP_PINGPONG`: la voce. `setEnvelope(a, d, s, r)`, `start(sample)`, `setRatio(r)`, `setOffset(frames)`, `release()`, `render(buffer, n)`, `active` |
| `src/sample-data.js` | `encodeSamples(floats)`, `decodeSamples(text)`: PCM mono a 16 bit in base64, con un encoder proprio (un AudioWorklet non ha `atob`) |
| `src/generators.js` | `pluck()`, `bell()`, `vox()`: campioni generati, pronti per uno strumento; `RATE` |
| `src/sample-tools.js` | solo browser, importato per percorso: `sampleFromFile(file)`, `pickAudioFile()`, `pluckSample()`: file audio decodificati dal browser, mixati in mono a 44.1 kHz, 30 s al massimo |
| `src/device.js` | il device per tracker (export di default) e `decodedSample(sample)`, il PCM decodificato tenuto in cache per id del campione |
| `src/voices.js` | `Voices`, `TICK_RATE`: il device suonato con più voci, fuori da un tracker. `setInstrument(fields)`, `setPreset(name)`, `configure(settings)`, `noteOn(note, velocity)`, `noteOff(note)`, `allNotesOff()`, `command(letter, param)`, `bend`, `gain`, `render(left, right, n)` |
| `src/worklet.js` | il processor AudioWorklet `'campione'`: `Voices` dietro una porta di messaggi |
| `src/node.js` | `createCampioneNode(ctx, { voices })`: carica il worklet, restituisce il nodo |
| `src/editor.js` | l'editor dello strumento per una pagina host (export di default): `{ id, build(kit, instrument) }` |

## Come device di un tracker

`src/device.js` esporta un descrittore nell'interfaccia dei device di Hexline
(`docs/devices.md` in quel repository, api 1): `id` `'sampler'`,
`createInstrument()`, `presets()`, `commands` e `create(sampleRate)`.
Un'istanza suona una nota alla volta: `noteOn(instrument, pitch)`,
`noteOff()`, `command(letter, param)`, `tick(pitch)` una volta per tick e
`render(...)` a blocchi.

```js
import device from './campione/src/device.js';

const synth = device.create(48000);
const instrument = { ...device.createInstrument(), ...device.presets()[0] };
synth.noteOn(instrument, 60);           // nota MIDI
synth.tick(60);                         // una volta per tick: 50 volte al secondo a 125 BPM
synth.render(buffer, 960);              // mono
synth.noteOff();
```

## Lo strumento

| Campo | Significato |
|---|---|
| `sample` | `null`, oppure `{ id, name, rate, data, loopMode, loopStart, loopEnd }`: `data` da `encodeSamples`, punti di loop in frame |
| `root` | nota MIDI che suona il campione alla sua frequenza di campionamento (60) |
| `fine` | centesimi |
| `volume` | 0–1 |
| `env` | `[attacco ms, decadimento ms, sustain 0–1, rilascio ms]` |

Il comando `9xx` fa partire il campione `xx` × 256 frame più avanti.

## Usarlo direttamente

```js
import { SamplerVoice, LOOP_FORWARD } from './campione/src/index.js';

const voice = new SamplerVoice(48000);
voice.setEnvelope(5, 0, 1, 200);
voice.start({ data, rate: 44100, loopMode: LOOP_FORWARD, loopStart: 0, loopEnd: data.length });
voice.setRatio(2);                  // un'ottava sopra
voice.render(buffer, 128);          // scrive 128 campioni mono
voice.release();
```

## In una pagina

`src/node.js` carica il worklet e restituisce un `AudioWorkletNode` che suona
il device con più voci, senza bisogno di un tracker:

```js
import { createCampioneNode } from './campione/src/node.js';

const ctx = new AudioContext();
const node = await createCampioneNode(ctx, { voices: 8 });
node.connect(ctx.destination);
node.port.postMessage({ type: 'preset', name: 'Pluck' });
node.port.postMessage({ type: 'noteOn', note: 60, velocity: 0.9 });
node.port.postMessage({ type: 'noteOff', note: 60 });
```

I messaggi: `instrument` (i campi della tabella qui sopra), `preset`,
`configure`, `noteOn`, `noteOff`, `allNotesOff`, `command`, `bend`, `gain`;
sono elencati in cima a `src/worklet.js`.

Senza worklet (in Node, in un test, in un tuo processor) usa `Voices`:

```js
import { Voices } from './campione/src/index.js';

const voices = new Voices(48000, { voices: 8 });
voices.setPreset('Pluck');
voices.noteOn(60);
voices.render(left, right, 128);        // stereo, sovrascrive i buffer
voices.noteOff(60);
```

## Come plugin

Un host che parla l'interfaccia dei device di Hexline prende due moduli: il
device (`src/device.js`, puro calcolo, per il thread audio) e l'editor del
suo strumento (`src/editor.js`, DOM, per la pagina). L'editor esporta `{ id,
build(kit, instrument) }`: `build` restituisce i controlli, fatti con il
`kit` che l'host gli passa (`kit.range`, `kit.select`, `kit.section`...,
descritto in `docs/devices.md` di Hexline), quindi non porta stili né
framework (la forma d'onda è un `canvas` con classe `wave-view`, che l'host
dimensiona). In Hexline le due righe sono:

```js
import sampler from '../../lib/campione/src/device.js';     // src/devices/index.js
import sampler from '../../lib/campione/src/editor.js';     // src/devices/editors.js
```

## Sviluppo

```bash
npm test        # node:test, nessuna dipendenza
npm run demo    # serve il repo su :8146, apri /examples/ (node tools/serve.mjs [porta])
```

La pagina in `examples/` suona una breve frase con ogni preset.

## Licenza

[MIT](LICENSE) © MindContact | Roberto Luttino
