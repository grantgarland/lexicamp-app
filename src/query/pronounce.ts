// Pronunciation hook (spec 27 §6.3), split out of hooks.ts on purpose: the
// speaker button lives in the UI kit (TranslationCard, QuizCard, the detail
// sheet), and importing hooks.ts from there would drag auth, push and
// expo-router into every component. This module depends only on the data
// source, the playback wrapper, the toast store and i18n.
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer, useSyncExternalStore } from 'react';

import { dataSource as ds } from '@/data';
import { isPronounceError } from '@/data/pronounceError';
import { pronounceRefKey, type PronounceRef, type PronounceSource } from '@/domain/pronunciation';
import i18n from '@/i18n';
import * as audio from '@/lib/audio';
import { useUiStore } from '@/store/uiStore';

// ── Pronunciation (spec 27 §6.3) ─────────────────────────────────────────────
// 🔒 THE PRESS-ONLY RULE (27 §0, §7). `ds.getPronunciation` is called from ONE
// place — the mutation below — and a mutation only runs when `press()` calls it.
// A query would refetch on mount, focus and reconnect, which is exactly what the
// rule forbids, so this is deliberately NOT a query. pronounceCallsite.test.ts
// fails CI if getPronunciation is called anywhere else in src/.

/** Session memo of resolved clip URLs, keyed by pronounceRefKey. A second press
 *  of the same word plays without calling the function again. Module-level on
 *  purpose: not persisted, not garbage-collected mid-session, gone on relaunch
 *  (the server cache makes a relaunch's first press cheap anyway). */
const clipUrls = new Map<string, PronounceSource>();
/** Presses the server answered 422 (no voice / echo): hide that button for the
 *  rest of the session instead of offering a press that can never work. */
const unavailable = new Set<string>();

/** Test hook: forget the session memo between tests. */
export function __resetPronounceSession() {
  clipUrls.clear();
  unavailable.clear();
}

export type PronounceState = 'idle' | 'loading' | 'playing';

/** One speaker button's state + its press handler. `ref` null/undefined → an
 *  inert button (callers normally don't render one at all). */
export function usePronounce(ref: PronounceRef | null | undefined) {
  const showToast = useUiStore((s) => s.showToast);
  const key = ref != null ? JSON.stringify(pronounceRefKey(ref)) : null;
  const playback = useSyncExternalStore(audio.subscribe, audio.getSnapshot, audio.getSnapshot);
  // Bumped when this key joins `unavailable`, so the button re-renders hidden.
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const fetchClip = useMutation({
    mutationFn: (r: PronounceRef) => ds.getPronunciation(r),
    retry: 0, // never retry into a rate limit; the user can press again
  });
  const { mutateAsync, isPending } = fetchClip;

  // Unmounting (closing the sheet, leaving the quiz) silences THIS button's clip
  // only; another button's clip keeps playing.
  useEffect(() => () => {
    if (key != null) audio.stop(key);
  }, [key]);

  const press = useCallback(async () => {
    if (ref == null || key == null || unavailable.has(key)) return;
    const now = audio.getSnapshot();
    if (now.owner === key && now.state !== 'idle') {
      audio.stop(key); // second tap while playing = stop
      return;
    }
    let source = clipUrls.get(key);
    if (source == null) {
      try {
        source = (await mutateAsync(ref)).url;
        clipUrls.set(key, source);
      } catch (e) {
        if (isPronounceError(e) && e.kind === 'unavailable') {
          unavailable.add(key);
          bump();
          showToast({ variant: 'info', message: i18n.t('pronounce.unavailable') });
        } else if (isPronounceError(e) && e.kind === 'busy') {
          showToast({
            variant: 'warning',
            message:
              e.retryAfterSeconds != null
                ? i18n.t('pronounce.busy', { seconds: e.retryAfterSeconds })
                : i18n.t('pronounce.busyNoTime'),
          });
        } else {
          showToast({ variant: 'warning', message: i18n.t('pronounce.error') });
        }
        return;
      }
    }
    try {
      await audio.play(source, key);
    } catch {
      showToast({ variant: 'warning', message: i18n.t('pronounce.playError') });
    }
  }, [ref, key, mutateAsync, showToast]);

  const state: PronounceState = isPending ? 'loading' : key != null && playback.owner === key ? playback.state : 'idle';
  return { state, press, hidden: key != null && unavailable.has(key) };
}
