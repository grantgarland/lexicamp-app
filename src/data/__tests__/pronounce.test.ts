// Spec 27 §5 — the pronounce Edge Function. The pure core is imported directly
// (supabase/functions/_shared/pronounce.ts); the handler's ordering — what is
// free, what can spend money, and in which order — is pinned as source text,
// the house pattern for supabase/functions/ (lookupRateLimitContract.test.ts).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { LANGUAGES } from '@/constants/languages';

import {
  SILENCE,
  SSML_VERSION,
  VOICE_FOR,
  buildSsml,
  hashInput,
  resolveSpeech,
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
    // v2 (2026-11-30): the silence-trimmed template. Bumping the version is what
    // keeps a v2 press from being served a padded v1 clip from the cache.
    expect(SSML_VERSION).toBe('v2');
    expect(hashInput('ru-RU-SvetlanaNeural', 'дом')).toBe('v2|ru-RU-SvetlanaNeural|дом');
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
    expect(fn).toMatch(/const GLOBAL_LIMIT_PER_MINUTE = 15;/);
    expect(fn).toMatch(/const GLOBAL_LIMIT_PER_HOUR = 600;/);
    expect(fn).toMatch(/\{ 'Retry-After': String\(retryAfterSeconds\) \}/);
  });

  it('never logs the Speech key or the request headers', () => {
    expect(fn).not.toMatch(/console\.\w+\([^)]*AZURE_SPEECH_KEY/);
    expect(fn).not.toMatch(/console\.\w+\([^)]*headers/);
  });
});

// The press-only rule's server half (27 §7): Speech is touched by exactly one
// function. If translate or examples ever start synthesizing, this goes red.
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
