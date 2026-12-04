// Pure row→domain mappers for the Supabase source. Kept free of supabase-js so
// they unit-test like any domain code (mappers.test.ts) — the DataSource is a
// thin I/O shell around these.
import i18n from '@/i18n';
import { languageName } from '@/domain/derive';
import type { ReviewComputation } from '@/domain/fsrs';
import { romanizationOf, type PronounceRef, type RomanizationRow } from '@/domain/pronunciation';
import type { QuizCardItem, QuizMode } from '@/domain/quiz';
import type { Card, CardFsrsState, Deck, Entitlement, FsrsStateValue, Profile } from '@/domain/types';
import { getTierByStability } from '@/theme/tiers';

import type { WordListItem } from '../DataSource';

// ── Row shapes (the exact select() projections the source requests) ──────────
export interface ProfileRow {
  id: string;
  username: string;
  username_changes: number;
  display_name: string | null;
  native_lang: string;
  learning_lang: string;
  timezone: string;
  onboarding_complete: boolean;
  quiz_length: number;
  created_at: string;
}

export interface SubscriptionRow {
  status: 'free' | 'trial' | 'active' | 'expired' | 'grace';
  plan: 'monthly' | 'annual' | null;
  platform: 'ios' | 'android' | null;
  current_period_end: string | null;
  auto_renew: boolean | null;
}

export interface DeckRowDb {
  id: string;
  user_id: string;
  name: string;
  source_lang: string;
  target_lang: string;
}

export interface CardRow {
  id: string;
  deck_id: string;
  user_id: string;
  translation_id: string;
  user_note: string | null;
  custom_front: string | null;
  custom_back: string | null;
  suspended: boolean;
  created_at: string;
}

export interface FsrsRow {
  card_id: string;
  user_id: string;
  stability: number;
  difficulty: number;
  due_at: string;
  last_review_at: string | null;
  state: number;
  reps: number;
  lapses: number;
  learning_steps: number;
}

interface BackTranslation {
  displayText: string;
}
interface AltSense {
  /** Cache-key form — the per-sense examples map key (2026-07-17). */
  normalizedTarget?: string;
  displayTarget: string;
  prefixWord?: string;
  backTranslations?: BackTranslation[];
}

interface ExampleRow {
  sourcePrefix: string;
  sourceTerm: string;
  sourceSuffix: string;
  targetPrefix: string;
  targetTerm: string;
  targetSuffix: string;
}

export interface TranslationJoin {
  id: string;
  display_source: string;
  translation: string | null;
  /** Which way round this cached row was looked up. Needed because the row is
   *  stored in SEARCH direction, while the word list always renders in LEARNING
   *  direction — see mapWordListItem. Optional so older projections that don't
   *  select them still type-check (they fall back to search order). */
  source_lang?: string | null;
  target_lang?: string | null;
  pos_tag: string | null;
  prefix_word: string | null;
  /** Full Azure sense list (D10) — source of the quiz pre-flip sense hints. */
  alt_translations?: AltSense[] | null;
  /** The PRIMARY sense's back-translations. */
  back_translations?: BackTranslation[] | null;
  /** Per-sense examples map keyed by normalized target term (2026-07-17 fix:
   *  sibling sense cards were sharing the primary sense's examples). A legacy
   *  ARRAY (pre-migration rows) = the primary sense's examples. */
  examples: Record<string, ExampleRow[]> | ExampleRow[] | null;
  /** 'azure_dictionary' | 'azure_mt' — gates the example affordance (16 §3). */
  provider?: string | null;
  /** Latin readings of the non-Latin side(s) (27 §4.2). NULL = never computed. */
  romanization?: RomanizationRow | null;
}

/** The examples-map key for THIS card's sense: primary unless custom_back says
 *  the user saved a sibling sense (A12c) — then that sense's normalizedTarget.
 *  Matching mirrors senseHint's custom_back ↔ alt-sense resolution (with or
 *  without the gendered prefixWord). */
