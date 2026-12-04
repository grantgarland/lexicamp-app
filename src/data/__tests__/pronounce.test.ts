// Spec 27 §5 — the pronounce Edge Function. The pure core is imported directly
// (supabase/functions/_shared/pronounce.ts); the handler's ordering — what is
// free, what can spend money, and in which order — is pinned as source text,
// the house pattern for supabase/functions/ (lookupRateLimitContract.test.ts).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { LANGUAGES } from '@/constants/languages';

import {
  MP3_OFFSET_SEC,
  OVERRIDE_MAX_CHARS,
  SILENCE,
  applyOverride,
  SSML_VERSION,
  VOICE_FOR,
  buildSsml,
  hashInput,
  mp3FrameEnds,
  overrideTextOf,
  resolveSpeech,
  speechEndSeconds,
  trimMp3Tail,
  voiceLocale,
  xmlEscape,
  type PronounceRow,
} from '../../../supabase/functions/_shared/pronounce';

const ROOT = join(__dirname, '..', '..', '..');

const ROW: PronounceRow = {
  source_text: 'fly',
  display_source: 'fly',
  translation: 'mosca',
  prefix_word: 'la',
  alt_translations: [{ normalizedTarget: 'volar', displayTarget: 'volar', prefixWord: null }],
  source_lang: 'en',
  target_lang: 'es',
  gate_status: 'allowed',
};

describe('resolveSpeech — text and voice come from the ROW, never the request', () => {
  it('target side, primary sense: speaks the determiner-included display word', () => {
    expect(resolveSpeech(ROW, 'target')).toEqual({ ok: true, text: 'la mosca', lang: 'es', voice: 'es-MX-DaliaNeural' });
  });

  it('target side, an alternate sense by its normalizedTarget', () => {
    expect(resolveSpeech(ROW, 'target', 'Volar')).toEqual({ ok: true, text: 'volar', lang: 'es', voice: 'es-MX-DaliaNeural' });
  });

  it('the primary sense can also be named explicitly', () => {
    expect(resolveSpeech(ROW, 'target', 'mosca')).toMatchObject({ ok: true, text: 'la mosca' });
  });

  it('source side speaks display_source in the source language', () => {
    expect(resolveSpeech(ROW, 'source')).toEqual({ ok: true, text: 'fly', lang: 'en', voice: 'en-US-JennyNeural' });
  });

  it('a sense the row does not have is refused: no arbitrary strings', () => {
    expect(resolveSpeech(ROW, 'target', 'anything the client likes')).toEqual({ ok: false, status: 400, error: 'unknown sense' });
  });

  it('rejected or missing rows are 404', () => {
    expect(resolveSpeech({ ...ROW, gate_status: 'rejected' }, 'target')).toMatchObject({ ok: false, status: 404 });
    expect(resolveSpeech(null, 'target')).toMatchObject({ ok: false, status: 404 });
  });

  it('a bad side or a non-string senseKey is 400', () => {
    expect(resolveSpeech(ROW, 'both')).toMatchObject({ ok: false, status: 400, error: 'bad side' });
    expect(resolveSpeech(ROW, 'target', 42)).toMatchObject({ ok: false, status: 400 });
  });

  it('an echo sense (target equals source) is 422 echo: never voiced', () => {
    const echo = { ...ROW, source_text: 'taco', display_source: 'taco', translation: 'taco', prefix_word: null };
    expect(resolveSpeech(echo, 'target')).toEqual({ ok: false, status: 422, error: 'not speakable', reason: 'echo' });
  });

  it('a language with no voice is 422 no_voice (Klingon, Hmong Daw)', () => {
    expect(resolveSpeech({ ...ROW, target_lang: 'tlh-Latn' }, 'target')).toMatchObject({ ok: false, status: 422, reason: 'no_voice' });
    expect(resolveSpeech({ ...ROW, source_lang: 'mww' }, 'source')).toMatchObject({ ok: false, status: 422, reason: 'no_voice' });
  });

  it('NFC-normalizes the text it returns (so the hash is stable)', () => {
    const decomposed = { ...ROW, translation: 'café', prefix_word: null, alt_translations: [] };
    const r = resolveSpeech(decomposed, 'target');
    expect(r.ok && r.text).toBe('café');
  });
});

