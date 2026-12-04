// SearchScreen (S-01…S-04) — the capture flow, assembled against search/Search.html.
// Full-screen route (pushed from the Home FAB). Composes the kit (Screen,
// TranslationCard, EmptyState) + Search-specific pieces built inline: DirectionToggle,
// SearchBar, RecentChips, SkeletonCard. Lookup flows through DataSource.lookup()
// (2.1): Tier-0 capture gate client-side for instant feedback → debounced query
// through the state layer (mock now, translate Edge Function via SupabaseDataSource).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet as RNStyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { captureReasonI18nKey, evaluateCaptureInput, isLongEnoughToLookUp } from '@/domain/capture';
import { isSearchDemoStep, useTourScene } from '@/tour/tourScene';
import { TOUR_SEARCH_DEMO_WORD } from '@/tour/tourFixture';
import { tourTargets } from '@/tour/walkthrough';
import { directionLangs } from '@/domain/derive';
import { type LookupResult, posTagI18nKey, qualityReasonI18nKey, senseDisplayWord, type UsageExample } from '@/domain/translation';
import { isSpeakable, romanizationFor } from '@/domain/pronunciation';
import type { Profile, SearchDirection } from '@/domain/types';
import { useTranslation } from '@/i18n';
import { formatCountdown } from '@/data/lookupBusy';
import { resolveSenseCardId } from '@/lib/senseCardId';
import { useCountdown } from '@/lib/useCountdown';
import { maybePromptForReminders } from '@/notifications/firstSavePrompt';
import { useDeleteCard, useEntitlement, useExamples, useLookup, useProfile, useSaveCard, useSetCardTargetOverride, useWords } from '@/query/hooks';
import { LanguageIndicator } from '@/screens/shared/LanguageSwitcher';
import { useLookupCooldown } from '@/store/lookupCooldownStore';
import { usePrefsStore } from '@/store/prefsStore';
import {
  ConfirmDialog,
  EmptyState,
  FONT_SCALE_MAX,
  IconClock,
  IconTrash,
  IconSearch,
  IconX,
  IllustNetworkError,
  IllustSearchEmpty,
  RawText,
  Screen,
  SaveWithEditSheet,
  ScrollIntoViewScrollView,
  TranslationCard,
  type TranslationResult,
} from '@/ui';

/** Adapt a domain LookupResult (Azure dictionary shape) to the card's view model. */
export function toCardResult(
  r: LookupResult,
  t: (k: string, o?: Record<string, unknown>) => string,
  learningLang?: string,
  exampleAt?: { index: number; example: UsageExample },
  /** Spec 27: the user's native language and the R6 pref, for romanization. */
  opts?: { nativeLang?: string; showRomanization?: boolean },
): TranslationResult {
  // 27 §3: romanization for non-Latin text that isn't the user's native
  // language (R4/R6); a speaker only for the LEARNING language (R3). Senses the
  // quality gate marks unsaveable get neither (rule 1).
  const romanize = (lang: string, romanization: string | undefined, valid = true) =>
    romanizationFor({ lang, nativeLang: opts?.nativeLang, romanization, valid, prefOn: opts?.showRomanization });
  const speakable = (lang: string, valid = true) => isSpeakable({ lang, learningLang, valid });
  // #1 (2026-07-22): render the example in the LEARNING language on top, its
  // native translation beneath — direction-aware. The Azure example's source side
  // is in r.sourceLang and the target side in r.targetLang; whichever equals the
  // language being studied becomes the prominent line, so the learner always reads
  // the target language first regardless of search direction. (When the learning
  // language can't be resolved, keep the source side on top — prior behavior.)
  const buildExample = (ex: UsageExample) => {
    const src = `${ex.sourcePrefix}${ex.sourceTerm}${ex.sourceSuffix}`;
    const tgt = `${ex.targetPrefix}${ex.targetTerm}${ex.targetSuffix}`;
    const learningIsTarget = learningLang != null && r.targetLang === learningLang;
    return learningIsTarget ? { source: tgt, target: src } : { source: src, target: tgt };
  };
  return {
    sourceText: r.displaySource,
    // The phonetic slot carries romanization for non-Latin headwords (27 §6.5);
    // IPA for Latin ones stays with lexical enrichment (3.6).
    phonetic: romanize(r.sourceLang, r.sourceRomanization) ?? '',
    ...(speakable(r.sourceLang) ? { headwordPronounce: { translationId: r.translationId, side: 'source' as const } } : {}),
    pos: r.senses[0] ? t(posTagI18nKey(r.senses[0].posTag)) : '',
    translations: r.senses.map((s, i) => ({
      id: `${r.normalizedSource}:${s.normalizedTarget}`,
      // Determiner-included display form.
      word: senseDisplayWord(s),
      pos: t(posTagI18nKey(s.posTag)),
      ...(exampleAt != null && exampleAt.index === i ? { example: buildExample(exampleAt.example) } : {}),
      ...(s.backTranslations.length > 1
        ? {
            details: [
              {
                label: t('search.alsoTranslates'),
                value: s.backTranslations.slice(0, 3).map((b) => b.displayText).join(', '),
              },
            ],
          }
        : {}),
      // Result-quality gate (16 §2), read PER SENSE (2026-07-23 fix — was a single
      // card-wide flag derived from the primary sense only, which wrongly blocked
      // other, genuinely valid senses whenever the primary was an echo).
      ...(s.quality === 'unsaveable'
        ? { saveable: false, noticeText: t(qualityReasonI18nKey(s.qualityReason ?? 'echo')) }
        : {}),
      ...(() => {
        const valid = s.quality !== 'unsaveable';
        const rom = romanize(r.targetLang, s.romanization, valid);
        return {
          ...(rom != null ? { romanization: rom } : {}),
          ...(speakable(r.targetLang, valid)
            ? { pronounce: { translationId: r.translationId, side: 'target' as const, senseKey: s.normalizedTarget } }
            : {}),
        };
      })(),
    })),
  };
}

