// The post-edit Word List row patch (useSetCardTargetOverride). The cache is
// patched rather than refetched (data-perf audit), so whatever this returns is
// what the user sees until the next refetch — the «щербина» → "notch" report
// showed two bugs here: the edit replaced the wrong side, and the original's
// reading ("Shcherbina") stayed next to it.
import type { WordListItem } from '@/data/DataSource';
import { shownTranslation, translatedWord, withTranslationOverride } from '@/lib/translationOverride';

const base: WordListItem = {
  id: 'c1',
  translationId: 't1',
  senseTarget: 'дом',
  native: 'house',
  target: 'дом',
  targetOverride: null,
  originalTranslation: 'дом',
  translationSide: 'target',
  pos: 'noun',
  example: '',
  exampleTranslation: '',
  provider: 'azure_dictionary',
  stability: 1,
  reps: 0,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  dueAt: new Date('2026-12-01T00:00:00Z'),
  suspended: false,
  targetLang: 'ru',
  nativeLang: 'en',
  targetRomanization: 'dom',
  originalTranslationRomanization: 'dom',
  targetPronounce: { translationId: 't1', side: 'target', senseKey: 'дом' },
};

// Looked up RU→EN: the learning word is the user's own search term, and the
// dictionary's translation is the English gloss.
const flipped: WordListItem = {
  ...base,
  native: 'Shcherbyna',
  target: 'щербина',
  originalTranslation: 'Shcherbyna',
  translationSide: 'native',
  targetRomanization: 'shcherbina',
  targetPronounce: { translationId: 't1', side: 'source' },
};
const { originalTranslationRomanization: _none, ...flippedLatinGloss } = flipped;

describe('withTranslationOverride, native→learning row (the edit is the learning word)', () => {
  it('an edit: the speaker voices the edited text (card id), the old reading is hidden', () => {
    const w = withTranslationOverride(base, 'c1', 'домик');
    expect(w.target).toBe('домик');
    expect(w.native).toBe('house');
    expect(w.targetOverride).toBe('домик');
    expect(w.targetPronounce).toEqual({ translationId: 't1', side: 'target', senseKey: 'дом', cardId: 'c1', edited: 'домик' });
    expect(w.targetRomanization).toBeUndefined();
    expect(w.originalTranslationRomanization).toBe('dom');
  });

  it('a second edit re-keys the clip (never replays the first edit)', () => {
    const w = withTranslationOverride(withTranslationOverride(base, 'c1', 'домик'), 'c1', 'домишко');
    expect(w.targetPronounce).toMatchObject({ cardId: 'c1', edited: 'домишко' });
  });

  it('a reset: back to the row’s word, ref and reading', () => {
    const w = withTranslationOverride(withTranslationOverride(base, 'c1', 'домик'), 'c1', null);
    expect(w.target).toBe('дом');
    expect(w.targetOverride).toBeNull();
    expect(w.targetPronounce).toEqual({ translationId: 't1', side: 'target', senseKey: 'дом' });
    expect(w.targetRomanization).toBe('dom');
  });

  it('a row with no speaker (no voice for the language) never gains one', () => {
    const { targetPronounce: _p, ...noVoice } = base;
    expect(withTranslationOverride(noVoice, 'c1', 'Qapla’').targetPronounce).toBeUndefined();
  });
});

describe('withTranslationOverride, flipped row (the edit is the native gloss)', () => {
  it('an edit replaces the gloss; the headword keeps its reading and its plain speaker', () => {
    const w = withTranslationOverride(flippedLatinGloss, 'c1', 'notch');
    expect(w.native).toBe('notch');
    expect(w.target).toBe('щербина');
    expect(w.targetRomanization).toBe('shcherbina');
    // No card id: the server would read the English edit in a Russian voice.
    expect(w.targetPronounce).toEqual({ translationId: 't1', side: 'source' });
  });

  it('a non-Latin gloss: an edit hides its reading, a reset restores it', () => {
    const ja = { ...flipped, nativeRomanization: 'ie', originalTranslationRomanization: 'ie' };
    const edited = withTranslationOverride(ja, 'c1', '住宅');
    expect(edited.nativeRomanization).toBeUndefined();
    expect(withTranslationOverride(edited, 'c1', null).nativeRomanization).toBe('ie');
  });

  it('a reset restores the gloss and leaves the headword alone', () => {
    expect(withTranslationOverride({ ...flippedLatinGloss, native: 'notch', targetOverride: 'notch' }, 'c1', null)).toMatchObject({
      native: 'Shcherbyna',
      target: 'щербина',
      targetOverride: null,
      targetRomanization: 'shcherbina',
    });
  });
});

describe('shownTranslation / translatedWord', () => {
  it('read the side the translation is on, and the other one', () => {
    expect([shownTranslation(base), translatedWord(base)]).toEqual(['дом', 'house']);
    expect([shownTranslation(flipped), translatedWord(flipped)]).toEqual(['Shcherbyna', 'щербина']);
  });
});