describe('edited answers (27 §3 rule 5, revised 2026-11-30)', () => {
  const base = resolveSpeech(ROW, 'target');

  it('speaks the edited text with the voice resolved for the row', () => {
    const r = applyOverride(base, 'el moscardón', 'target');
    expect(r).toEqual({ ok: true, text: 'el moscardón', lang: 'es', voice: VOICE_FOR.es, override: true });
  });

  it('no edit (or one cleared since the client loaded) keeps the original word', () => {
    expect(applyOverride(base, null, 'target')).toEqual(base);
    expect(applyOverride(base, '   ', 'target')).toEqual(base);
  });

  it('a refused press stays refused: an edit never unlocks a missing voice or row', () => {
    const noVoice = resolveSpeech({ ...ROW, target_lang: 'tlh-Latn' }, 'target');
    expect(applyOverride(noVoice, 'Qapla’', 'target')).toEqual(noVoice);
    expect(applyOverride(resolveSpeech(null, 'target'), 'x', 'target')).toMatchObject({ ok: false, status: 404 });
  });

  it('trims, NFC-normalizes, and keeps the table’s 120-character bound', () => {
    expect(applyOverride(base, '  cafe\u0301 ', 'target')).toMatchObject({ text: 'café' });
    expect(applyOverride(base, 'a'.repeat(OVERRIDE_MAX_CHARS), 'target')).toMatchObject({ ok: true });
    expect(applyOverride(base, 'a'.repeat(OVERRIDE_MAX_CHARS + 1), 'target')).toMatchObject({ ok: false, status: 422 });
  });

  it('never voices an edit on the row’s SOURCE side (a flipped card’s edit is the native gloss)', () => {
    const source = resolveSpeech(ROW, 'source');
    expect(applyOverride(source, 'notch', 'source')).toEqual(source);
    expect(applyOverride(base, 'el moscardón', undefined)).toEqual(base);
  });

  it('reads the embedded override row in either PostgREST shape', () => {
    expect(overrideTextOf({ target_text: ' сахар ' })).toBe('сахар');
    expect(overrideTextOf([{ target_text: 'сахар' }])).toBe('сахар');
    expect(overrideTextOf(null)).toBeNull();
    expect(overrideTextOf([])).toBeNull();
    expect(overrideTextOf({ target_text: '  ' })).toBeNull();
  });
});

describe('clip key + SSML', () => {
  it('trims Azure’s fixed-length padding with EXACT silences, inside <voice> (27 §13)', () => {
    const ssml = buildSsml('ru-RU-SvetlanaNeural', 'дом');
    // -exact REPLACES the padding; plain Leading/Tailing would only add to it.
    expect(ssml).toContain('<mstts:silence type="Leading-exact"');
    expect(ssml).toContain('<mstts:silence type="Tailing-exact"');
    expect(ssml).toContain('xmlns:mstts="https://www.w3.org/2001/mstts"');
    expect(ssml.indexOf('<mstts:silence')).toBeGreaterThan(ssml.indexOf('<voice'));
    expect(SILENCE.leadingMs).toBeLessThanOrEqual(100);
    expect(SILENCE.trailingMs).toBeLessThanOrEqual(250);
  });

  it('the hash input carries the template version, the voice and the NFC text', () => {
    // v3 (2026-11-30): v2's exact-silence SSML + the server-side tail trim.
    // Bumping the version is what keeps a press from being served an older,
    // padded clip from the cache.
    expect(SSML_VERSION).toBe('v3');
    expect(hashInput('ru-RU-SvetlanaNeural', 'дом')).toBe('v3|ru-RU-SvetlanaNeural|дом');
    expect(hashInput('x', 'café')).toBe(hashInput('x', 'café'));
  });

  it('voiceLocale handles script-tagged locales', () => {
    expect(voiceLocale('en-US-JennyNeural')).toBe('en-US');
    expect(voiceLocale('sr-Latn-RS-SophieNeural')).toBe('sr-Latn-RS');
  });

  it('escapes the spoken text so a word can never break out of the SSML', () => {
    expect(xmlEscape(`<a & "b" 'c'>`)).toBe('&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;');
    expect(buildSsml('es-MX-DaliaNeural', 'la mosca')).toBe(
      '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="es-MX">' +
        '<voice name="es-MX-DaliaNeural">' +
        '<mstts:silence type="Leading-exact" value="50ms"/>' +
        '<mstts:silence type="Tailing-exact" value="150ms"/>' +
        'la mosca</voice></speak>',
    );
  });
});