/** Fixed line height for the search input, in points at 1× text size (`26`
 *  B16, 2026-09-26). The input switches font when it has text — sans for the
 *  placeholder, serif for a typed word — and an unsized single-line TextInput
 *  takes its height from the font's line metrics: measured on an iPhone 16 Pro
 *  Max at 1×, 20pt (sans) vs 24.3pt (serif), so the box grew 4.3pt on the first
 *  keystroke and everything below it jumped. Sizing the line for the taller
 *  serif, with the box padding trimmed to match, keeps the box at its resting
 *  height (45.3pt) in both states. */
const SEARCH_LINE_PT = 24;

/** How long typing must pause before the word counts as finished (`26` B15). */
const LOOKUP_PAUSE_MS = 1000;

/** Small debounce so lookups fire on typing pauses, not every keystroke. */
function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

// SearchView — the search body. Reused both as the modal route (SearchScreen) and
// as an in-Home overlay (so the bottom nav can stay visible). Closes via `onClose`.
/** Height of anything painted OVER the search surface's bottom edge. The tabs
 *  layout mounts SearchView as a full-bleed overlay with the absolute TabBar on
 *  top of it, so without this the last result sense sits under the nav — both as
 *  dead padding and as the floor a reveal has to clear. 0 for the standalone
 *  `/search` route, which has no bar over it. */
