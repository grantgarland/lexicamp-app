// Spec 27 §6.3 — the playback wrapper. expo-audio is the controllable fake from
// src/test/setup.ts: `__audio.emit({...})` drives the last player's status.
import * as audio from '@/lib/audio';

const expoAudio = require('expo-audio') as {
  setAudioModeAsync: jest.Mock;
  createAudioPlayer: jest.Mock;
  __audio: {
    players: { source: unknown; played: number; removed: boolean }[];
    last: () => { source: unknown; played: number; removed: boolean };
    emit: (s: object) => void;
    reset: () => void;
  };
};
const fake = expoAudio.__audio;

/** Let play() get past its awaited audio-mode call. */
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  audio.stop();
  fake.reset();
});

describe('lib/audio', () => {
  it('sets the audio mode once: plays in silent mode, ducks music, no background audio', async () => {
    const p1 = audio.play('https://clip/1.mp3', 'a');
    await flush();
    fake.emit({ playing: true });
    await p1;
    const p2 = audio.play('https://clip/2.mp3', 'b');
    await flush();
    fake.emit({ playing: true });
    await p2;
    expect(expoAudio.setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(expoAudio.setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true,
      interruptionMode: 'duckOthers',
      shouldPlayInBackground: false,
    });
  });

  it('loading → playing → idle, tagged with the owner', async () => {
    const seen: string[] = [];
    const unsub = audio.subscribe(() => seen.push(`${audio.getSnapshot().owner}:${audio.getSnapshot().state}`));
    const p = audio.play('https://clip/1.mp3', 'a');
    await flush();
    expect(fake.last().played).toBe(1);
    fake.emit({ playing: true });
    await p;
    fake.emit({ didJustFinish: true });
    unsub();
    expect(seen).toEqual(['a:loading', 'a:playing', 'null:idle']);
    expect(fake.last().removed).toBe(true);
  });

  it('one shared player: a new play stops the previous clip', async () => {
    const p1 = audio.play('https://clip/1.mp3', 'a');
    await flush();
    fake.emit({ playing: true });
    await p1;
    const first = fake.last();
    const p2 = audio.play('https://clip/2.mp3', 'b');
    await flush();
    expect(first.removed).toBe(true);
    fake.emit({ playing: true });
    await p2;
    expect(audio.getSnapshot()).toEqual({ owner: 'b', state: 'playing' });
  });

  it('stop(owner) only silences that owner’s clip', async () => {
    const p = audio.play('https://clip/1.mp3', 'a');
    await flush();
    fake.emit({ playing: true });
    await p;
    audio.stop('b');
    expect(audio.getSnapshot()).toEqual({ owner: 'a', state: 'playing' });
    audio.stop('a');
    expect(audio.getSnapshot()).toEqual({ owner: null, state: 'idle' });
  });

  it('accepts a bundled asset id (the mock DataSource’s silent clip)', async () => {
    const p = audio.play(42, 'a');
    await flush();
    expect(fake.last().source).toBe(42);
    fake.emit({ playing: true });
    await p;
  });

  it('rejects when playback never starts (offline), and returns to idle', async () => {
    jest.useFakeTimers();
    try {
      const p = audio.play('https://clip/never.mp3', 'a');
      await Promise.resolve();
      await Promise.resolve();
      jest.advanceTimersByTime(audio.PLAY_START_TIMEOUT_MS);
      await expect(p).rejects.toThrow('playback_failed');
      expect(audio.getSnapshot()).toEqual({ owner: null, state: 'idle' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('a play superseded before it starts resolves quietly (no error toast for a stale press)', async () => {
    const p1 = audio.play('https://clip/1.mp3', 'a');
    await flush();
    const p2 = audio.play('https://clip/2.mp3', 'b');
    await expect(p1).resolves.toBeUndefined();
    await flush();
    fake.emit({ playing: true });
    await p2;
  });
});
