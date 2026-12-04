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

/** `text` null = "Reset to original". An edit hides the edited side's reading
 *  and (on the learning side) its speaker: both describe the ORIGINAL word
 *  (27 rule 5). A reset cannot restore them from the row, so the caller
 *  refetches the lists after one. */
export function withTranslationOverride(w: WordListItem, text: string | null): WordListItem {
  const shown = text ?? w.originalTranslation;
  if (w.translationSide === 'native') {
    const { nativeRomanization: _stale, ...rest } = w;
    return { ...(text == null ? w : rest), targetOverride: text, native: shown };
  }
  const { targetRomanization: _staleReading, targetPronounce: _staleSpeaker, ...rest } = w;
  return { ...(text == null ? w : rest), targetOverride: text, target: shown };
}
