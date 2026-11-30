// Jest setup — mocks for native modules the pure-logic suites touch transitively.
// `@/i18n` calls expo-localization's getLocales() at import time; pin it to 'en'
// so i18n-dependent derivations (languageName etc.) are deterministic in tests.
// `virtual: true` lets the mock resolve even in environments without the real
// native package (e.g. the sandbox scratch runner).
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }), {
  virtual: true,
});

// In-memory AsyncStorage — outbox/persister tests exercise real read/write
// semantics without the native module (virtual → also works in the scratch env).
jest.mock(
  '@react-native-async-storage/async-storage',
  () => {
    let store: Record<string, string> = {};
    return {
      __esModule: true,
      default: {
        getItem: async (k: string) => store[k] ?? null,
        setItem: async (k: string, v: string) => {
          store[k] = v;
        },
        removeItem: async (k: string) => {
          delete store[k];
        },
        clear: async () => {
          store = {};
        },
      },
    };
  },
  { virtual: true },
);

// expo-audio (spec 27 §6.3) — imported only by src/lib/audio.ts, which every
// hooks consumer reaches transitively. A controllable fake player: tests call
// `__audio.emit({ playing: true })` / `{ didJustFinish: true }` to drive status.
jest.mock(
  'expo-audio',
  () => {
    const players: { source: unknown; listeners: ((mockStatus: object) => void)[]; played: number; removed: boolean }[] = [];
    const createAudioPlayer = jest.fn((source: unknown) => {
      const p = { source, listeners: [] as ((mockStatus: object) => void)[], played: 0, removed: false };
      players.push(p);
      return {
        play: () => {
          p.played += 1;
        },
        pause: () => {},
        remove: () => {
          p.removed = true;
        },
        addListener: (_event: string, cb: (mockStatus: object) => void) => {
          p.listeners.push(cb);
          return { remove: () => (p.listeners = p.listeners.filter((l) => l !== cb)) };
        },
      };
    });
    return {
      __esModule: true,
      createAudioPlayer,
      setAudioModeAsync: jest.fn(async () => {}),
      __audio: {
        players,
        last: () => players[players.length - 1],
        emit: (mockStatus: object) => players[players.length - 1]?.listeners.forEach((l) => l(mockStatus)),
        reset: () => {
          players.length = 0;
          createAudioPlayer.mockClear();
        },
      },
    };
  },
  { virtual: true },
);
