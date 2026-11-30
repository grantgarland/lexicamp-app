// Tier-0 capture gate tests (16 §2). This is the user-facing edge of the gate;
// the same rules re-run in the Edge Function, so these cases double as the
// spec for that implementation.
import { readFileSync } from 'fs';
import { join } from 'path';

import { captureRulesFor, evaluateCaptureInput, graphemeCount, isLongEnoughToLookUp, minLookupLength, normalizeCaptureInput } from '../capture';

const en = (raw: string) => evaluateCaptureInput(raw, 'en');

describe('normalizeCaptureInput', () => {
  it('trims, collapses whitespace, lowercases the key, keeps display casing', () => {
    expect(normalizeCaptureInput('  Speed   Bump ')).toEqual({ normalized: 'speed bump', display: 'Speed Bump' });
  });

  it('applies NFC so composed/decomposed accents share one cache key', () => {
    const composed = 'árbol'; // U+00E1
    const decomposed = 'árbol'; // a + combining acute
    expect(normalizeCaptureInput(decomposed).normalized).toBe(normalizeCaptureInput(composed).normalized);
  });

  it('sheds wrapping quotes/brackets and trailing punctuation', () => {
    expect(normalizeCaptureInput('"perro"').normalized).toBe('perro');
    expect(normalizeCaptureInput('¿Dónde?').normalized).toBe('dónde');
    expect(normalizeCaptureInput('(fly)').normalized).toBe('fly');
    expect(normalizeCaptureInput('run.').normalized).toBe('run');
  });

  it('strips zero-width and control characters', () => {
    expect(normalizeCaptureInput('fl​y').normalized).toBe('fly');
  });
});

describe('evaluateCaptureInput — accepts vocabulary', () => {
  it.each([
    'fly',
    'árbol',
    'speed bump',
    'buenos días', // multi-word greeting
    'echar de menos', // 3-token idiom
    "s'il vous plaît", // internal apostrophe
    'well-being', // hyphenated
  ])('accepts %s', (input) => {
    expect(en(input).ok).toBe(true);
  });

  it('accepts exactly the max word count (5)', () => {
    expect(en('to make a long story').ok).toBe(true);
  });
});

