// Spec 27 §3 display rules as truth tables. Every surface decides "speaker?" and
// "romanization line?" through these predicates, so the rules are pinned here.
import { pronounceErrorFrom } from '@/data/pronounceError';
import {
  isSpeakable,
  pronounceRefKey,
  romanizationFor,
  romanizationOf,
  shouldRomanize,
} from '@/domain/pronunciation';

describe('isSpeakable (rule 1, R3, rule 3, rule 5)', () => {
  const base = { lang: 'ru', learningLang: 'ru', valid: true };

  it('valid learning-language text with a voice → speaker', () => {
    expect(isSpeakable(base)).toBe(true);
  });

  it('R3: the native side never gets a speaker', () => {
    expect(isSpeakable({ ...base, lang: 'en' })).toBe(false);
  });

  it('rule 1: invalid text (rejected row, unsaveable sense) → none', () => {
    expect(isSpeakable({ ...base, valid: false })).toBe(false);
  });

  it('rule 5 (revised 2026-11-30): an edited answer is speakable; the ref carries the card', () => {
    expect(isSpeakable(base)).toBe(true);
    const ref = { translationId: 't', side: 'target' as const, cardId: 'c1', edited: 'домик' };
    expect(pronounceRefKey(ref)).toEqual(['pronunciation', 't', 'target', null, 'c1', 'домик']);
    // Re-editing the same card must not reuse the previous edit's clip.
    expect(pronounceRefKey({ ...ref, edited: 'домишко' })).not.toEqual(pronounceRefKey(ref));
    expect(pronounceRefKey({ translationId: 't', side: 'target' })).toEqual(['pronunciation', 't', 'target', null, null, null]);
  });

  it('rule 3: Klingon and Hmong Daw have no voice', () => {
    expect(isSpeakable({ ...base, lang: 'tlh-Latn', learningLang: 'tlh-Latn' })).toBe(false);
    expect(isSpeakable({ ...base, lang: 'mww', learningLang: 'mww' })).toBe(false);
  });

  it('unknown languages fail closed', () => {
    expect(isSpeakable({ ...base, lang: undefined })).toBe(false);
    expect(isSpeakable({ ...base, learningLang: null })).toBe(false);
    expect(isSpeakable({ ...base, lang: 'xx', learningLang: 'xx' })).toBe(false);
  });
});

describe('shouldRomanize (rule 1, R4, R6, rule 5)', () => {
  const base = { lang: 'ru', nativeLang: 'en', romanization: 'dom' };

  it('non-Latin, not native, stored → shown', () => {
    expect(shouldRomanize(base)).toBe(true);
    expect(romanizationFor(base)).toBe('dom');
  });

  it('R4: never the user’s own native language', () => {
    expect(shouldRomanize({ ...base, nativeLang: 'ru' })).toBe(false);
  });

  it('Latin scripts never (Spanish, Serbian-Latin, Klingon)', () => {
    for (const lang of ['es', 'sr-Latn', 'tlh-Latn']) expect(shouldRomanize({ ...base, lang })).toBe(false);
  });

  it('R6: the "Show romanization" pref turns it off; default is on', () => {
    expect(shouldRomanize({ ...base, prefOn: false })).toBe(false);
    expect(shouldRomanize({ ...base, prefOn: undefined })).toBe(true);
  });

  it('nothing stored (NULL row, blank) → nothing', () => {
    expect(shouldRomanize({ ...base, romanization: null })).toBe(false);
    expect(shouldRomanize({ ...base, romanization: '  ' })).toBe(false);
    expect(romanizationFor({ ...base, romanization: undefined })).toBeUndefined();
  });

  it('rule 1 + rule 5: invalid or override text → nothing', () => {
    expect(shouldRomanize({ ...base, valid: false })).toBe(false);
    expect(shouldRomanize({ ...base, overridden: true })).toBe(false);
  });

  it('every non-Latin registry language qualifies', () => {
    for (const lang of ['ar', 'fa', 'ur', 'bg', 'ru', 'uk', 'el', 'he', 'hi', 'bn', 'ta', 'th', 'ja', 'ko', 'zh-Hans']) {
      expect(shouldRomanize({ ...base, lang })).toBe(true);
    }
  });
});

describe('romanizationOf (03 translations_cache.romanization)', () => {
  const row = { v: 1, source: 'kastryulya', targets: { дом: 'dom', ковш: 'kovsh' } };

  it('reads the source side and target senses by normalized key', () => {
    expect(romanizationOf(row, 'source')).toBe('kastryulya');
    expect(romanizationOf(row, 'target', 'Дом')).toBe('dom');
    expect(romanizationOf(row, 'target', ' ковш ')).toBe('kovsh');
  });

  it('missing pieces read as nothing (NULL row, no sense key, unknown sense, empty)', () => {
    expect(romanizationOf(null, 'source')).toBeUndefined();
    expect(romanizationOf(row, 'target')).toBeUndefined();
    expect(romanizationOf(row, 'target', 'кот')).toBeUndefined();
    expect(romanizationOf({ v: 1, source: null, targets: {} }, 'source')).toBeUndefined();
  });
});

describe('pronounceRefKey', () => {
  it('is stable, and the primary sense keys the same with or without an explicit undefined', () => {
    expect(pronounceRefKey({ translationId: 't1', side: 'target' })).toEqual(['pronunciation', 't1', 'target', null, null, null]);
    expect(pronounceRefKey({ translationId: 't1', side: 'target', senseKey: undefined })).toEqual(['pronunciation', 't1', 'target', null, null, null]);
    expect(pronounceRefKey({ translationId: 't1', side: 'target', senseKey: 'ковш' })).toEqual(['pronunciation', 't1', 'target', 'ковш', null, null]);
  });
});

describe('pronounceErrorFrom (27 §5.4 responses → what the UI can do)', () => {
  it('429 → busy with the server’s honest wait', () => {
    const e = pronounceErrorFrom(429, { reason: 'service_busy', retryAfterSeconds: 44 });
    expect(e.kind).toBe('busy');
    expect(e.retryAfterSeconds).toBe(44);
  });

  it('422 (no voice / echo) → unavailable', () => {
    expect(pronounceErrorFrom(422, { reason: 'no_voice' }).kind).toBe('unavailable');
  });

  it('anything else → error', () => {
    for (const status of [400, 401, 404, 500, 503, undefined]) expect(pronounceErrorFrom(status, null).kind).toBe('error');
  });
});