export function SearchView({ onClose, bottomInset = 0 }: { onClose: () => void; bottomInset?: number }) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const router = useRouter();
  // Direction is a device pref; recents are PER USER (18-session: only what the
  // active account actually searched — no seeds, no cross-account bleed).
  const direction = usePrefsStore((s) => s.searchDirection);
  const showRomanization = usePrefsStore((s) => s.showRomanization);
  const setDirection = usePrefsStore((s) => s.setSearchDirection);
  const recentsByUser = usePrefsStore((s) => s.recentsByUser);
  const addRecentToStore = usePrefsStore((s) => s.addRecent);
  const removeRecentFromStore = usePrefsStore((s) => s.removeRecent);

  // The language PAIR is a per-user fact (profiles.native_lang / learning_lang, 03);
  // direction just picks which way to read it. Resolve both into the labels the UI shows.
  const profile = useProfile();
  const recents = profile != null ? (recentsByUser[profile.id] ?? []) : [];
  const addRecent = (w: string) => {
    if (profile != null) addRecentToStore(profile.id, w);
  };
  const removeRecent = (w: string) => {
    if (profile != null) removeRecentFromStore(profile.id, w);
  };
  const langs = profile ? directionLangs(profile, direction) : null;
  const placeholder = langs ? t('search.placeholder', { lang: langs.sourceName }) : t('search.placeholderFallback');

  const [query, setQuery] = useState('');
  // WALKTHROUGH w3/w3b: prefill a real word so the step describes a populated
  // results card instead of the empty recents list. Deliberately a REAL lookup
  // rather than a fabricated card — a hand-written Spanish demo would be absurd
  // for someone studying Russian, and the whole point of w3b (a word carries
  // several senses) only lands if the senses are the learner's own.
  const tourStepId = useTourScene((st) => st.stepId);
  const tourSearchDemo = isSearchDemoStep(tourStepId);
  const [tourSeeded, setTourSeeded] = useState(false);
  if (tourSearchDemo && !tourSeeded) {
    setTourSeeded(true);
    setQuery(TOUR_SEARCH_DEMO_WORD);
  }
  if (!tourSearchDemo && tourSeeded) {
    // Tour moved on (or ended): drop the demo so the user's own search is clean.
    setTourSeeded(false);
    setQuery('');
  }
  const [currentIdx, setCurrentIdx] = useState(0);
  // 18 §F2: walkthrough anchor for w3b. The step highlights the whole OPEN
  // result block, so the anchor has to come from inside TranslationCard — it is
  // the only thing that knows which item is expanded. Stable identity: a fresh
  // callback each render would re-run the ref on every keystroke.
  const setResultAnchor = useCallback((node: View | null) => {
    tourTargets.searchResultWord.current = node;
  }, []);
  // Saved-state is DERIVED from the user's saved words (cards.translation_id ↔
  // result.translationId — a stable join), not kept as screen state: a word saved
  // in a previous session must show as saved when searched again. The two local
  // sets are per-session optimistic overlays only: `saved` (sense ids just saved
  // here) and `locallyRemoved` (translationIds deleted here, pending the real
  // delete wiring — see 18 follow-up).
  const { words } = useWords();
  const [saved, setSaved] = useState<Set<string>>(new Set());
  // D10 (multi-sense cards): saved-state, removal masks, and card-id tracking are
  // all PER SENSE now — each sense of a headword can be its own card with its own
  // FSRS history ("to go" → ехать/идти/пойти).
  const [locallyRemoved, setLocallyRemoved] = useState<Set<string>>(new Set()); // sense chip ids
  const [sessionCardIds, setSessionCardIds] = useState<Map<string, string>>(new Map()); // sense id → card id
  const [justSaved, setJustSaved] = useState<string | null>(null);

  const q = query.trim();
  // Tier-0 capture gate, client-side (16 §2): instant feedback, and junk input
  // never even reaches the data source. The source re-gates authoritatively.
  // Too short to be the word the user means: two letters, but ONE character
  // in Chinese, Japanese and Korean, where 水 or 물 is a whole word.
  const tooShort = q !== '' && langs != null && !isLongEnoughToLookUp(q, langs.sourceCode);
  const verdict = q !== '' && !tooShort && langs ? evaluateCaptureInput(q, langs.sourceCode) : null;
  // LOOK UP A FINISHED WORD, NOT A PARTIAL ONE (`26` B15, 2026-09-26).
  // History: 250ms fired on mid-word pauses — every prefix ("hel", "hell") was an
  // uncached lookup costing up to TWO Azure calls and a junk cache row. 600ms was
  // better but still fired on the pauses of ordinary phone typing: ~3 lookups per
  // word, so ~3 words a minute tripped the per-user rate limit and the user saw
  // "Translation is busy" mid-session. Now a lookup runs when the word looks
  // finished — a full 1s pause, OR the keyboard's Search key, which runs at once
  // (someone who taps Search has told us the word is done; making them wait out
  // the pause would feel broken).
  const debouncedQ = useDebouncedValue(q, LOOKUP_PAUSE_MS);
  const [submittedQ, setSubmittedQ] = useState<string | null>(null);
  const lookupQ = submittedQ === q ? q : debouncedQ;

  // COOL-DOWN (`26` B15). When the server says "wait N seconds" (429 with
  // retryAfterSeconds), searching pauses: no lookups fire, a live countdown shows,
  // and the current search runs by itself when it reaches zero. Pausing (rather
  // than firing and failing on every keystroke) is what keeps the countdown
  // steady instead of restarting each time the user types.
  // The deadline is recorded by `useLookup` the moment the 429 arrives; a past
  // deadline simply reads as "not cooling down", so nothing has to clear it.
  const cooldown = useLookupCooldown((st) => st.cooldown);
  const secsLeft = useCountdown(cooldown?.until ?? null);
  const coolingDown = cooldown != null && secsLeft != null && secsLeft > 0;

  const { outcome, isLoading, error: lookupError, retry: retryLookup } = useLookup(
    lookupQ,
    direction,
    !coolingDown && lookupQ === q && verdict?.ok === true, // finished word + the gate + not cooling down
  );
  // Countdown over → run the search now showing. (If the user typed a different
  // word meanwhile, re-enabling fetches it anyway; the refetch just dedupes.)
  const wasCooling = useRef(false);
  useEffect(() => {
    if (wasCooling.current && !coolingDown) retryLookup();
    wasCooling.current = coolingDown;
  }, [coolingDown]); // eslint-disable-line react-hooks/exhaustive-deps

  // Examples (16 §3) are USER-GATED (2026-07-22): never auto-fetched. If the
  // cache row already carries examples they show immediately; otherwise the card
  // renders a "Show example sentence" button, and only pressing it spends the
  // Azure examples call (which caches server-side forever — the example then also
  // shows on the saved word and in quiz/review cards). Keeps casual lookups free
  // (429-hardening) and makes example generation a deliberate, saved choice.
  const foundTranslationId = outcome?.status === 'found' ? outcome.result.translationId : null;
  // Per-sense (2026-07-22): each sense can generate its OWN example. Only the
  // EXPANDED sense shows a button (the accordion reveals one at a time), so a
  // single fetch — keyed to that sense's normalized target — serves them all;
  // react-query caches each sense (staleTime Infinity), so re-expanding an
  // already-generated sense shows it instantly and never re-fetches.
  const senses = outcome?.status === 'found' ? outcome.result.senses : [];
  const expandedSense = senses[currentIdx];
  const expandedSenseId =
    outcome?.status === 'found' && expandedSense != null
      ? `${outcome.result.normalizedSource}:${expandedSense.normalizedTarget}`
      : null;
  const [exampleReqIds, setExampleReqIds] = useState<Set<string>>(new Set());
  const expandedRequested = expandedSenseId != null && exampleReqIds.has(expandedSenseId);
  // The primary sense's example can ride in with the lookup row; every other sense
  // is fetched on demand (targetTerm scopes the examples fn to that sense).
  const isPrimaryExpanded = currentIdx === 0;
  const serverExample = isPrimaryExpanded && outcome?.status === 'found' ? outcome.result.examples?.[0] : undefined;
  const {
    examples: fetchedExamples,
    isLoading: exampleLoading,
    isSettled: exampleSettled,
    isError: exampleFailed,
    refetch: refetchExample,
  } = useExamples(
    expandedRequested && serverExample == null && foundTranslationId != null ? foundTranslationId : null,
    isPrimaryExpanded ? undefined : expandedSense?.normalizedTarget,
  );
  const expandedExample = serverExample ?? (expandedRequested ? fetchedExamples?.[0] : undefined);
  // `azure_mt` (phrase_mt) results can never have examples — the examples fn
  // short-circuits to [] for them (16 §3: no MT-generated example sentences), so
  // the button would always be a dead end. This is the ONE case we can know for
  // free, before any call; everything else has to be asked (numExamples
  // under-reports, so it can't be used to predict — see BackTranslation).
  const examplesSupported = outcome?.status !== 'found' || outcome.result.provider !== 'azure_mt';
  // A resolved-but-empty fetch is terminal for this sense; a failed one is offered
  // as a retry. Neither may fall back to re-rendering the untouched button.
  // The examples fn caches the EMPTY result too, and translate/ passes that empty
  // array back on the next lookup (`examples: []`). Without this the button would
  // resurrect on every repeat search of a word already known to have no sentences
  // — and cost a pointless round trip each time it was pressed.
  const serverExampleEmpty =
    isPrimaryExpanded && outcome?.status === 'found' && outcome.result.examples != null && outcome.result.examples.length === 0;
  const exampleStatus: 'idle' | 'empty' | 'error' =
    expandedExample != null
      ? 'idle'
      : serverExampleEmpty
        ? 'empty'
        : !expandedRequested
          ? 'idle'
          : exampleFailed
            ? 'error'
            : exampleSettled && (fetchedExamples?.length ?? 0) === 0
              ? 'empty'
              : 'idle';
  const result =
    outcome?.status === 'found'
      ? toCardResult(
          outcome.result,
          t,
          profile?.targetLang,
          expandedExample != null ? { index: currentIdx, example: expandedExample } : undefined,
          { nativeLang: profile?.nativeLang, showRomanization },
        )
      : null;
  // Result-quality gate (16 §2): a found sense may still be unsaveable (e.g. the
  // translation echoes the input). Evaluated PER SENSE now (2026-07-23 fix) — each
  // `result.translations[i]` carries its own `saveable`/`noticeText`, threaded through
  // toCardResult from `outcome.result.senses[i].quality`; TranslationCard reads them
  // per item so one bad sense never disables a sibling's Save button.
  const rejectReason = verdict != null && !verdict.ok ? verdict.reason : outcome?.status === 'rejected' ? outcome.reason : null;
  const phase: 'recents' | 'short' | 'typing' | 'results' | 'noresults' | 'rejected' | 'cooldown' | 'error' =
    q === ''
      ? 'recents'
      : rejectReason != null
        ? 'rejected'
        : coolingDown
          ? 'cooldown'
          : lookupError != null
          ? 'error'
          : tooShort
            ? 'short'
          : langs == null || isLoading || (verdict?.ok === true && outcome == null)
            ? 'typing'
            : result != null
              ? 'results'
              : 'noresults';

  // New headword → reset the expanded sense to the primary (render-adjust
  // pattern, same as Sheet's mount logic — not an effect).
  const headword = result?.sourceText;
  const [lastHeadword, setLastHeadword] = useState(headword);
  if (headword !== lastHeadword) {
    setLastHeadword(headword);
    setCurrentIdx(0);
    // A new headword clears any example request from the previous word — the next
    // word starts with the button again (no example carried over / auto-fetched).
    setExampleReqIds(new Set());
  }

  // The set the card renders: server truth plus this session's optimistic adds,
  // minus this session's per-sense deletes. D10: EVERY sense with a saved card
  // marks — match each saved word row (target = custom_back ?? primary) to its
  // sense chip by text; a row that matches no chip falls back to the primary
  // sense (pre-D10 cards).
  const savedIds = useMemo(() => {
    const set = new Set(saved);
    if (outcome?.status === 'found' && result != null) {
      const tid = outcome.result.translationId;
      for (const w of words) {
        if (w.translationId !== tid) continue;
        // originalTranslation, NOT target: a premium Edit-Translations override
        // (2026-07-28) changes the RENDERED text, not which sense the card is —
        // matching on the edited text would miss every chip and silently mark
        // the primary sense saved instead of the one the user actually holds.
        // It is also in SEARCH direction, like the chips; `target` is oriented,
        // so on a learning→native lookup it is the headword and matched nothing.
        const sense = result.translations.find((tr) => tr.word === w.originalTranslation) ?? result.translations[0];
        if (sense != null && !locallyRemoved.has(sense.id)) set.add(sense.id);
      }
    }
    // NOTE: the tour deliberately leaves the demo word UNSAVED. w3b used to fake
    // a saved state, which turned the card's CTA into "Delete word" while the
    // step was telling the user to pick a meaning and save it (Casey, 2026-08-03).
    return set;
  }, [saved, locallyRemoved, outcome, result, words]);

  const { isPaid } = useEntitlement();
  const saveCard = useSaveCard();
  const setTargetOverride = useSetCardTargetOverride();
  const deleteCard = useDeleteCard();
  /** @param editedTarget Premium save-time correction. The card must exist
   *  before an override can reference it (card_target_overrides is keyed by card
   *  id), so this saves first and applies the edit to the returned id — see
   *  SaveWithEditSheet for why it cannot be one write. */
  const save = (i: number, editedTarget?: string) => {
    if (result == null || outcome?.status !== 'found' || result.translations[i]?.saveable === false) return;
    const tid = outcome.result.translationId;
    const id = result.translations[i].id;
    // Optimistic UI on the sense chip. D10: senses are independent cards —
    // saving one never touches its siblings.
    setSaved((s) => new Set(s).add(id));
    setLocallyRemoved((s) => {
      if (!s.has(id)) return s;
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    setJustSaved(id);
    setTimeout(() => setJustSaved(null), 1500);
    addRecent(q);
    saveCard.mutate(
      { translationId: tid, custom: i > 0 ? { back: result.translations[i].word } : undefined },
      {
        onSuccess: (cardId) => {
          // 3.5 (spec `24`): the reminders opt-in moved out of onboarding to
          // here — the first moment the user owns a word to be reminded about.
          // Fire-and-forget and self-latching: it must never delay or fail a
          // save that already succeeded server-side.
          void maybePromptForReminders();
          if (cardId == null) return; // mock mode has no card id to override
          setSessionCardIds((m) => new Map(m).set(id, cardId));
          // Only when the user actually changed something — an untouched editor
          // is still a plain save, and a no-op override would burn a round trip
          // and mark the word "edited" for nothing.
          if (editedTarget != null && editedTarget !== result.translations[i].word) {
            setTargetOverride.mutate({ cardId, target: editedTarget });
          }
        },
        onError: (e) => {
          setSaved((s) => {
            const n = new Set(s);
            n.delete(id);
            return n;
          });
          // Server-enforced free-tier cap (3.2, growing allowance per 19) → this
          // IS the value moment; route to the paywall rather than showing a dead
          // error. `word_pace` selects the pace-framed copy + segments analytics.
          if (e instanceof Error && e.message.includes('free_word_cap'))
            router.push({ pathname: '/paywall', params: { trigger: 'word_pace' } });
        },
      },
    );
  };
  // Save-time edit (Premium, 2026-08-04). Holds the sense INDEX so the confirm
  // handler runs the ordinary save path with a corrected target.
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const editingSense = editingIdx != null && result != null ? result.translations[editingIdx] : null;

  // Delete-from-results goes through the SAME confirmation as every other delete
  // surface (shared ConfirmDialog + wordList.delete* copy): a saved word carries
  // study history, so un-saving it is destructive, not a toggle.
  const [pendingUnsave, setPendingUnsave] = useState<number | null>(null);
  const confirmUnsave = () => {
    const i = pendingUnsave;
    setPendingUnsave(null);
    if (result == null || i == null || outcome?.status !== 'found') return;
    const tid = outcome.result.translationId;
    // `pendingUnsave` is an INDEX held across the confirm dialog. Sense order is
    // stable for a given lookup (it comes straight off `outcome.result.senses`),
    // so it cannot point at a different sense — but the row can vanish if the
    // lookup resolves to fewer senses while the dialog is open, and reading
    // `.id` off undefined would take the screen down mid-delete.
    const sense = result.translations[i];
    if (sense == null) return;
    // Optimistic clear (also covers mock mode, where nothing persists) …
    setSaved((s) => {
      const n = new Set(s);
      n.delete(sense.id);
      return n;
    });
    setLocallyRemoved((s) => new Set(s).add(sense.id));
    // … then the REAL delete (A12b, sense-scoped per D10): this session's save
    // id, else the words row whose content IS this sense. On failure, unmask.
    // The matching rules live in `resolveSenseCardId` (pure + unit-tested) — it
    // feeds a destructive RPC, and the loose version of it deleted SIBLING
    // senses (CRUD audit, 2026-08-04). It returns undefined rather than guess.
    const cardId = resolveSenseCardId(
      words,
      tid,
      result.translations.map((tr) => tr.word),
      i,
      sessionCardIds.get(sense.id),
    );
    if (cardId != null) {
      deleteCard.mutate(cardId, {
        onError: () => {
          setLocallyRemoved((s) => {
            const n = new Set(s);
            n.delete(sense.id);
            return n;
          });
        },
      });
    }
  };

  return (
    <View style={styles.fill}>
      <View style={styles.handle} />
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.closeSearch')} testID="search-close" style={styles.close}>
          <IconXClose />
        </Pressable>
        <DirectionToggle direction={direction} onChange={setDirection} profile={profile} />
        {/* Phase D (item 3.1.1): the global language indicator — the toggle shows
            the pair per-direction; this is the switch-affordance for the PAIR. */}
        <View style={styles.headerSpacer}>
          <LanguageIndicator compact />
        </View>
      </View>

      {/* 18 §F2: walkthrough anchor (w3 — "search & save here"). */}
      <View ref={(node) => { tourTargets.searchInput.current = node; }} collapsable={false}>
        <SearchBar value={query} onChange={setQuery} onSubmit={() => setSubmittedQ(q)} placeholder={placeholder} locked={tourSearchDemo} />
      </View>

      {/* Recents live OUTSIDE the content scroll: the fade mask must stay fixed
          relative to the search input while the list scrolls beneath it. */}
      {phase === 'recents' ? (
        <View key="recents" style={styles.fill}>
          <RecentList recents={recents} onTap={setQuery} onDismiss={removeRecent} />
        </View>
      ) : (
      <ScrollIntoViewScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 32 + bottomInset }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        revealInsetBottom={bottomInset + 8}
      >
        {phase === 'short' && (
          <View key="short">
            <RawText style={styles.skelCaption} testID="search-too-short">
              {t('search.tooShort')}
            </RawText>
          </View>
        )}
        {phase === 'typing' && (
          <View key="typing">
            <SkeletonCard typed={q} />
          </View>
        )}
        {phase === 'results' && result != null && (
          <View key="results" style={styles.resultWrap}>
            <TranslationCard
              result={result}
              sourceLang={langs?.sourceShort}
              targetLang={langs?.targetShort}
              currentIdx={currentIdx}
              onSetCurrent={setCurrentIdx}
              expandedRef={setResultAnchor}
              savedIds={savedIds}
              justSavedId={justSaved}
              onSave={save}
              // Premium only — the override RPC is server-gated, so showing the
              // pencil to a free user would be an affordance that can only fail.
              onSaveWithEdit={isPaid ? setEditingIdx : undefined}
              onDelete={setPendingUnsave}
              onRequestExample={(index) => {
                const id = result?.translations[index]?.id;
                if (id == null) return;
                // Already requested ⇒ this press is the error-state retry. The
                // query is cached with staleTime Infinity and retry:false, so
                // re-adding the id would be a no-op — force the refetch.
                if (exampleReqIds.has(id)) {
                  void refetchExample();
                  return;
                }
                setExampleReqIds((s) => new Set(s).add(id));
              }}
              exampleLoading={exampleLoading}
              examplesSupported={examplesSupported}
              exampleStatus={exampleStatus}
            />
          </View>
        )}
        {phase === 'noresults' && (
          <View key="noresults">
            <EmptyState
              illustration={<IllustSearchEmpty />}
              title={t('search.noResultsTitle')}
              body={t('search.noResultsBody')}
              networkNote={t('search.noResultsNetwork')}
            />
          </View>
        )}
        {phase === 'rejected' && rejectReason != null && (
          <View key="rejected">
            <EmptyState title={t('capture.rejectedTitle')} body={t(captureReasonI18nKey(rejectReason), { lang: langs?.sourceName ?? '' })} />
          </View>
        )}
        {/* Service failure ≠ "no results" (429-hardening): rate-limited/throttled
            reads as "busy, try again shortly"; anything else as unavailable. The
            user retries by pausing typing again — no auto-retry into a throttle. */}
        {phase === 'cooldown' && cooldown != null && (
          <View key="cooldown" testID="search-cooldown">
            <EmptyState
              illustration={<IllustNetworkError />}
              title={t(cooldown.reason === 'rate_limited' ? 'search.rateLimitedTitle' : 'search.busyTitle')}
              body={t(cooldown.reason === 'rate_limited' ? 'search.rateLimitedBody' : 'search.busyCountdownBody', {
                time: formatCountdown(secsLeft ?? 0),
              })}
            />
          </View>
        )}
        {phase === 'error' && (
          <View key="error">
            <EmptyState
              // The one illustration that carries a red accent — this is the only
              // branch here that means "unreachable" rather than "nothing found".
              illustration={<IllustNetworkError />}
              title={t(lookupError === 'busy' ? 'search.busyTitle' : 'search.unavailableTitle')}
              body={t(lookupError === 'busy' ? 'search.busyBody' : 'search.unavailableBody')}
            />
          </View>
        )}
      </ScrollIntoViewScrollView>
      )}

      {/* Shared delete confirmation — identical prompt to the Word List surfaces. */}
      <ConfirmDialog
        visible={pendingUnsave != null}
        icon={<IconTrash size={22} color={theme.color.danger} />}
        title={t('wordList.deleteTitle', { word: pendingUnsave != null ? (result?.translations[pendingUnsave]?.word ?? '') : '' })}
        body={t('wordList.deleteBody')}
        confirmLabel={t('wordList.deleteConfirm')}
        destructive
        onConfirm={confirmUnsave}
        onClose={() => setPendingUnsave(null)}
      />

      {/* Save-time translation edit (Premium). Confirm runs the ordinary save
          path with the corrected target — see `save`. */}
      <SaveWithEditSheet
        word={editingSense == null ? null : { headword: result?.sourceText ?? '', target: editingSense.word, pos: editingSense.pos }}
        isSaving={saveCard.isPending}
        onClose={() => setEditingIdx(null)}
        onConfirm={(target) => {
          const i = editingIdx;
          setEditingIdx(null);
          if (i != null) save(i, target);
        }}
      />
    </View>
  );
}

