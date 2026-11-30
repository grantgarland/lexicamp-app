// check-voices — confirm every Azure voice in VOICE_FOR exists (spec 27 P1).
//
// Run by the OPERATOR, locally, with the Speech key in a private env file
// (see supabase/scripts/README.md):
//
//   deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/check-voices.ts
//
// Reads AZURE_SPEECH_KEY and AZURE_SPEECH_REGION. Never prints the key. Lists
// each language's configured voice as OK or MISSING, with up to six standard
// Neural alternatives for any that are missing, so the registry
// (src/constants/languages.ts) and VOICE_FOR can be corrected together.
// Exit code 1 if any configured voice is missing.

import { VOICE_FOR } from '../functions/_shared/pronounce.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  exit(code: number): never;
};

const key = Deno.env.get('AZURE_SPEECH_KEY');
const region = Deno.env.get('AZURE_SPEECH_REGION');
if (!key || !region) {
  console.error('Missing AZURE_SPEECH_KEY or AZURE_SPEECH_REGION in the environment (or the --env-file).');
  Deno.exit(2);
}

const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/voices/list`, {
  headers: { 'Ocp-Apim-Subscription-Key': key },
});
if (!res.ok) {
  console.error(`voices/list failed: HTTP ${res.status}. 401 = wrong key or region; 403 = resource disabled.`);
  Deno.exit(1);
}
const voices = (await res.json()) as { ShortName: string; Locale: string; Gender?: string }[];
const names = new Set(voices.map((v) => v.ShortName));
console.log(`${voices.length} voices available in ${region}.\n`);

/** The locale prefix a language's alternatives are drawn from. */
const prefixFor = (lang: string): string => (lang === 'zh-Hans' ? 'zh-CN' : lang === 'sr-Latn' ? 'sr-Latn' : lang.split('-')[0]);

let missing = 0;
for (const [lang, voice] of Object.entries(VOICE_FOR)) {
  if (voice == null) {
    console.log(`  ${lang.padEnd(9)} —  no voice (by design)`);
    continue;
  }
  if (names.has(voice)) {
    console.log(`  ${lang.padEnd(9)} OK ${voice}`);
    continue;
  }
  missing++;
  const prefix = prefixFor(lang);
  const alts = voices
    .filter((v) => (v.Locale === prefix || v.Locale.startsWith(`${prefix}-`)) && /Neural$/.test(v.ShortName) && !/Multilingual|DragonHD/.test(v.ShortName))
    .slice(0, 6)
    .map((v) => `${v.ShortName} (${v.Gender ?? '?'})`);
  console.log(`  ${lang.padEnd(9)} MISSING ${voice}\n            alternatives: ${alts.join(', ') || 'none found'}`);
}

console.log(`\n${missing === 0 ? 'All configured voices exist.' : `${missing} configured voice(s) missing.`}`);
Deno.exit(missing === 0 ? 0 : 1);