describe('voice parity with src/constants/languages.ts', () => {
  it('VOICE_FOR matches the registry voice column exactly', () => {
    const fromRegistry = Object.fromEntries(LANGUAGES.map((l) => [l.code, l.voice]));
    expect(VOICE_FOR).toEqual(fromRegistry);
  });

  it('only Hmong Daw and Klingon lack a voice (27 §3 rule 3)', () => {
    expect(LANGUAGES.filter((l) => l.voice == null).map((l) => l.code).sort()).toEqual(['mww', 'tlh-Latn']);
  });

  it('every voice is a standard Neural voice for its own language (no HD, no mix-ups)', () => {
    for (const l of LANGUAGES) {
      if (l.voice == null) continue;
      expect(l.voice).toMatch(/^[a-z]{2,3}(-[A-Za-z]{4})?-[A-Z]{2}-[A-Za-z]+Neural$/);
      expect(l.voice.split('-')[0]).toBe(l.code === 'zh-Hans' ? 'zh' : l.code.split('-')[0]);
    }
  });

  it('R2: Spanish speaks Latin American Spanish', () => {
    expect(LANGUAGES.find((l) => l.code === 'es')?.voice).toBe('es-MX-DaliaNeural');
  });
});

describe('pronounce handler ordering (27 §5.4)', () => {
  const fn = readFileSync(join(ROOT, 'supabase/functions/pronounce/index.ts'), 'utf8');
  const at = (needle: string) => {
    const i = fn.indexOf(needle);
    if (i < 0) throw new Error(`missing in pronounce/index.ts: ${needle}`);
    return i;
  };

  it('resolves from the row, then serves cache hits before the kill switch and the rate limits', () => {
    const resolve = at('resolveSpeech(row as PronounceRow | null, body.side, body.senseKey)');
    const cacheHit = at("if (existing) return json({ url: publicUrl, cached: true });");
    const killSwitch = at("if (Deno.env.get('PRONOUNCE_ENABLED') !== '1')");
    const limits = at("const perMinute = await retryAfterFor({ user: userId, windowMs: 60_000, limit: RATE_LIMIT_PER_MINUTE });");
    const azure = at('tts.speech.microsoft.com/cognitiveservices/v1');
    expect(resolve).toBeLessThan(cacheHit);
    expect(cacheHit).toBeLessThan(killSwitch);
    expect(killSwitch).toBeLessThan(limits);
    expect(limits).toBeLessThan(azure);
  });

  it('an edited answer is read from the CALLER’S OWN card, before the cache lookup', () => {
    const card = at(".from('cards')\n      .select('translation_id, card_target_overrides(target_text)')");
    const owner = at(".eq('user_id', userId)");
    const sameRow = at('card.translation_id !== body.translationId');
    const apply = at('applyOverride(resolveSpeech(row as PronounceRow | null, body.side, body.senseKey), override, body.side)');
    const cacheHit = at("if (existing) return json({ url: publicUrl, cached: true });");
    expect(card).toBeLessThan(owner);
    expect(owner).toBeLessThan(sameRow);
    expect(sameRow).toBeLessThan(apply);
    expect(apply).toBeLessThan(cacheHit);
    expect(fn).toContain("text: fromOverride ? '' : text");
  });

  it('charges the rate-limit event only after the clip is stored and indexed', () => {
    const upload = at('.upload(path, audio');
    const index = at(".from('pronunciations')\n    .upsert(");
    const event = at("from('study_events').insert({ user_id: userId, event: EVENT");
    expect(upload).toBeLessThan(index);
    expect(index).toBeLessThan(event);
  });

  it('keeps the spec’s caps and the B15 429 contract', () => {
    expect(fn).toMatch(/const RATE_LIMIT_PER_MINUTE = 20;/);
    expect(fn).toMatch(/const RATE_LIMIT_PER_HOUR = 200;/);
    // v3: two Azure calls per new clip (MP3 + PCM guide) → 9/min stays under F0.
    expect(fn).toMatch(/const GLOBAL_LIMIT_PER_MINUTE = 9;/);
    expect(fn).toMatch(/const GLOBAL_LIMIT_PER_HOUR = 600;/);
    expect(fn).toMatch(/\{ 'Retry-After': String\(retryAfterSeconds\) \}/);
  });

  it('v3 trim: PCM guide after the MP3, before storing, and a failed trim keeps the clip', () => {
    const mp3Call = at("await synth('audio-24khz-48kbitrate-mono-mp3')");
    const pcmCall = at("await synth('riff-24khz-16bit-mono-pcm')");
    const trim = at('audio = trimMp3Tail(audio, end + SILENCE.trailingMs / 1000);');
    const upload = at('.upload(path, audio');
    expect(mp3Call).toBeLessThan(pcmCall);
    expect(pcmCall).toBeLessThan(trim);
    expect(trim).toBeLessThan(upload);
    // The PCM step is wrapped so it can never return an error to the user.
    const block = fn.slice(pcmCall - 200, upload);
    expect(block).toMatch(/try \{/);
    expect(block).toMatch(/kept untrimmed clip/);
    expect(block).not.toMatch(/return json\(/);
  });

  it('never logs the Speech key or the request headers', () => {
    expect(fn).not.toMatch(/console\.\w+\([^)]*AZURE_SPEECH_KEY/);
    expect(fn).not.toMatch(/console\.\w+\([^)]*headers/);
  });
});

// The press-only rule's server half (27 §7): Speech is touched by exactly one
// function. If translate or examples ever start synthesizing, this goes red.
describe('client request body (27 §5.4): ids only, never text', () => {
  const src = readFileSync(join(ROOT, 'src/data/supabase/SupabaseDataSource.ts'), 'utf8');
  const body = src.slice(src.indexOf("invoke('pronounce'"), src.indexOf("invoke('pronounce'") + 600);

  it('sends the card id for an edited answer', () => {
    expect(body).toContain('...(ref.cardId != null ? { cardId: ref.cardId } : {})');
  });

  it('never sends the on-screen text (`edited` only keys the clip memo)', () => {
    expect(body).not.toMatch(/edited/);
    expect(body).not.toMatch(/\btext\b/);
  });
});

describe('only pronounce talks to Azure Speech', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });

  it('AZURE_SPEECH_ and the TTS endpoint appear only under functions/pronounce/', () => {
    const offenders = walk(join(ROOT, 'supabase/functions')).filter((p) => {
      if (p.includes(`${join('functions', 'pronounce')}`)) return false;
      const src = readFileSync(p, 'utf8');
      return /AZURE_SPEECH_|tts\.speech\.microsoft\.com/.test(src);
    });
    expect(offenders).toEqual([]);
  });
});