// Modal route: the same SearchView wrapped in a Screen, dismissed via router.back().
export function SearchScreen() {
  const router = useRouter();
  return (
    <Screen edges={['top', 'bottom']}>
      <SearchView onClose={() => router.back()} />
    </Screen>
  );
}

// ── Search-specific pieces (not reused → live here) ──────────────────────────

function IconXClose() {
  const { theme } = useUnistyles();
  return <IconX size={18} color={theme.color.textBody} />;
}

function DirectionToggle({
  direction,
  onChange,
  profile,
}: {
  direction: SearchDirection;
  onChange: (d: SearchDirection) => void;
  profile?: Profile;
}) {
  const { theme } = useUnistyles();
  const opts: SearchDirection[] = ['native_to_target', 'target_to_native'];
  return (
    <View style={styles.dirWrap}>
      <View style={styles.segmented}>
        {opts.map((value) => {
          const isActive = direction === value;
          const langs = profile ? directionLangs(profile, value) : null;
          const label = langs ? `${langs.sourceShort} → ${langs.targetShort}` : '· → ·';
          return (
            <Pressable
              key={value}
              onPress={() => onChange(value)}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              style={[styles.segBtn, isActive && { backgroundColor: theme.color.brand }]}
            >
              <RawText
                numberOfLines={1}
                style={[styles.segText, { color: isActive ? '#fff' : theme.color.textMuted, fontFamily: isActive ? theme.fonts.mono.bold : theme.fonts.mono.regular }]}
              >
                {label}
              </RawText>
            </Pressable>
          );
        })}
      </View>
      {/* 18 §A3: the full-sentence direction hint was cut — the toggle labels and
          the search-bar placeholder already state the direction. */}
    </View>
  );
}