describe('evaluateCaptureInput — rejects non-vocabulary', () => {
  it('rejects empty / whitespace / punctuation-only input', () => {
    expect(en('')).toEqual({ ok: false, reason: 'empty' });
    expect(en('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(en('"..."')).toEqual({ ok: false, reason: 'empty' });
  });

  it('rejects sentence-like input (internal punctuation)', () => {
    expect(en('I went to the store, and then I came home')).toMatchObject({ ok: false });
    expect(en('Hello. How are you')).toEqual({ ok: false, reason: 'sentence_like' });
    expect(en('wait; see')).toEqual({ ok: false, reason: 'sentence_like' });
  });

  it('rejects > max words even without punctuation', () => {
    expect(en('the quick brown fox jumps over')).toEqual({ ok: false, reason: 'too_many_words' });
  });

  it('rejects > 100 chars (Azure dictionary per-item limit)', () => {
    expect(en('a'.repeat(101))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('rejects URLs, emails, handles, digits, emoji-only', () => {
    expect(en('https://example.com')).toEqual({ ok: false, reason: 'not_a_word' });
    expect(en('see www.example.com now')).toEqual({ ok: false, reason: 'not_a_word' });
    expect(en('user@mail.com')).toEqual({ ok: false, reason: 'not_a_word' });
    expect(en('hey @someone')).toEqual({ ok: false, reason: 'not_a_word' });
    expect(en('12345')).toEqual({ ok: false, reason: 'not_a_word' });
    expect(en('🔥🔥🔥')).toEqual({ ok: false, reason: 'not_a_word' });
  });
});

describe('evaluateCaptureInput — unspaced scripts', () => {
  it('gates Japanese on grapheme count, not words', () => {
    expect(evaluateCaptureInput('猫', 'ja').ok).toBe(true);
    expect(evaluateCaptureInput('ありがとうございます', 'ja').ok).toBe(true); // 10 graphemes
    expect(evaluateCaptureInput('これはとてもながいぶんしょうですよね', 'ja')).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });

  it('resolves zh-Hans to the zh unspaced rules', () => {
    expect(captureRulesFor('zh-Hans').unspaced).toBe(true);
    expect(captureRulesFor('es').unspaced).toBe(false);
  });
});

describe('evaluateCaptureInput — script consistency (wrong_script)', () => {
  it('rejects wrong-direction input: Latin text while translating FROM a non-Latin language', () => {
    // The reported bug: AR→EN with an English word. Caught client-side, pre-API.
    expect(evaluateCaptureInput('rat', 'ar')).toEqual({ ok: false, reason: 'wrong_script' });
    expect(evaluateCaptureInput('hello', 'ru')).toEqual({ ok: false, reason: 'wrong_script' });
    expect(evaluateCaptureInput('word', 'ja')).toEqual({ ok: false, reason: 'wrong_script' });
  });

  it('accepts input written in the source language’s own script', () => {
    expect(evaluateCaptureInput('قط', 'ar').ok).toBe(true); // Arabic
    expect(evaluateCaptureInput('по большому счёту', 'ru').ok).toBe(true); // Cyrillic multi-word
    expect(evaluateCaptureInput('γεια', 'el').ok).toBe(true); // Greek
    expect(evaluateCaptureInput('猫', 'ja').ok).toBe(true); // Japanese kanji
  });

  it('does not fire for Latin-script pairs (dictionary is the authority there)', () => {
    expect(en('perro').ok).toBe(true);
    expect(evaluateCaptureInput('perro', 'es').ok).toBe(true);
  });

  it('passes mixed-script input if it contains at least one letter in the source script', () => {
    // Japanese with an embedded Latin loanword still reads as Japanese.
    expect(evaluateCaptureInput('猫cafe', 'ja').ok).toBe(true);
  });
});

// ── One-character searches (27 P8 QA, 2026-11-30) ────────────────────────────
// The screen used to require 2 characters everywhere, so 水 (water) in a ZH→EN
// search never looked up and "Translating…" spun forever.
describe('isLongEnoughToLookUp / minLookupLength', () => {
  it('one character is a whole word in Chinese, Japanese and Korean', () => {
    expect(isLongEnoughToLookUp('水', 'zh-Hans')).toBe(true);
    expect(isLongEnoughToLookUp('猫', 'ja')).toBe(true);
    expect(isLongEnoughToLookUp('め', 'ja')).toBe(true);
    expect(isLongEnoughToLookUp('물', 'ko')).toBe(true);
    expect([minLookupLength('zh-Hans'), minLookupLength('ja'), minLookupLength('ko')]).toEqual([1, 1, 1]);
  });

  it('elsewhere one letter is still a word being typed (B15: lookups cost Azure calls)', () => {
    expect(isLongEnoughToLookUp('a', 'en')).toBe(false);
    expect(isLongEnoughToLookUp('д', 'ru')).toBe(false);
    expect(isLongEnoughToLookUp('ب', 'ar')).toBe(false);
    expect(isLongEnoughToLookUp('ก', 'th')).toBe(false);
    expect(isLongEnoughToLookUp('he', 'en')).toBe(true);
    expect(minLookupLength('en')).toBe(2);
  });

  it('counts characters, not UTF-16 units: one supplementary-plane Han character is one', () => {
    expect('𠀋'.length).toBe(2);
    expect(graphemeCount('𠀋', 'zh-Hans')).toBe(1);
    // …so an English query of one such unit pair can't sneak past the 2-letter rule.
    expect(isLongEnoughToLookUp('𠀋', 'en')).toBe(false);
  });

  it('a one-character CJK word also passes the gate itself', () => {
    expect(evaluateCaptureInput('水', 'zh-Hans')).toEqual({ ok: true, normalized: '水', display: '水' });
  });
});

describe('SearchScreen uses the per-script minimum (source contract)', () => {
  const src = readFileSync(join(__dirname, '../../screens/SearchScreen.tsx'), 'utf8');

  it('gates lookups on isLongEnoughToLookUp, never a bare q.length', () => {
    expect(src).toContain('!isLongEnoughToLookUp(q, langs.sourceCode)');
    expect(src).not.toMatch(/q\.length\s*(<|>=)\s*2/);
  });

  it('too-short input gets a hint, not the endless "Translating…" skeleton', () => {
    expect(src).toMatch(/tooShort\s*\?\s*'short'/);
    expect(src).toContain("t('search.tooShort')");
  });
});