export function cardSenseKey(card: Pick<CardRow, 'custom_back'>, tr: TranslationJoin): string {
  const primary = (tr.translation ?? '').toLowerCase();
  if (card.custom_back == null || card.custom_back.toLowerCase() === primary) return primary;
  const alt = (tr.alt_translations ?? []).find(
    (s) => s.displayTarget === card.custom_back || (s.prefixWord ? `${s.prefixWord} ${s.displayTarget}` : s.displayTarget) === card.custom_back,
  );
  return (alt?.normalizedTarget ?? alt?.displayTarget ?? card.custom_back).toLowerCase();
}

/** First cached example for THIS card's sense (never a sibling's — the bug this
 *  replaces showed the primary sense's example on every sibling card). */
function senseExample(card: Pick<CardRow, 'custom_back'>, tr: TranslationJoin): ExampleRow | undefined {
  if (tr.examples == null) return undefined;
  const key = cardSenseKey(card, tr);
  if (Array.isArray(tr.examples)) {
    // Legacy shape: primary-sense examples only.
    return key === (tr.translation ?? '').toLowerCase() ? tr.examples[0] : undefined;
  }
  return tr.examples[key]?.[0];
}

// ── Mappers ───────────────────────────────────────────────────────────────────
export const mapProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  username: r.username,
  usernameChanges: r.username_changes,
  displayName: r.display_name,
  nativeLang: r.native_lang,
  targetLang: r.learning_lang,
  timezone: r.timezone,
  onboardingComplete: r.onboarding_complete,
  quizLength: r.quiz_length,
  createdAt: new Date(r.created_at),
});

/** Absent subscriptions row = free tier (the row is created by the RevenueCat webhook). */
export const mapEntitlement = (r: SubscriptionRow | null): Entitlement =>
  r == null
    ? { status: 'free', plan: null, platform: null, currentPeriodEnd: null, autoRenew: null }
    : {
        status: r.status,
        plan: r.plan,
        platform: r.platform,
        currentPeriodEnd: r.current_period_end ? new Date(r.current_period_end) : null,
        autoRenew: r.auto_renew,
      };

export const mapDeck = (r: DeckRowDb): Deck => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  sourceLang: r.source_lang,
  targetLang: r.target_lang,
});

export const mapCard = (r: CardRow): Card => ({
  id: r.id,
  deckId: r.deck_id,
  userId: r.user_id,
  translationId: r.translation_id,
  userNote: r.user_note,
  customFront: r.custom_front,
  customBack: r.custom_back,
  suspended: r.suspended,
  createdAt: new Date(r.created_at),
});

export const mapFsrsState = (r: FsrsRow): CardFsrsState => ({
  cardId: r.card_id,
  userId: r.user_id,
  stability: r.stability,
  difficulty: r.difficulty,
  dueAt: new Date(r.due_at),
  lastReviewAt: r.last_review_at ? new Date(r.last_review_at) : null,
  state: (r.state >= 0 && r.state <= 3 ? r.state : 0) as FsrsStateValue,
  reps: r.reps,
  lapses: r.lapses,
  learningSteps: r.learning_steps,
});

/** Edit Translations (2026-07-28): the embedded `card_target_overrides` row.
 *  PostgREST returns a 1-1 embed as an object, but a to-many-shaped one as an
 *  array — accept both so a projection change can't silently drop the override. */
export interface OverrideRow {
  target_text: string;
}
export function overrideText(o: OverrideRow | OverrideRow[] | null | undefined): string | null {
  if (o == null) return null;
  const row = Array.isArray(o) ? o[0] : o;
  const text = row?.target_text?.trim();
  return text != null && text !== '' ? text : null;
}

/** cards ⋈ translations_cache ⋈ card_fsrs_state → Word List row.
 *  `override` = the user's Edit-Translations text (Premium) — it replaces the
 *  DICTIONARY'S TRANSLATION (custom_back ?? translation, the search-direction
 *  target), on whichever side orientation renders it: `target` for a
 *  native→learning lookup, `native` for a learning→native one. Sense resolution (cardSenseKey / senseExample) stays on
 *  custom_back on purpose: the override is display text, not a sense choice, and
 *  routing it through cardSenseKey would break per-sense example lookup. */
