// pronounce (shared core) — the pure half of spec 27 §5.4 (lexicamp-project).
//
// Everything the pronounce Edge Function decides BEFORE it spends money lives
// here: which text and voice a request resolves to (always from the cache row,
// never from the request), the content hash that keys the clip, and the SSML.
// PURE + PORTABLE on purpose — no Deno globals, no imports — so jest tests it
// directly (src/data/__tests__/pronounce.test.ts). Keep it import-free: a test
// importing this file pulls it into `tsc`, which rejects `.ts` import paths.

/** SSML template version — part of every clip's hash. Bump it when the voice,
 *  rate (27 R7) or template changes, and new presses regenerate cleanly instead
 *  of mixing old and new clips. Old clips are orphaned, which is harmless.
 *  v1 (2026-11-25): bare <voice>. v2 (2026-11-30): exact leading/trailing
 *  silence — see SILENCE below. */
export const SSML_VERSION = 'v2';

/** Azure pads every short utterance to a fixed 1.872 s: ~0.22 s of silence
 *  before the word and 1.1–1.3 s after it (measured on decoded v1 clips, 27
 *  §13). That delays the sound after a press and keeps the button "playing"
 *  long after the word ends. `mstts:silence` with the `-exact` types replaces
 *  the padding outright (the non-exact types only ever ADD silence). A short
 *  tail keeps the word's release from being clipped. */
export const SILENCE = { leadingMs: 50, trailingMs: 150 } as const;

/** Azure AI Speech voice per language (27 §5.2), or null = no speaker button.
 *  Mirror of the `voice` column in src/constants/languages.ts; the parity test
 *  fails CI if they drift. All 48 confirmed present in eastus on 2026-11-29 via
 *  supabase/scripts/check-voices.ts; re-run it after changing any name. */
export const VOICE_FOR: Readonly<Record<string, string | null>> = {
  en: 'en-US-JennyNeural',
  es: 'es-MX-DaliaNeural', // R2: Latin American Spanish for the US launch market
  af: 'af-ZA-AdriNeural',
  ar: 'ar-AE-FatimaNeural',
  bg: 'bg-BG-KalinaNeural',
  bn: 'bn-BD-NabanitaNeural',
  bs: 'bs-BA-VesnaNeural',
  ca: 'ca-ES-JoanaNeural',
  cs: 'cs-CZ-VlastaNeural',
  cy: 'cy-GB-NiaNeural',
  da: 'da-DK-ChristelNeural',
  de: 'de-DE-KatjaNeural',
  el: 'el-GR-AthinaNeural',
  et: 'et-EE-AnuNeural',
  fa: 'fa-IR-DilaraNeural',
  fi: 'fi-FI-SelmaNeural',
  fr: 'fr-FR-DeniseNeural',
  he: 'he-IL-HilaNeural',
  hi: 'hi-IN-SwaraNeural',
  hr: 'hr-HR-GabrijelaNeural',
  hu: 'hu-HU-NoemiNeural',
  id: 'id-ID-GadisNeural',
  is: 'is-IS-GudrunNeural',
  it: 'it-IT-ElsaNeural',
  ja: 'ja-JP-NanamiNeural',
  ko: 'ko-KR-SunHiNeural',
  lt: 'lt-LT-OnaNeural',
  lv: 'lv-LV-EveritaNeural',
  ms: 'ms-MY-YasminNeural',
  mt: 'mt-MT-GraceNeural',
  mww: null, // no Azure voice
  nb: 'nb-NO-PernilleNeural',
  nl: 'nl-NL-FennaNeural',
  pl: 'pl-PL-AgnieszkaNeural',
  pt: 'pt-BR-FranciscaNeural',
  ro: 'ro-RO-AlinaNeural',
  ru: 'ru-RU-SvetlanaNeural',
  sk: 'sk-SK-ViktoriaNeural',
  sl: 'sl-SI-PetraNeural',
  'sr-Latn': 'sr-Latn-RS-SophieNeural',
  sv: 'sv-SE-SofieNeural',
  sw: 'sw-KE-ZuriNeural',
  ta: 'ta-IN-PallaviNeural',
  th: 'th-TH-PremwadeeNeural',
  'tlh-Latn': null, // no Azure voice
  tr: 'tr-TR-EmelNeural',
  uk: 'uk-UA-PolinaNeural',
  ur: 'ur-IN-GulNeural',
  vi: 'vi-VN-HoaiMyNeural',
  'zh-Hans': 'zh-CN-XiaoxiaoNeural',
};

