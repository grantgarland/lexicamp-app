// Pronunciation + romanization domain (spec 27, lexicamp-project). PURE: no I/O,
// no React. The §3 display rules live here as predicates so every surface —
// search card, word row, detail sheet, quiz — answers "does this text get a
// speaker / a romanization line?" the same way, and so the rules are unit-tested
// in one place (src/domain/__tests__/pronunciation.test.ts).
import { findLanguage } from '@/constants/languages';

import type { LanguageCode } from './types';

/** Which side of a translations_cache row a press refers to. The row is stored
 *  in SEARCH direction, so the learning language can be on either side. */
export type PronounceSide = 'source' | 'target';

/** Everything the `pronounce` Edge Function needs to resolve a press. It never
 *  SENDS text: the server reads the words from the cache row (27 §5.4), or, for
 *  an edited answer, from the caller's own card (rule 5, revised 2026-11-30). */
export interface PronounceRef {
  /** translations_cache row id. */
  translationId: string;
  side: PronounceSide;
  /** Target side only: the sense's normalized target. Omitted = primary sense. */
  senseKey?: string;
  /** Edited answer (card_target_overrides): the card whose text the server
   *  voices instead of the row's. Sent to the function. */
  cardId?: string;
  /** Edited answer: the text on screen. NEVER sent — it only keys the session
   *  clip memo, so re-editing a card can't replay the previous edit's clip. */
  edited?: string;
}

/** A playable clip: the public URL from `pronounce`, or (mock DataSource only)
 *  a bundled asset module id. expo-audio accepts both. */
export type PronounceSource = string | number;

/** TanStack Query cache key for a press's resolved clip URL. Written with
 *  setQueryData after the first press — never fetched by a query (27 §7). */
export const pronounceRefKey = (r: PronounceRef) =>
  ['pronunciation', r.translationId, r.side, r.senseKey ?? null, r.cardId ?? null, r.edited ?? null] as const;

/** Rule 1 + R3: a speaker renders only for VALID text in the LEARNING language,
 *  in a language Azure can voice. An edited answer (rule 5, revised 2026-11-30)
 *  IS speakable: its ref carries the card id and the server voices the edit. */
export function isSpeakable(args: {
  lang: LanguageCode | null | undefined;
  learningLang: LanguageCode | null | undefined;
  /** From an `allowed` cache row, and (for a sense) not quality 'unsaveable'. */
  valid: boolean;
}): boolean {
  if (!args.valid) return false;
  if (args.lang == null || args.learningLang == null || args.lang !== args.learningLang) return false;
  return findLanguage(args.lang)?.voice != null;
}

/** Rule 1 + R4 + R6: a romanization line renders for VALID text in any non-Latin
 *  language except the user's NATIVE one, when one was stored, isn't an
 *  override (Translator romanized the ORIGINAL word, not the edit — rule 5), and
 *  the "Show romanization" pref is on. */
export function shouldRomanize(args: {
  lang: LanguageCode | null | undefined;
  nativeLang: LanguageCode | null | undefined;
  romanization: string | null | undefined;
  valid?: boolean;
  overridden?: boolean;
  /** Settings → Show romanization (R6). Defaults on. */
  prefOn?: boolean;
}): boolean {
  if (args.valid === false || args.overridden || args.prefOn === false) return false;
  if (args.romanization == null || args.romanization.trim() === '') return false;
  if (args.lang == null || args.lang === args.nativeLang) return false;
  const script = findLanguage(args.lang)?.script;
  return script != null && script !== 'Latn';
}

/** The romanization a surface should show, or undefined. Convenience over
 *  `shouldRomanize` for call sites that just want the string. */
export function romanizationFor(args: Parameters<typeof shouldRomanize>[0]): string | undefined {
  return shouldRomanize(args) ? (args.romanization as string).trim() : undefined;
}

/** Stored shape of translations_cache.romanization (03; 27 §4.2). */
export interface RomanizationRow {
  v?: number;
  source?: string | null;
  targets?: Record<string, string> | null;
}

/** Same key normalization the server uses for `targets` (and `examples`). */
export const romanizationKey = (s: string): string => s.normalize('NFC').trim().toLowerCase();

/** Look up the romanization for one side of a cache row. Target-side lookups
 *  need the sense key (primary = lowercased translation). Tolerates NULL
 *  (never computed) and legacy rows. */
export function romanizationOf(
  row: RomanizationRow | null | undefined,
  side: PronounceSide,
  senseKey?: string | null,
): string | undefined {
  if (row == null) return undefined;
  if (side === 'source') return typeof row.source === 'string' && row.source !== '' ? row.source : undefined;
  if (senseKey == null || row.targets == null) return undefined;
  const r = row.targets[romanizationKey(senseKey)];
  return typeof r === 'string' && r !== '' ? r : undefined;
}
