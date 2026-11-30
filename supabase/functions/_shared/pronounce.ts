// pronounce (shared core) — the pure half of spec 27 §5.4 (lexicamp-project).
//
// Everything the pronounce Edge Function decides BEFORE it spends money lives
// here: which text and voice a request resolves to (always from the cache row,
// never from the request), the content hash that keys the clip, and the SSML.
// PURE + PORTABLE on purpose — no Deno globals, no imports — so jest tests it
// directly (src/data/__tests__/pronounce.test.ts). Keep it import-free: a test
// importing this file pulls it into `tsc`, which rejects `.ts` import paths.

/** Clip version — part of every clip's hash. Bump it when the voice, rate
 *  (27 R7), SSML template OR the post-processing changes, so new presses
 *  regenerate cleanly instead of being served an older clip from the cache.
 *  Old clips are orphaned, which is harmless.
 *  v1 (2026-11-25): bare <voice>.
 *  v2 (2026-11-30): exact leading/trailing silence — honoured for only SOME words.
 *  v3 (2026-11-30): v2 + the trailing silence trimmed server-side (trimMp3Tail). */
export const SSML_VERSION = 'v3';

/** Azure pads every short utterance to a fixed 1.872 s: ~0.22 s of silence
 *  before the word and 1.1–1.3 s after it (measured on decoded v1 clips, 27
 *  §13). That delays the sound after a press and keeps the button "playing"
 *  long after the word ends. `mstts:silence` with the `-exact` types should
 *  replace the padding, but check-silence.ts showed Azure honours it for only
 *  some words (дом, house: yes; друг, горы, la mosca: no — deterministic, and
 *  the same in raw PCM). So it stays as a best effort, and the tail is ALSO
 *  trimmed server-side: see speechEndSeconds + trimMp3Tail. A short tail keeps
 *  the word's release from being clipped. */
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
  | { ok: true; text: string; lang: string; voice: string; override?: true }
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

// ── Edited answers (27 §3 rule 5, revised 2026-11-30) ───────────────────────
// A Premium user can replace a card's dictionary translation (Edit Translations,
// card_target_overrides) — the row's target side. When that is the learning word
// (a native→learning lookup), the speaker voices THEIR text, not the original.
// The text still never comes from the request: the handler reads it from the
// caller's own card row (cards.user_id = the JWT's sub) and passes it here. The
// voice stays the one resolveSpeech picked for the row's side, so an edit is
// read in the language being studied. Same 1–120 char bound as the table's
// check constraint, re-checked here so a schema drift can't widen what we pay for.
export const OVERRIDE_MAX_CHARS = 120;

/** The embedded card_target_overrides row's text, or null. PostgREST returns a
 *  1-1 embed as an object but a to-many-shaped one as an array; accept both
 *  (mirrors mappers.overrideText in the app). */
export function overrideTextOf(o: unknown): string | null {
  const row = Array.isArray(o) ? o[0] : o;
  const text = (row as { target_text?: unknown } | null | undefined)?.target_text;
  if (typeof text !== 'string') return null;
  const trimmed = text.normalize('NFC').trim();
  return trimmed === '' ? null : trimmed;
}

/** Swap a resolved press's text for the card's edited text. No edit (null, or
 *  cleared since the client last loaded) keeps the original, so a stale client
 *  still gets a sensible clip.
 *
 *  Only on the row's TARGET side: an override replaces the dictionary's
 *  translation, which is always the row's target. On a learning→native lookup
 *  that translation is the user's NATIVE gloss and the learning word is the
 *  row's source, so voicing the edit there would read the gloss in the learning
 *  language's voice ("notch" in a Russian voice, 2026-12-04). The app never sends
 *  a cardId for such a press; this makes the server agree. */
export function applyOverride(res: Resolution, override: string | null, side: unknown): Resolution {
  if (!res.ok || override == null || side !== 'target') return res;
  const text = override.normalize('NFC').trim();
  if (text === '') return res;
  if ([...text].length > OVERRIDE_MAX_CHARS) return { ok: false, status: 422, error: 'not speakable' };
  return { ...res, text, override: true };
}

// ── Trailing-silence trim (v3) ───────────────────────────────────────────────
// The MP3's "silent" tail is low-level noise the encoder still spends bits on,
// so it can't be found in the MP3 itself. Instead the function also asks Azure
// for the same SSML as raw PCM, finds where speech ends there, and cuts the MP3
// at the matching frame boundary. Cutting from the END is safe for MP3 (a frame
// may borrow bits from EARLIER frames via the bit reservoir, never later ones);
// the short leading silence is left alone for the same reason.

