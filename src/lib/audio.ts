// Pronunciation playback (spec 27 §6.3). The ONLY file that imports expo-audio,
// mirroring "fsrs.ts is the only file importing ts-fsrs": swap or mock playback
// here and nowhere else (src/test/setup.ts mocks expo-audio for jest).
//
// One shared player for the whole app: starting a clip stops whatever was
// playing, so two speaker buttons can never talk over each other. Each play is
// tagged with an `owner` key (the press's pronounceRefKey) so a button can tell
// whether the clip playing is ITS clip.
//
// Audio mode is set lazily on the first play, never at app start: the user
// pressed a speaker, so we play even with the silent switch on, duck (not stop)
// their music, and never claim background audio (app.json disables the
// plugin's background mode and microphone permission).
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import type { PronounceSource } from '@/domain/pronunciation';

export type PlaybackState = 'idle' | 'loading' | 'playing';
export interface PlaybackSnapshot {
  owner: string | null;
  state: PlaybackState;
}

/** A clip that hasn't started within this long is treated as failed. Real clips
 *  are ~11 KB from a CDN, so anything near this means the network is gone. */
export const PLAY_START_TIMEOUT_MS = 8000;

let player: AudioPlayer | null = null;
let statusSub: { remove(): void } | null = null;
let startTimer: ReturnType<typeof setTimeout> | null = null;
let settleStart: ((ok: boolean) => void) | null = null;
let modeReady: Promise<void> | null = null;
let snapshot: PlaybackSnapshot = { owner: null, state: 'idle' };
const listeners = new Set<() => void>();

function set(next: PlaybackSnapshot) {
  if (next.owner === snapshot.owner && next.state === snapshot.state) return;
  snapshot = next; // new object → useSyncExternalStore sees the change
  listeners.forEach((l) => l());
}

function teardown() {
  if (startTimer != null) clearTimeout(startTimer);
  startTimer = null;
  statusSub?.remove();
  statusSub = null;
  player?.remove();
  player = null;
}

/** Resolve the pending play() as cancelled (a newer play or a stop won). */
function cancelPendingStart() {
  const settle = settleStart;
  settleStart = null;
  settle?.(true);
}

function ensureAudioMode(): Promise<void> {
  modeReady ??= setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: 'duckOthers',
    shouldPlayInBackground: false,
  }).catch((e) => {
    modeReady = null; // retry on the next press rather than never again
    throw e;
  });
  return modeReady;
}

/** Play `source`, tagged `owner`. Resolves once playback STARTS (or is
 *  superseded by another play/stop); rejects if it never starts. */
export async function play(source: PronounceSource, owner: string): Promise<void> {
  cancelPendingStart();
  teardown();
  set({ owner, state: 'loading' });
  await ensureAudioMode();
  if (snapshot.owner !== owner) return; // superseded while the mode was being set

  const p = createAudioPlayer(source);
  player = p;
  await new Promise<void>((resolve, reject) => {
    settleStart = (ok) => (ok ? resolve() : reject(new Error('playback_failed')));
    statusSub = p.addListener('playbackStatusUpdate', (s) => {
      if (player !== p) return;
      if (s.didJustFinish) {
        teardown();
        set({ owner: null, state: 'idle' });
        cancelPendingStart();
      } else if (s.playing) {
        if (startTimer != null) clearTimeout(startTimer);
        startTimer = null;
        set({ owner, state: 'playing' });
        cancelPendingStart();
      }
    });
    startTimer = setTimeout(() => {
      if (player !== p) return;
      teardown();
      set({ owner: null, state: 'idle' });
      const settle = settleStart;
      settleStart = null;
      settle?.(false);
    }, PLAY_START_TIMEOUT_MS);
    p.play();
  });
}

/** Stop playback. With `owner`, only if that owner's clip is the one playing
 *  (so an unmounting button can't silence a different button's clip). */
export function stop(owner?: string): void {
  if (owner != null && snapshot.owner !== owner) return;
  cancelPendingStart();
  teardown();
  set({ owner: null, state: 'idle' });
}

/** useSyncExternalStore plumbing. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getSnapshot = (): PlaybackSnapshot => snapshot;
