// Sample PCM inside the JSON song: mono, 16-bit little-endian, base64.
// Own base64 code, because an AudioWorklet scope has no atob/btoa.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Uint8Array(128);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

function toBase64(bytes) {
  let out = '';
  const n = bytes.length;
  for (let i = 0; i < n; i += 3) {
    const a = bytes[i];
    const b = i + 1 < n ? bytes[i + 1] : 0;
    const c = i + 2 < n ? bytes[i + 2] : 0;
    out += ALPHABET[a >> 2] + ALPHABET[((a & 3) << 4) | (b >> 4)]
      + (i + 1 < n ? ALPHABET[((b & 15) << 2) | (c >> 6)] : '=')
      + (i + 2 < n ? ALPHABET[c & 63] : '=');
  }
  return out;
}

function fromBase64(text) {
  let len = (text.length / 4) * 3;
  if (text.endsWith('==')) len -= 2;
  else if (text.endsWith('=')) len -= 1;
  const bytes = new Uint8Array(len);
  let j = 0;
  for (let i = 0; i < text.length; i += 4) {
    const a = LOOKUP[text.charCodeAt(i)];
    const b = LOOKUP[text.charCodeAt(i + 1)];
    const c = LOOKUP[text.charCodeAt(i + 2)];
    const d = LOOKUP[text.charCodeAt(i + 3)];
    if (j < len) bytes[j++] = (a << 2) | (b >> 4);
    if (j < len) bytes[j++] = ((b & 15) << 4) | (c >> 2);
    if (j < len) bytes[j++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

export function encodeSamples(floats) {
  const pcm = new Int16Array(floats.length);
  for (let i = 0; i < floats.length; i++) {
    const x = Math.max(-1, Math.min(1, floats[i]));
    pcm[i] = Math.round(x * 32767);
  }
  return toBase64(new Uint8Array(pcm.buffer));
}

export function decodeSamples(text) {
  const bytes = fromBase64(text);
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32767;
  return out;
}
