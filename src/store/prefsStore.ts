// Per-device preferences (03 "Client-side state, not stored in DB"): last-used
// search direction + recent searches + UI locale + quiz length + one-time UI
// dismissals. Persisted across restarts via zustand/persist over AsyncStorage
// (03's intent).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { QUIZ_LENGTH_DEFAULT, QUIZ_LENGTHS } from '@/domain/quiz';
import type { SearchDirection } from '@/domain/types';
import i18n, { type AppLocale } from '@/i18n';

// Storage-sanity bound only — NOT a UX gate (Casey, 2026-07-16: recents must not
// cap at 5; the fading list can hold a long history).
const RECENTS_CAP = 100;

// The quiz-length ladder lives in domain/quiz (one definition shared with the
// data layer's write validation); re-exported here so existing store-side
// import sites keep working unchanged.
export { QUIZ_LENGTH_DEFAULT, QUIZ_LENGTH_FREE, QUIZ_LENGTHS } from '@/domain/quiz';

/** Snap an arbitrary persisted value onto the ladder (nearest; ties round down). */
export function snapQuizLength(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return QUIZ_LENGTH_DEFAULT;
  let best: number = QUIZ_LENGTH_DEFAULT;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const v of QUIZ_LENGTHS) {
    const d = Math.abs(v - n);
    if (d < bestDist) {
      best = v;
      bestDist = d;
    }
  }
  return best;
}

interface PrefsState {
  searchDirection: SearchDirection;
  /** Recent searches PER USER (18-session: only words the active account actually
   *  searched — no seeds, no cross-account bleed on a shared device). */
  recentsByUser: Record<string, string[]>;
  /** Active UI locale (app chrome language) — follows the OS; not persisted (D3). */
  locale: AppLocale;
  /** Cards per study session (premium-selectable; free tier pinned to QUIZ_LENGTH_FREE). */
  quizLength: number;
  /** Settings → Show romanization (spec 27 R6). Device pref, default ON:
   *  intermediate learners of ja/zh/ko want to wean off the Latin reading. */
  showRomanization: boolean;
  /** Home "How Lexicamp works" card dismissed (17 §H3). Content stays reachable in Settings. */
  eduCardDismissed: boolean;
  /** First-run walkthrough completed or skipped (18 §F2) — the tour never auto-fires twice. */
  walkthroughDone: boolean;
  /** The post-first-save reminders prompt has been shown (3.5, spec `24`).
   *  ⚠️ Set when SHOWN, not when accepted: iOS grants exactly one permission
   *  prompt per install, so re-asking a decliner cannot work and only annoys.
   *  Reminders stay reachable from Settings, which is the real second chance. */
  notifPromptSeen: boolean;
  /** Real study sessions finished AND saved on this device (lib/reviewPrompt).
   *  Per-device on purpose: an App Store rating belongs to the Apple ID on the
   *  phone, not to the Lexicamp account, so this is not a server fact. */
  sessionsCompleted: number;
  /** When the system rating prompt was last REQUESTED (ms epoch), or null.
   *  ⚠️ Requested, not shown: StoreKit decides whether the sheet appears and
   *  reports nothing back, so this is the only fact the app can know. */
  reviewAskedAt: number | null;
  setSearchDirection: (d: SearchDirection) => void;
  addRecent: (userId: string, word: string) => void;
  removeRecent: (userId: string, word: string) => void;
  /** Switch the UI language at runtime; drives react-i18next re-renders. */
  setLocale: (locale: AppLocale) => void;
  setQuizLength: (n: number) => void;
  setShowRomanization: (v: boolean) => void;
  setEduCardDismissed: (v: boolean) => void;
  setWalkthroughDone: (v: boolean) => void;
  setNotifPromptSeen: (v: boolean) => void;
  noteSessionCompleted: () => void;
  setReviewAskedAt: (ts: number) => void;
}

export const usePrefsStore = create<PrefsState>()(
  persist(
    (set) => ({
      // 03 default: native_to_target.
      searchDirection: 'native_to_target',
      recentsByUser: {},
      locale: i18n.language as AppLocale,
      quizLength: QUIZ_LENGTH_DEFAULT,
      showRomanization: true,
      eduCardDismissed: false,
      walkthroughDone: false,
      notifPromptSeen: false,
      sessionsCompleted: 0,
      reviewAskedAt: null,
      setSearchDirection: (searchDirection) => set({ searchDirection }),
      setLocale: (locale) => {
        i18n.changeLanguage(locale);
        set({ locale });
      },
      setQuizLength: (quizLength) => set({ quizLength }),
      setShowRomanization: (showRomanization) => set({ showRomanization }),
      setEduCardDismissed: (eduCardDismissed) => set({ eduCardDismissed }),
      setWalkthroughDone: (walkthroughDone) => set({ walkthroughDone }),
      setNotifPromptSeen: (notifPromptSeen) => set({ notifPromptSeen }),
      noteSessionCompleted: () => set((s) => ({ sessionsCompleted: s.sessionsCompleted + 1 })),
      setReviewAskedAt: (reviewAskedAt) => set({ reviewAskedAt }),
      addRecent: (userId, word) =>
        set((s) => {
          const cur = s.recentsByUser[userId] ?? [];
          const next = [word, ...cur.filter((w) => w !== word)].slice(0, RECENTS_CAP);
          return { recentsByUser: { ...s.recentsByUser, [userId]: next } };
        }),
      removeRecent: (userId, word) =>
        set((s) => ({
          recentsByUser: { ...s.recentsByUser, [userId]: (s.recentsByUser[userId] ?? []).filter((w) => w !== word) },
        })),
    }),
    {
      name: 'lexicamp-prefs',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      // v0 → v1: recents moved from a device-global seeded array to per-user maps.
      // The old array (incl. the demo seeds montaña/recordar/fluidez) is DROPPED —
      // seeds must never surface as a user's history.
      // v1 → v2: quiz-length ladder changed to 10/20/40/80 — persisted 60/100
      // values snap to the nearest rung (60→40, 100→80).
      migrate: (persisted) => {
        const p = persisted as Record<string, unknown>;
        delete p.recents;
        if (p.recentsByUser == null) p.recentsByUser = {};
        p.quizLength = snapQuizLength(p.quizLength);
        return p;
      },
      // 18 §A8 (D3): the UI locale is NOT persisted — it follows the OS/per-app
      // language setting on every launch.
      partialize: (s) => ({
        searchDirection: s.searchDirection,
        recentsByUser: s.recentsByUser,
        quizLength: s.quizLength,
        // Absent in pre-27 persisted state → the default (true) applies on merge.
        showRomanization: s.showRomanization,
        eduCardDismissed: s.eduCardDismissed,
        walkthroughDone: s.walkthroughDone,
        // Both MUST persist: an un-persisted `reviewAskedAt` would re-request
        // the rating sheet after every cold start (prefsStore.test pins this).
        sessionsCompleted: s.sessionsCompleted,
        reviewAskedAt: s.reviewAskedAt,
      }),
    },
  ),
);
