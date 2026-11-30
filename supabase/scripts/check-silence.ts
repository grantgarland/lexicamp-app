// check-silence — why do some clips still come back padded to 1.872 s?
// (spec 27 §13, 2026-11-30). Talks to Azure AI Speech DIRECTLY with the exact
// SSML the pronounce function sends; writes nothing anywhere.
//
// Run by the OPERATOR from the lexicamp-app folder, with the same env file as the
// other scripts (see supabase/scripts/README.md):
//
//   deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/check-silence.ts
//
// For each word it synthesizes:
//   v1      the old template (no mstts:silence)
//   v2      the deployed template (Leading-exact / Tailing-exact)
//   v2 x2   v2 again — is the result deterministic?
//   v2 pcm  v2 as raw 24 kHz PCM — is the padding an MP3-format artifact?
// and prints each clip's duration, derived from its size (48 kbps CBR MP3 is
// 6,000 bytes/s; 16-bit 24 kHz mono PCM is 48,000 bytes/s after a 44-byte header).
// A padded clip shows up as exactly 1.872 s. Prints voice names and sizes only,
// never the key. About 30 short requests; well inside the free tier.

import { buildSsml, VOICE_FOR } from '../functions/_shared/pronounce.ts';

declare const Deno: { env: { get(key: string): string | undefined }; exit(code: number): never };

const key = Deno.env.get('AZURE_SPEECH_KEY');
const region = Deno.env.get('AZURE_SPEECH_REGION');
if (!key || !region) {
  console.error('Missing AZURE_SPEECH_KEY or AZURE_SPEECH_REGION in the environment (or the --env-file).');
  Deno.exit(2);
}

const WORDS: [lang: string, text: string][] = [
  ['ru', 'дом'],
  ['ru', 'друг'],
  ['ru', 'кастрюлю'],
  ['ru', 'горы'],
  ['ru', 'дерево'],
  ['es', 'la mosca'],
  ['en', 'house'],
];

const v1Ssml = (voice: string, text: string) =>
  buildSsml(voice, text).replace(/<mstts:silence[^>]*\/>/g, '').replace(' xmlns:mstts="https://www.w3.org/2001/mstts"', '');

async function synth(ssml: string, format: string): Promise<number | string> {
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key as string,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': format,
      'User-Agent': 'lexicamp-check-silence',
    },
    body: ssml,
  });
  if (!res.ok) return `HTTP ${res.status}`;
  return (await res.arrayBuffer()).byteLength;
}

const mp3s = (bytes: number | string) => (typeof bytes === 'number' ? `${(bytes / 6000).toFixed(3)}s` : bytes);
const pcms = (bytes: number | string) => (typeof bytes === 'number' ? `${((bytes - 44) / 48000).toFixed(3)}s` : bytes);
const MP3 = 'audio-24khz-48kbitrate-mono-mp3';
const PCM = 'riff-24khz-16bit-mono-pcm';

console.log('word'.padEnd(12), 'v1'.padEnd(9), 'v2'.padEnd(9), 'v2 x2'.padEnd(9), 'v2 pcm');
for (const [lang, text] of WORDS) {
  const voice = VOICE_FOR[lang] as string;
  const v2 = buildSsml(voice, text);
  const a = await synth(v1Ssml(voice, text), MP3);
  const b = await synth(v2, MP3);
  const c = await synth(v2, MP3);
  const d = await synth(v2, PCM);
  console.log(text.padEnd(12), mp3s(a).padEnd(9), mp3s(b).padEnd(9), mp3s(c).padEnd(9), pcms(d));
}
console.log('\nA value of exactly 1.872s is Azure’s padding. Paste this table back into the session.');