function SearchBar({ value, onChange, onSubmit, placeholder, locked = false }: { value: string; onChange: (s: string) => void; onSubmit?: () => void; placeholder: string; locked?: boolean }) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const hasValue = value.length > 0;
  // Scales with Dynamic Type, capped where the input's own text is capped, so
  // large text still fits the fixed line (`SEARCH_LINE_PT`).
  const { fontScale } = useWindowDimensions();
  const lineHeight = Math.ceil(SEARCH_LINE_PT * Math.min(fontScale, FONT_SCALE_MAX));
  // WALKTHROUGH LOCK (bug found on build 12, 2026-09-24). Step w3 opens this
  // screen, and the input's `autoFocus` took keyboard focus as it mounted. The
  // tour's overlay blocks TOUCHES, not the keyboard: the keyboard rose over the
  // tooltip's Next/Back/Skip — the tour's only exits, since the backdrop is inert
  // by design — and typing replaced the demo word, swapping out the result card
  // w3b spotlights. The tour was stranded, the screen looked frozen.
  // So while the demo is on screen the field is display-only: no autoFocus, not
  // editable, and blurred if focus arrived first (the input can mount a render
  // before the tour publishes its step id).
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    if (!locked) return;
    inputRef.current?.blur();
    Keyboard.dismiss();
  }, [locked]);
  // …and it LOOKS display-only (`26` B13 follow-up, 2026-09-26): dimmed, no
  // clear ✕ (it would wipe the demo word the next step spotlights), announced as
  // disabled. A live-looking field that ignores typing read as "typing clears
  // the input" in dogfood.
  return (
    <View style={styles.searchPad} pointerEvents={locked ? 'none' : 'auto'}>
      <View style={[styles.searchBox, { borderColor: hasValue && !locked ? theme.color.brand : theme.color.border }, locked && styles.searchBoxLocked]}>
        <IconSearch size={17} color={hasValue ? theme.color.brand : theme.color.textMuted} />
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={theme.color.textFaint}
          autoFocus={!locked}
          editable={!locked}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          // The Search key means "this word is finished" — look it up now, not
          // after the pause (`26` B15).
          onSubmitEditing={onSubmit}
          accessibilityLabel={placeholder ?? t('common.search')}
          accessibilityState={{ disabled: locked }}
          // Maestro tap target (word-capture.yaml) — taps by id, never by
          // placeholder text (placeholder is locale/profile-dependent).
          testID="search-input"
          maxFontSizeMultiplier={FONT_SCALE_MAX}
          style={[styles.searchInput, { height: lineHeight, fontFamily: hasValue ? theme.fonts.serif.regular : theme.fonts.sans.regular }]}
        />
        {hasValue && !locked && (
          <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('search.clear')} testID="search-clear" style={styles.clear}>
            <IconX size={11} color={theme.color.textMuted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

// RecentList (18-session rework) — a vertical "floating" history under the search
// input with a FIXED fade mask: rows begin fading ~50% down the pane and are fully
// faded by ~90%. The list scrolls BENEATH the mask, so older searches surface into
// clarity as the user scrolls — a visible-but-unobtrusive history.
function RecentList({ recents, onTap, onDismiss }: { recents: string[]; onTap: (w: string) => void; onDismiss: (w: string) => void }) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  if (recents.length === 0) return null;
  const canvas = theme.color.canvas;
  return (
    <View style={styles.recentPane}>
      <RawText style={styles.recentLabel}>{t('search.recent')}</RawText>
      <View style={styles.recentListWrap}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.recentListContent} automaticallyAdjustKeyboardInsets>
          {recents.map((word) => (
            <View key={word}>
              <Pressable onPress={() => onTap(word)} accessibilityRole="button" style={({ pressed }) => [styles.recentRow, pressed && { opacity: 0.6 }]}>
                <IconClock size={13} color={theme.color.textFaint} />
                <RawText style={styles.recentWord} numberOfLines={1}>{word}</RawText>
                <Pressable onPress={() => onDismiss(word)} hitSlop={10} accessibilityLabel={t('search.removeA11y', { word })} style={styles.recentX}>
                  <IconX size={11} color={theme.color.textMuted} />
                </Pressable>
              </Pressable>
            </View>
          ))}
        </ScrollView>
        {/* Fixed fade mask: canvas-colored gradient, alpha 0 → 1 between 50% and
            90% of the pane (fully opaque below). pointerEvents none — the list
            underneath keeps scrolling. */}
        <Svg style={RNStyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
          <Defs>
            <LinearGradient id="recentsFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.5" stopColor={canvas} stopOpacity="0" />
              <Stop offset="0.9" stopColor={canvas} stopOpacity="1" />
              <Stop offset="1" stopColor={canvas} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#recentsFade)" />
        </Svg>
      </View>
    </View>
  );
}

function SkeletonCard({ typed }: { typed: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.skelWrap}>
      <RawText style={styles.skelCaption}>{t('search.translating', { typed })}</RawText>
      <View style={styles.skelCard}>
        <View style={styles.skelRow}>
          <View style={[styles.skel, { height: 36, width: '50%' }]} />
          <View style={[styles.skel, { height: 14, width: '28%' }]} />
        </View>
        <View style={[styles.skel, { height: 24, width: '65%', marginBottom: 10 }]} />
        <View style={styles.skelRow}>
          <View style={[styles.skel, { height: 28, width: 70, borderRadius: 14 }]} />
          <View style={[styles.skel, { height: 28, width: 60, borderRadius: 14 }]} />
          <View style={[styles.skel, { height: 28, width: 66, borderRadius: 14 }]} />
        </View>
        <View style={[styles.skel, { height: 13, width: '88%', marginBottom: 7 }]} />
        <View style={[styles.skel, { height: 13, width: '70%', marginBottom: 20 }]} />
        <View style={[styles.skel, { height: 48, borderRadius: 14 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => {
  const { color, fonts } = theme;
  return {
    fill: { flex: 1 },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: color.borderStrong, alignSelf: 'center', marginTop: 8, marginBottom: 4 },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 4, paddingBottom: 2, gap: 4 },
    // The two fixed-size ends never give up space; the toggle in the middle is
    // the only thing allowed to compress. flexShrink defaults to 0 in RN, so
    // these have to be stated even where they look like the obvious default.
    close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    headerSpacer: { minWidth: 32, alignItems: 'flex-end', flexShrink: 0 },

    // minWidth: 0 lets a flex child shrink below its content width — without it
    // the text's intrinsic size wins and the control overdraws its neighbours.
    dirWrap: { flex: 1, minWidth: 0, alignItems: 'center', gap: 7 },
    segmented: {
      flexDirection: 'row',
      backgroundColor: color.surfaceSunken,
      borderRadius: 10,
      padding: 3,
      gap: 2,
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    segBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, flexShrink: 1, minWidth: 0 },
    segText: { fontSize: 13, textAlign: 'center' },

    searchPad: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: color.surfaceSunken,
      borderRadius: 14,
      borderWidth: theme.borderWidth.base,
      // 9 + 24 (SEARCH_LINE_PT) + 9 = 42pt inside the border — the box's resting
      // height before B16 (11 + 20 + 11), now held in both states.
      paddingVertical: 9,
      paddingHorizontal: 14,
    },
    searchBoxLocked: { opacity: 0.6 },
    searchInput: { flex: 1, fontSize: 16, color: color.textStrong, padding: 0 },
    clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: color.borderStrong, alignItems: 'center', justifyContent: 'center' },

    content: { paddingBottom: 32 },
    resultWrap: { paddingHorizontal: 16, paddingTop: 8 },

    recentPane: { flex: 1, paddingHorizontal: 16, paddingTop: 4 },
    recentListWrap: { flex: 1, position: 'relative' },
    recentListContent: { paddingBottom: 24 },
    recentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
    recentWord: { flex: 1, fontFamily: fonts.serif.regular, fontSize: 16, color: color.textBody },
    recentX: { width: 18, height: 18, borderRadius: 9, backgroundColor: color.border, alignItems: 'center', justifyContent: 'center' },
    recentLabel: { fontFamily: fonts.sans.bold, fontSize: 10, color: color.textMuted, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 10 },

    skelWrap: { paddingHorizontal: 16, paddingTop: 8 },
    skelCaption: { fontFamily: fonts.serif.regular, fontSize: 13, color: color.textMuted, marginBottom: 14 },
    skelTyped: { fontFamily: fonts.serif.regular, fontStyle: 'italic', color: color.textBody },
    skelCard: { backgroundColor: color.surfaceCard, borderWidth: theme.borderWidth.thin, borderColor: color.border, borderRadius: 18, padding: 18 },
    skelRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginBottom: 16 },
    skel: { backgroundColor: color.skeletonBase, borderRadius: 6 },
  };
});