export function mapWordListItem(
  card: CardRow,
  tr: TranslationJoin,
  fsrs: FsrsRow,
  override?: string | null,
  /** The language being studied (the deck's target_lang). When supplied, the row
   *  is oriented so the LEARNING language is always the headword. */
  learningLang?: string | null,
): WordListItem {
  const ex = senseExample(card, tr);
  // ⚠️ translations_cache rows are stored in SEARCH direction: look up "bath"
  // EN→RU and display_source is English; look up "принимать" RU→EN and it is
  // Russian. Rendering those raw made the word list flip orientation row by row
  // depending on which way the user happened to search (Casey 2026-08-02).
  // Orient by the LEARNING language instead so the studied word is always the
  // headword. Falls back to search order when the langs aren't available.
  const flip =
    learningLang != null &&
    tr.source_lang != null &&
    tr.target_lang != null &&
    tr.source_lang === learningLang &&
    tr.target_lang !== learningLang;

  const searchTarget = card.custom_back ?? tr.translation ?? '';
  const searchNative = card.custom_front ?? tr.display_source;
  // custom_front/custom_back stay bound to the SENSE (custom_back is the sense
  // identity — see the card_custom_back memo), so they travel with their side.
  // The override travels with the TRANSLATION, like custom_back: it corrects
  // what the dictionary returned, which is what both edit sheets show. Applying
  // it to the oriented target instead made a save-time edit of the English gloss
  // in a RU→EN lookup («щербина» → "notch") overwrite the Russian headword.
  const shownTranslation = override ?? searchTarget;
  const sides = orientedSides(card, tr, flip, override);
  return {
    id: card.id,
    translationId: tr.id,
    senseTarget: cardSenseKey(card, tr),
    native: flip ? shownTranslation : searchNative,
    target: flip ? searchNative : shownTranslation,
    targetOverride: override ?? null,
    originalTranslation: searchTarget,
    translationSide: flip ? 'native' : 'target',
    pos: tr.pos_tag ? i18n.t(`pos.${tr.pos_tag}`, { defaultValue: tr.pos_tag.toLowerCase() }) : '',
    example: ex ? `${ex.sourcePrefix}${ex.sourceTerm}${ex.sourceSuffix}` : '',
    exampleTranslation: ex ? `${ex.targetPrefix}${ex.targetTerm}${ex.targetSuffix}` : '',
    // Anything not explicitly azure_mt is treated as dictionary-backed, so legacy
    // rows with a null provider keep the affordance (optimistic, then terminal).
    provider: tr.provider === 'azure_mt' ? 'azure_mt' : 'azure_dictionary',
    stability: fsrs.stability,
    reps: fsrs.reps,
    createdAt: new Date(card.created_at),
    dueAt: new Date(fsrs.due_at),
    suspended: card.suspended,
    ...sides,
  };
}

/** Romanization + speaker ref + languages for the two rendered sides of a card,
 *  oriented exactly like the words themselves (27 §6.2). The cache row stores
 *  romanization in SEARCH direction; `flip` says whether the learning language
 *  is on the row's source side.
 *
 *  An override replaces the row's TARGET side (the dictionary's translation),
 *  which renders as the learning word on a native→learning row and as the native
 *  gloss on a flipped one. Either way it gets no romanization: the row's reading
 *  describes the original word, kept in `originalTranslationRomanization` so a
 *  reset can restore it. When it IS the learning word, its speaker ref carries
 *  the card id so the server voices the edited text (rule 5, revised
 *  2026-11-30); on a flipped row the learning word is the user's own search
 *  term and keeps its plain ref. A `custom_front` that differs from
 *  `display_source` gets no source-side romanization (it would describe a word
 *  that isn't on screen). `custom_back` is a sense choice, so it resolves
 *  through cardSenseKey like examples do. */