// ── v3 trailing-silence trim ─────────────────────────────────────────────────
/** A RIFF/WAVE 16-bit mono file: `loud` samples at amplitude 10000 starting at
 *  `at`, the rest near-silent noise (±100), `total` samples at `rate` Hz. */
function wav(total: number, at: number, loud: number, rate = 24000): Uint8Array {
  const data = new Uint8Array(total * 2);
  const v = new DataView(data.buffer);
  for (let i = 0; i < total; i++) v.setInt16(i * 2, i >= at && i < at + loud ? (i % 2 ? 10000 : -10000) : (i % 7) - 3, true);
  const head = new Uint8Array(44);
  const h = new DataView(head.buffer);
  const put = (o: number, t: string) => [...t].forEach((c, k) => (head[o + k] = c.charCodeAt(0)));
  put(0, 'RIFF'); h.setUint32(4, 36 + data.length, true); put(8, 'WAVE');
  put(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  put(36, 'data'); h.setUint32(40, data.length, true);
  const out = new Uint8Array(44 + data.length);
  out.set(head); out.set(data, 44);
  return out;
}
/** `n` MPEG-2 Layer III frames, 24 kHz mono 48 kbps: 144 bytes and 24 ms each. */
const mp3 = (n: number) => {
  const f = new Uint8Array(144);
  f.set([0xff, 0xf3, 0x64, 0xc0]);
  const out = new Uint8Array(144 * n);
  for (let i = 0; i < n; i++) out.set(f, i * 144);
  return out;
};

describe('speechEndSeconds (PCM guide)', () => {
  it('finds the last sample above 5% of the peak', () => {
    // 1.82 s clip, speech from 0.2 s to 0.7 s, padded silence after — Azure's shape.
    expect(speechEndSeconds(wav(43680, 4800, 12000))!).toBeCloseTo(0.7, 3);
  });

  it('ignores low-level noise in the padding', () => {
    expect(speechEndSeconds(wav(24000, 0, 2400))!).toBeCloseTo(0.1, 3);
  });

  it('null for silence, non-WAVE bytes, or a format it doesn’t read', () => {
    const silent = wav(24000, 0, 0);
    silent.fill(0, 44); // digital silence: every sample 0
    expect(speechEndSeconds(silent)).toBeNull();
    expect(speechEndSeconds(mp3(3))).toBeNull();
    expect(speechEndSeconds(new Uint8Array(10))).toBeNull();
    const eightBit = wav(1000, 0, 500);
    new DataView(eightBit.buffer).setUint16(34, 8, true);
    expect(speechEndSeconds(eightBit)).toBeNull();
  });
});

describe('mp3FrameEnds / trimMp3Tail', () => {
  it('walks Azure’s frame layout: 24 ms frames, 144 bytes each', () => {
    const r = mp3FrameEnds(mp3(78))!;
    expect(r.ends).toHaveLength(78);
    expect(r.frameSec).toBeCloseTo(0.024, 6);
    expect(r.ends[0]).toBe(144);
  });

  it('skips an ID3v2 tag and stops at trailing junk', () => {
    const id3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 6, 1, 2, 3, 4, 5, 6]);
    const bytes = new Uint8Array([...id3, ...mp3(5), 0, 0, 0, 0, 0]);
    expect(mp3FrameEnds(bytes)!.ends).toHaveLength(5);
  });

  it('cuts on a frame boundary just after speech end + tail + the MP3 offset', () => {
    const clip = mp3(78); // 1.872 s, like a padded Azure clip
    const cut = 0.616 + SILENCE.trailingMs / 1000;
    const out = trimMp3Tail(clip, cut);
    const keep = Math.ceil((cut + MP3_OFFSET_SEC) / 0.024) + 1;
    expect(out.length).toBe(keep * 144);
    expect(out.length % 144).toBe(0);
    expect(out.length).toBeLessThan(clip.length);
  });

  it('never makes things worse: returns the original when there is nothing to cut or it can’t parse', () => {
    const short = mp3(10);
    expect(trimMp3Tail(short, 5)).toBe(short); // cut point beyond the end
    expect(trimMp3Tail(short, 0)).toBe(short);
    expect(trimMp3Tail(short, NaN)).toBe(short);
    const junk = new Uint8Array(500);
    expect(trimMp3Tail(junk, 0.2)).toBe(junk);
  });
});
