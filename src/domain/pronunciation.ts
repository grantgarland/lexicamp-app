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
 *  carries text: the server reads the words from the cache row (27 §5.4). */
export interface PronounceRef {
  /** translations_cache row id. */
  translationId: string;
  side: PronounceSide;
  /** Target side only: the sense's normalized target. Omitted = primary sense. */
  senseKey?: string;
}

/** A playable clip: the public URL from `pronounce`, or (mock DataSource only)
 *  a bundled asset module id. expo-audio accepts both. */
export type PronounceSource = string | number;

/** TanStack Query cache key for a press's resolved clip URL. Written with
 *  setQueryData after the first press — never fetched by a query (27 §7). */
export const pronounceRefKey = (r: PronounceRef) => ['pronunciation', r.translationId, r.side, r.senseKey ?? null] as const;

/** Rule 1 + R3: a speaker renders only for VALID text in the LEARNING language,
 *  in a language Azure can voice, that isn't the user's own override text. */
export function isSpeakable(args: {
  lang: LanguageCode | null | undefined;
  learningLang: LanguageCode | null | undefined;
  /** From an `allowed` cache row, and (for a sense) not quality 'unsaveable'. */
  valid: boolean;
  /** The rendered text is the user's card_target_overrides text (rule 5). */
  overridden?: boolean;
}): boolean {
  if (!args.valid || args.overridden) return false;
  if (args.lang == null || args.learningLang == null || args.lang !== args.learningLang) return false;
  return findLanguage(args.lang)?.voice != null;
}

/** Rule 1 + R4 + R6: a romanization line renders for VALID text in any non-Latin
 *  language except the user's NATIVE one, when one was stored, isn't an
 *  override, and the "Show romanization" pref is on. */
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