function orientedSides(card: CardRow, tr: TranslationJoin, flip: boolean, override?: string | null) {
  const senseKey = cardSenseKey(card, tr);
  const sourceIsShown = card.custom_front == null || card.custom_front === tr.display_source;
  const sourceRom = sourceIsShown ? romanizationOf(tr.romanization, 'source') : undefined;
  // The override replaces the row's TARGET side (the dictionary's translation),
  // so that side's reading describes a word that is no longer on screen.
  const originalTargetRom = romanizationOf(tr.romanization, 'target', senseKey);
  const targetRom = override != null ? undefined : originalTargetRom;
  // The learning word carries the edit only when the row is NOT flipped; on a
  // flipped row it is the user's own search term and keeps its plain ref.
  const learningEdited = override != null && !flip;
  const learningRom = flip ? sourceRom : targetRom;
  const nativeRom = flip ? targetRom : sourceRom;
  const learningRef: PronounceRef = flip
    ? { translationId: tr.id, side: 'source' }
    : { translationId: tr.id, side: 'target', ...(senseKey !== '' ? { senseKey } : {}) };
  const learningLang = (flip ? tr.source_lang : tr.target_lang) ?? undefined;
  const nativeLang = (flip ? tr.target_lang : tr.source_lang) ?? undefined;
  return {
    ...(learningLang != null ? { targetLang: learningLang } : {}),
    ...(nativeLang != null ? { nativeLang } : {}),
    ...(learningRom != null ? { targetRomanization: learningRom } : {}),
    ...(nativeRom != null ? { nativeRomanization: nativeRom } : {}),
    ...(originalTargetRom != null ? { originalTranslationRomanization: originalTargetRom } : {}),
    targetPronounce: learningEdited ? { ...learningRef, cardId: card.id, edited: override } : learningRef,
  };
}

/** D10 pre-flip sense hint: with multiple cards per headword ("to go" →
 *  ехать/идти…), the front must say WHICH variant is being asked without
 *  revealing the answer. Fallback chain (D10b — sparse rows, e.g. azure_mt
 *  fallback translations that carry no dictionary senses):
 *    1) the sense's back-translations minus the headword ("as in: ride, drive"),
 *    2) the SOURCE-language example sentence — context implies the sense, and
 *       the answer only ever lives on the target side, so nothing leaks.
 *  POS was considered and rejected: sibling senses usually share it. */
function senseHint(card: CardRow, tr: TranslationJoin, flip = false): string | undefined {
  if (flip) {
    // Row looked up LEARNING→native: the front shows the row's TARGET side, and
    // the answer is the row's SOURCE side. Both rungs of the normal chain live
    // on that source side — back-translations are source-language words (they
    // usually include the answer itself) and the source sentence contains it
    // verbatim — so either would hand over the answer. Only the TARGET-side
    // (native) sentence is safe. The front word itself is already the sense the
    // user saved, so it does the disambiguating that rung 1 does normally.
    const ex = senseExample(card, tr);
    return ex != null ? `“${ex.targetPrefix}${ex.targetTerm}${ex.targetSuffix}”` : undefined;
  }
  const back =
    card.custom_back != null
      ? (tr.alt_translations ?? []).find(
          (s) => s.displayTarget === card.custom_back || (s.prefixWord ? `${s.prefixWord} ${s.displayTarget}` : s.displayTarget) === card.custom_back,
        )?.backTranslations
      : tr.back_translations;
  if (back != null && back.length > 0) {
    const front = (card.custom_front ?? tr.display_source).toLowerCase();
    const hints = back
      .map((b) => b.displayText)
      .filter((t) => t.toLowerCase() !== front)
      .slice(0, 2);
    if (hints.length > 0) return i18n.t('quiz.senseHint', { hints: hints.join(', ') });
  }
  // Per-sense (2026-07-17): the fallback example must be THIS sense's — a
  // sibling's sentence would hint the wrong meaning.
  const ex = senseExample(card, tr);
  if (ex != null) return `“${ex.sourcePrefix}${ex.sourceTerm}${ex.sourceSuffix}”`;
  return undefined;
}

/** Same orientation rule as mapWordListItem: a cache row is stored in SEARCH
 *  direction, so a row looked up learning→native has the learning language on
 *  its SOURCE side. False when the langs are missing (falls back to search order). */
function isLearningOnSource(tr: TranslationJoin, learningLang: string): boolean {
  return (
    tr.source_lang != null &&
    tr.target_lang != null &&
    tr.source_lang === learningLang &&
    tr.target_lang !== learningLang
  );
}

/** Due card → quiz view-model (mode mirrors the mock: lower tiers = recognition).
 *
 *  Oriented by the LEARNING language (`targetLang`, the deck's target_lang): the
 *  front is always the native side and the answer is always the language being
 *  studied, whichever way the word was searched. Before 2026-11-25 this read the
 *  row in search order, so a card saved from a learning→native search (fr→en in
 *  an en→fr deck) asked "Recall the French word" and graded an ENGLISH answer
 *  (27 §13 P0-a; one such card in production). mapWordListItem got the same fix
 *  on 2026-08-02. custom_front/custom_back travel with their search side, exactly
 *  as they do there. */
