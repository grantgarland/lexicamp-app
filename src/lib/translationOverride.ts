// Edit Translations: which side of a Word List row an override lands on, and
// what the row looks like after the user sets or clears one. Pure, so the rule
// is unit-tested without the query client (__tests__/translationOverride.test.ts).
//
// An override replaces the DICTIONARY'S TRANSLATION, the text both edit sheets
// show. Rows are oriented so the learning language always leads, so that
// translation is `target` for a native→learning lookup and `native` for a
// learning→native one (`WordListItem.translationSide`). Before 2026-12-04 every
// override replaced `target`, so editing the English gloss of a RU→EN lookup
// («щербина»: "Shcherbyna" → "notch") overwrote the Russian headword instead.
import type { WordListItem } from '@/data/DataSource';

/** The text the dictionary's translation renders as today (override included). */
export function shownTranslation(w: Pick<WordListItem, 'target' | 'native' | 'translationSide'>): string {
  return w.translationSide === 'native' ? w.native : w.target;
}

/** The text that anchors the edit: the OTHER side, the word being translated. */
export function translatedWord(w: Pick<WordListItem, 'target' | 'native' | 'translationSide'>): string {
  return w.translationSide === 'native' ? w.target : w.native;
}

/** `text` null = "Reset to original". The edited side's reading describes the
 *  ORIGINAL word, so an edit hides it and a reset restores it from
 *  `originalTranslationRomanization` (27 rule 5). When the edited side is the
 *  learning word, the speaker follows the text too: an edit points it at the
 *  card (the server voices the edited words; `edited` only keys the client's
 *  clip memo), a reset points it back at the cache row. A flipped row's speaker
 *  belongs to the user's own search term and never moves. */
export function withTranslationOverride(w: WordListItem, cardId: string, text: string | null): WordListItem {
  const shown = text ?? w.originalTranslation;
  const reading = text == null ? w.originalTranslationRomanization : undefined;
  if (w.translationSide === 'native') {
    const { nativeRomanization: _stale, ...rest } = w;
    return { ...rest, targetOverride: text, native: shown, ...(reading != null ? { nativeRomanization: reading } : {}) };
  }
  const { targetRomanization: _stale, targetPronounce: pronounce, ...rest } = w;
  const rowRef =
    pronounce != null
      ? { translationId: pronounce.translationId, side: pronounce.side, ...(pronounce.senseKey != null ? { senseKey: pronounce.senseKey } : {}) }
      : null;
  return {
    ...rest,
    targetOverride: text,
    target: shown,
    ...(rowRef != null ? { targetPronounce: text != null ? { ...rowRef, cardId, edited: text } : rowRef } : {}),
    ...(reading != null ? { targetRomanization: reading } : {}),
  };
}
