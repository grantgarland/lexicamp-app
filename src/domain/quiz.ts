// Quiz domain — the study-session view-model + rating mapping. A QuizCardItem is a
// due card resolved to display content + its mastery tier + the recall mode. Per 03's
// quiz write pattern, ratings are buffered in-memory and committed as a batch on
// session completion (FSRS recompute happens client-side at commit — `ts-fsrs` later).
import type { TierId } from '@/theme/tiers';

import type { PronounceRef } from './pronunciation';
import type { CardFsrsState, Rating, LanguageCode } from './types';

/** The quiz-length ladder (Casey, 2026-07-16): a doubling set. 20 = Standard =
 *  the recommended default AND the free-tier pin. Lives in the domain so the
 *  data layer's write validation (SupabaseDataSource.updateProfile) and the
 *  prefs store share ONE definition; the DB column CHECK mirrors it
 *  (profiles_quiz_length migration). */
export const QUIZ_LENGTHS = [10, 20, 40, 80] as const;
export const QUIZ_LENGTH_FREE = 20;
export const QUIZ_LENGTH_DEFAULT = 20;

export type QuizMode = 'recognition' | 'recall';
/** The 3-button self-grade shown in the UI. */
export type UiRating = 'again' | 'almost' | 'got_it';

/** Display content for one quiz card (front prompt + revealed back). */
export interface QuizCardContent {
  frontWord: string;
  frontSub?: string;
  frontPrompt: string;
  backWord: string;
  backPhonetic?: string;
  backPos?: string;
  backExample?: string;
  /** The SAME sentence in the user's own language, rendered as a gloss under the
   *  target line (Casey, 2026-08-03: the language being studied leads, the
   *  translation supports). Optional — legacy cards and providers that yield no
   *  paired sentence have only the target side. */
  backExampleNative?: string;
  /** Languages of the two faces (27 §3). Since the 2026-11-25 orientation fix
   *  the front is always the native side and the back the learning side, so the
   *  front never gets a speaker (R3: audio is for the learning language only). */
  frontLang?: LanguageCode;
  backLang?: LanguageCode;
  /** Raw Latin readings from the cache row (27 §4), oriented with the faces.
   *  NOT pre-filtered: the screen applies domain/pronunciation#shouldRomanize
   *  (native-language exclusion, the R6 pref) and rule 2 (nothing about the
   *  answer on a recall front). Absent when never computed, Latin, or the back
   *  shows the user's override text. */
  frontRomanization?: string;
  backRomanization?: string;
  /** Press ref for the back word's speaker (27 §6.1). Absent when the back
   *  shows override text (rule 5); speakability is still decided at render. */
  backPronounce?: PronounceRef;
}

export interface QuizCardItem {
  /** = card id. */
  id: string;
  tierId: TierId;
  mode: QuizMode;
  content: QuizCardContent;
  /** Current scheduling state — lets the results screen show the REAL tier
   *  transition via domain/fsrs.tierTransition (2.2). */
  fsrs: CardFsrsState;
}

/** One buffered rating during a session. */
export interface BufferedRating {
  cardId: string;
  rating: UiRating;
}

/** Map the 3-button UI grade → FSRS rating (03 review_logs: 1 again · 2 hard · 3 good · 4 easy). */
export function uiRatingToFsrs(r: UiRating): Rating {
  return r === 'again' ? 1 : r === 'almost' ? 2 : 3;
}

/** "Promoted" = graded got_it (advanced this session); "again" = needs review. */
export interface SessionStats {
  total: number;
  promoted: number; // got_it
  almost: number;
  again: number;
  accuracy: number; // % got_it
}

export function sessionStats(ratings: BufferedRating[]): SessionStats {
  const total = ratings.length;
  const promoted = ratings.filter((r) => r.rating === 'got_it').length;
  const almost = ratings.filter((r) => r.rating === 'almost').length;
  const again = ratings.filter((r) => r.rating === 'again').length;
  return { total, promoted, almost, again, accuracy: total > 0 ? Math.round((promoted / total) * 100) : 0 };
}
