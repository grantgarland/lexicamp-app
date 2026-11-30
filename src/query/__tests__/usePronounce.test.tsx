// Spec 27 §7 — the press-only rule, behaviourally. Rendering, re-rendering and
// remounting a speaker must make ZERO pronounce calls; the first press makes
// exactly one; later presses of the same word play from the session memo.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { PronounceError } from '@/data/pronounceError';
import type { PronounceRef } from '@/domain/pronunciation';

const mockGetPronunciation = jest.fn();
jest.mock('@/data', () => ({ dataSource: { getPronunciation: (...a: unknown[]) => mockGetPronunciation(...a) } }));
// hooks.ts imports these for OTHER hooks; keep the native/Supabase graph out.
jest.mock('@/auth/session', () => ({ useSession: () => ({ session: null }) }));
jest.mock('@/data/outbox', () => ({ commitWithOutbox: jest.fn() }));

const mockShowToast = jest.fn();
jest.mock('@/store/uiStore', () => ({
  useUiStore: (sel: (s: { showToast: typeof mockShowToast }) => unknown) => sel({ showToast: mockShowToast }),
}));

import { __resetPronounceSession, usePronounce } from '@/query/hooks';
import * as audio from '@/lib/audio';

const fake = (require('expo-audio') as { __audio: { emit: (s: object) => void; reset: () => void; players: unknown[] } }).__audio;

const REF: PronounceRef = { translationId: 't1', side: 'target', senseKey: 'дом' };

function wrapper({ children }: { children: ReactNode }) {
  // gcTime: Infinity schedules no GC timer. TanStack's default 5-minute timer
  // kept jest alive for 5 minutes after the last test.
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

/** Press, then let the fake player report that playback started. */
async function pressAndPlay(press: () => Promise<void>) {
  let p!: Promise<void>;
  act(() => {
    p = press();
  });
  await waitFor(() => expect(fake.players.length).toBeGreaterThan(0));
  await act(async () => {
    await new Promise((r) => setImmediate(r));
    fake.emit({ playing: true });
    await p;
  });
}

beforeEach(() => {
  mockGetPronunciation.mockReset();
  mockShowToast.mockReset();
  __resetPronounceSession();
  audio.stop();
  fake.reset();
});

describe('usePronounce — press-only (27 §7)', () => {
  it('rendering, re-rendering and remounting never call the pronounce function', () => {
    const { rerender, unmount } = renderHook((p: { r: PronounceRef }) => usePronounce(p.r), { wrapper, initialProps: { r: REF } });
    rerender({ r: { ...REF } });
    rerender({ r: { translationId: 't2', side: 'source' } });
    unmount();
    renderHook(() => usePronounce(REF), { wrapper });
    expect(mockGetPronunciation).not.toHaveBeenCalled();
  });

  it('the first press calls it exactly once and plays the returned clip', async () => {
    mockGetPronunciation.mockResolvedValue({ url: 'https://cdn/dom.mp3', cached: false });
    const { result } = renderHook(() => usePronounce(REF), { wrapper });
    await pressAndPlay(result.current.press);
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
    expect(mockGetPronunciation).toHaveBeenCalledWith(REF);
    expect(result.current.state).toBe('playing');
  });

  it('later presses of the same word play from the session memo, with no new call, even after a remount', async () => {
    mockGetPronunciation.mockResolvedValue({ url: 'https://cdn/dom.mp3', cached: false });
    const first = renderHook(() => usePronounce(REF), { wrapper });
    await pressAndPlay(first.result.current.press);
    act(() => fake.emit({ didJustFinish: true }));
    first.unmount();

    const second = renderHook(() => usePronounce({ ...REF }), { wrapper });
    await pressAndPlay(second.result.current.press);
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
    expect(fake.players).toHaveLength(2); // it DID play twice
  });

  it('a second tap while playing stops the clip instead of fetching again', async () => {
    mockGetPronunciation.mockResolvedValue({ url: 'https://cdn/dom.mp3', cached: false });
    const { result } = renderHook(() => usePronounce(REF), { wrapper });
    await pressAndPlay(result.current.press);
    await act(async () => {
      await result.current.press();
    });
    expect(result.current.state).toBe('idle');
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
  });

  it('unmounting stops this button’s clip', async () => {
    mockGetPronunciation.mockResolvedValue({ url: 'https://cdn/dom.mp3', cached: false });
    const { result, unmount } = renderHook(() => usePronounce(REF), { wrapper });
    await pressAndPlay(result.current.press);
    unmount();
    expect(audio.getSnapshot().state).toBe('idle');
  });

  it('busy → a toast with the server’s honest wait, nothing played', async () => {
    mockGetPronunciation.mockRejectedValue(new PronounceError('busy', 44));
    const { result } = renderHook(() => usePronounce(REF), { wrapper });
    await act(async () => {
      await result.current.press();
    });
    expect(mockShowToast).toHaveBeenCalledWith({ variant: 'warning', message: 'Audio is busy. Try again in 44s.' });
    expect(fake.players).toHaveLength(0);
  });

  it('unavailable (422) → a toast, and the button hides for the session', async () => {
    mockGetPronunciation.mockRejectedValue(new PronounceError('unavailable'));
    const { result } = renderHook(() => usePronounce(REF), { wrapper });
    expect(result.current.hidden).toBe(false);
    await act(async () => {
      await result.current.press();
    });
    expect(result.current.hidden).toBe(true);
    expect(mockShowToast).toHaveBeenCalledWith({ variant: 'info', message: 'No audio for this word yet.' });
    // A hidden button's press is a no-op: no second call.
    await act(async () => {
      await result.current.press();
    });
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
  });

  it('any other failure → a retryable error toast, and the next press tries again', async () => {
    mockGetPronunciation.mockRejectedValueOnce(new PronounceError('error'));
    const { result } = renderHook(() => usePronounce(REF), { wrapper });
    await act(async () => {
      await result.current.press();
    });
    expect(mockShowToast).toHaveBeenCalledWith({ variant: 'warning', message: "Couldn't load audio. Try again." });
    mockGetPronunciation.mockResolvedValueOnce({ url: 'https://cdn/dom.mp3', cached: true });
    await pressAndPlay(result.current.press);
    expect(mockGetPronunciation).toHaveBeenCalledTimes(2);
  });
});
