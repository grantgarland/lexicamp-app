// The post-edit Word List row patch (useSetCardTargetOverride). The cache is
// patched rather than refetched, so whatever this returns is what the user
// sees until the next refetch — the «щербина» → "notch" report showed both
// halves of the bug here: the edit replaced the wrong side, and the original's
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

describe('withTranslationOverride', () => {
  it('native→learning row: the edit replaces the headword and hides its stale reading and speaker', () => {
    const w = withTranslationOverride(base, 'домик');
    expect(w.target).toBe('домик');
    expect(w.native).toBe('house');
    expect(w.targetOverride).toBe('домик');
    expect(w.targetRomanization).toBeUndefined();
    expect(w.targetPronounce).toBeUndefined();
  });

  it('flipped row: the edit replaces the gloss; the headword keeps its reading and speaker', () => {
    const w = withTranslationOverride(flipped, 'notch');
    expect(w.native).toBe('notch');
    expect(w.target).toBe('щербина');
    expect(w.targetRomanization).toBe('shcherbina');
    expect(w.targetPronounce).toEqual({ translationId: 't1', side: 'source' });
  });

  it('flipped row: an edited non-Latin gloss drops its stale reading', () => {
    const w = withTranslationOverride({ ...flipped, nativeRomanization: 'ie' }, '住宅');
    expect(w.nativeRomanization).toBeUndefined();
  });

  it('a reset restores the original text on the same side', () => {
    expect(withTranslationOverride({ ...flipped, native: 'notch', targetOverride: 'notch' }, null)).toMatchObject({
      native: 'Shcherbyna',
      target: 'щербина',
      targetOverride: null,
    });
    expect(withTranslationOverride({ ...base, target: 'домик', targetOverride: 'домик' }, null)).toMatchObject({
      target: 'дом',
      targetOverride: null,
    });
  });
});

describe('shownTranslation / translatedWord', () => {
  it('read the side the translation is on, and the other one', () => {
    expect([shownTranslation(base), translatedWord(base)]).toEqual(['дом', 'house']);
    expect([shownTranslation(flipped), translatedWord(flipped)]).toEqual(['Shcherbyna', 'щербина']);
  });
});