export function mapQuizItem(card: CardRow, tr: TranslationJoin, fsrs: FsrsRow, targetLang: string, override?: string | null): QuizCardItem {
  const tier = getTierByStability(fsrs.stability);
  const mode: QuizMode = tier.id === 'bc' || tier.id === 'abc' ? 'recognition' : 'recall';
  const flip = isLearningOnSource(tr, targetLang);
  const hint = senseHint(card, tr, flip);
  // Cached example only — display-side; the quiz never adds network calls.
  // Per-sense (2026-07-17): THIS card's sense, never a sibling's.
  const ex = senseExample(card, tr);
  // The override replaces the dictionary's translation, like mapWordListItem:
  // the answer when the row is native→learning, the FRONT when it is flipped.
  const searchTarget = override ?? card.custom_back ?? tr.translation ?? '';
  const searchNative = card.custom_front ?? tr.display_source;
  // The example's sides follow the row too: its source half is in the row's
  // source language. Learning-language sentence leads, native glosses it.
  const sides = orientedSides(card, tr, flip, override);
  const exSource = ex != null ? `${ex.sourcePrefix}${ex.sourceTerm}${ex.sourceSuffix}` : '';
  const exTarget = ex != null ? `${ex.targetPrefix}${ex.targetTerm}${ex.targetSuffix}` : '';
  return {
    id: card.id,
    tierId: tier.id,
    mode,
    fsrs: mapFsrsState(fsrs),
    content: {
      frontWord: flip ? searchTarget : searchNative,
      ...(hint != null ? { frontSub: hint } : {}),
      frontPrompt:
        mode === 'recognition'
          ? i18n.t('quiz.promptRecognition')
          : i18n.t('quiz.promptRecall', { lang: languageName(targetLang) }),
      // Edit Translations: on a native→learning row the user's own text IS the
      // answer, so it drives both the revealed back and the recall input's slot
      // count; on a flipped row it is the prompt (searchTarget, above).
      backWord: flip ? searchNative : searchTarget,
      ...(tr.pos_tag ? { backPos: i18n.t(`pos.${tr.pos_tag}`, { defaultValue: tr.pos_tag.toLowerCase() }) } : {}),
      // Learning line leads, native line glosses it. NOTE the overlap with
      // `senseHint`: when a sense has no back-translations, the front's `frontSub`
      // is already this same native sentence, so the two will match on those
      // cards. That is repetition, not a leak — the answer only ever lives on the
      // learning side.
      ...(ex != null
        ? {
            backExample: flip ? exSource : exTarget,
            backExampleNative: flip ? exTarget : exSource,
          }
        : {}),
      // 27 §6.1: raw, oriented with the faces; the screen filters (R4/R6, rule 2).
      ...(sides.nativeLang != null ? { frontLang: sides.nativeLang } : {}),
      ...(sides.targetLang != null ? { backLang: sides.targetLang } : {}),
      ...(sides.nativeRomanization != null ? { frontRomanization: sides.nativeRomanization } : {}),
      ...(sides.targetRomanization != null ? { backRomanization: sides.targetRomanization } : {}),
      ...(sides.targetPronounce != null ? { backPronounce: sides.targetPronounce } : {}),
    },
  };
}

/** ReviewComputation (domain/fsrs applyReview) → commit_quiz_session RPC row. */
export function toCommitRow(c: ReviewComputation) {
  return {
    card_id: c.next.cardId,
    stability: c.next.stability,
    difficulty: c.next.difficulty,
    due_at: c.next.dueAt.toISOString(),
    last_review_at: c.next.lastReviewAt?.toISOString() ?? null,
    state: c.next.state,
    reps: c.next.reps,
    lapses: c.next.lapses,
    learning_steps: c.next.learningSteps,
    rating: c.log.rating,
    elapsed_days: c.log.elapsedDays,
    scheduled_days: c.log.scheduledDays,
    state_before: c.log.stateBefore,
  };
}