/** Speech counts as over once samples stay under this fraction of the peak. */
export const SPEECH_THRESHOLD = 0.05;
/** MP3 starts later than PCM (encoder/decoder delay ≈ 52 ms measured: 1.872 s
 *  MP3 vs 1.820 s PCM for the same padded word). Added to the cut point so the
 *  trim can never eat into the word. */
export const MP3_OFFSET_SEC = 0.06;

/** End of speech, in seconds, in a RIFF/WAVE 16-bit PCM clip (the
 *  `riff-24khz-16bit-mono-pcm` format). null if the bytes aren't a WAVE file we
 *  understand or contain no sound — callers then keep the untrimmed MP3. */
export function speechEndSeconds(wav: Uint8Array): number | null {
  if (wav.length < 44) return null;
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const tag = (o: number) => String.fromCharCode(wav[o], wav[o + 1], wav[o + 2], wav[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let off = 12;
  while (off + 8 <= wav.length) {
    const id = tag(off);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (id === 'fmt ') {
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      if (bits !== 16 || channels < 1 || sampleRate <= 0) return null;
      const end = Math.min(body + size, wav.length);
      const frameBytes = 2 * channels;
      const n = Math.floor((end - body) / frameBytes);
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(view.getInt16(body + i * frameBytes, true)));
      if (peak === 0) return null;
      const threshold = peak * SPEECH_THRESHOLD;
      for (let i = n - 1; i >= 0; i--) {
        if (Math.abs(view.getInt16(body + i * frameBytes, true)) > threshold) return i / sampleRate;
      }
      return null;
    }
    off = body + size + (size % 2); // chunks are word-aligned
  }
  return null;
}

/** Byte offset just past each MPEG audio (Layer III) frame, in order, after an
 *  optional ID3v2 tag. Stops at the first byte that isn't a frame header, so
 *  trailing junk is never counted. Also returns seconds per frame. */
export function mp3FrameEnds(mp3: Uint8Array): { ends: number[]; frameSec: number } | null {
  let i = 0;
  if (mp3.length >= 10 && mp3[0] === 0x49 && mp3[1] === 0x44 && mp3[2] === 0x33) {
    i = 10 + (((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f));
  }
  // kbps by [mpeg1 ? 0 : 1][index], Layer III
  const BITRATES = [
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  ];
  const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  const ends: number[] = [];
  let frameSec = 0;
  while (i + 4 <= mp3.length) {
    if (mp3[i] !== 0xff || (mp3[i + 1] & 0xe0) !== 0xe0) break;
    const version = (mp3[i + 1] >> 3) & 3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
    const layer = (mp3[i + 1] >> 1) & 3; // 1 = Layer III
    const brIndex = mp3[i + 2] >> 4;
    const srIndex = (mp3[i + 2] >> 2) & 3;
    const padding = (mp3[i + 2] >> 1) & 1;
    if (version === 1 || layer !== 1 || brIndex === 0 || brIndex === 15 || srIndex === 3) break;
    const mpeg1 = version === 3;
    const bitrate = BITRATES[mpeg1 ? 0 : 1][brIndex] * 1000;
    const rate = RATES[version][srIndex];
    const size = Math.floor(((mpeg1 ? 144 : 72) * bitrate) / rate) + padding;
    if (size <= 4 || i + size > mp3.length) break;
    frameSec = (mpeg1 ? 1152 : 576) / rate;
    i += size;
    ends.push(i);
  }
  return ends.length > 0 ? { ends, frameSec } : null;
}

/** Cut the MP3 just after `cutSec` (+ the MP3 offset), on a frame boundary.
 *  Returns the original bytes whenever anything is off — a failed trim must
 *  never cost the user their clip. */
export function trimMp3Tail(mp3: Uint8Array, cutSec: number): Uint8Array {
  if (!(cutSec > 0)) return mp3;
  const parsed = mp3FrameEnds(mp3);
  if (parsed == null) return mp3;
  const keep = Math.ceil((cutSec + MP3_OFFSET_SEC) / parsed.frameSec) + 1; // +1: decoder overlap
  if (keep >= parsed.ends.length) return mp3;
  return mp3.slice(0, parsed.ends[keep - 1]);
}