/** Same normalization as the examples map keys (examples/index.ts `normTerm`). */
export const normTerm = (s: string): string => s.normalize('NFC').trim().toLowerCase();

/** `prefixWord` + `displayTarget`, as the app renders a sense ("la mosca"). */
export const senseDisplayWord = (displayTarget: string, prefixWord?: string | null): string =>
  prefixWord ? `${prefixWord} ${displayTarget}` : displayTarget;

/** 'en-US-JennyNeural' → 'en-US'; 'sr-Latn-RS-SophieNeural' → 'sr-Latn-RS'. */
export const voiceLocale = (voice: string): string => voice.split('-').slice(0, -1).join('-');

export const xmlEscape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export const buildSsml = (voice: string, text: string): string =>
  `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${voiceLocale(voice)}">` +
  `<voice name="${voice}">` +
  `<mstts:silence type="Leading-exact" value="${SILENCE.leadingMs}ms"/>` +
  `<mstts:silence type="Tailing-exact" value="${SILENCE.trailingMs}ms"/>` +
  `${xmlEscape(text)}</voice></speak>`;

/** What gets SHA-256'd into the clip's key: same text + same voice + same
 *  template = one clip, whichever cache row asked for it (27 §5.3). */
export const hashInput = (voice: string, text: string): string => `${SSML_VERSION}|${voice}|${text.normalize('NFC')}`;

export type PronounceSide = 'source' | 'target';

export interface PronounceRow {
  source_text: string;
  display_source: string;
  translation: string | null;
  prefix_word?: string | null;
  alt_translations?: { normalizedTarget?: string; displayTarget?: string; prefixWord?: string | null }[] | null;
  source_lang: string;
  target_lang: string;
  gate_status: string;
}

export type Resolution =
  | { ok: true; text: string; lang: string; voice: string }
  | { ok: false; status: 400 | 404 | 422; error: string; reason?: 'no_voice' | 'echo' };

/** Resolve a press to the exact text + voice to speak, from the ROW (never the
 *  request), with the same sense validation as the examples function — so a
 *  client can never make us synthesize an arbitrary string (27 §5.4 step 3). */
export function resolveSpeech(row: PronounceRow | null, side: unknown, senseKey?: unknown): Resolution {
  if (row == null || row.gate_status !== 'allowed') return { ok: false, status: 404, error: 'unknown translation' };
  if (side !== 'source' && side !== 'target') return { ok: false, status: 400, error: 'bad side' };
  if (senseKey != null && typeof senseKey !== 'string') return { ok: false, status: 400, error: 'senseKey must be a string' };

  let text: string;
  let lang: string;
  if (side === 'source') {
    text = row.display_source;
    lang = row.source_lang;
  } else {
    const translation = row.translation ?? '';
    const primaryKey = normTerm(translation);
    const wanted = typeof senseKey === 'string' && senseKey.trim() !== '' ? normTerm(senseKey) : primaryKey;
    if (wanted === primaryKey) {
      text = senseDisplayWord(translation, row.prefix_word);
    } else {
      const alt = (row.alt_translations ?? []).find((s) => normTerm(s.normalizedTarget ?? s.displayTarget ?? '') === wanted);
      if (alt == null) return { ok: false, status: 400, error: 'unknown sense' };
      text = senseDisplayWord(alt.displayTarget ?? alt.normalizedTarget ?? '', alt.prefixWord);
    }
    // An untranslated pass-through (the target equals the source) is the echo
    // the result-quality gate already marks unsaveable (16 §2). Never voice it.
    if (wanted === row.source_text) return { ok: false, status: 422, error: 'not speakable', reason: 'echo' };
    lang = row.target_lang;
  }

  if (text.trim() === '') return { ok: false, status: 404, error: 'unknown translation' };
  const voice = VOICE_FOR[lang] ?? null;
  if (voice == null) return { ok: false, status: 422, error: 'not speakable', reason: 'no_voice' };
  return { ok: true, text: text.normalize('NFC'), lang, voice };
}
