// @ts-nocheck — jest mock factories forbid out-of-scope identifiers (see
// TranslationCardExample.test.tsx). Runs through babel; excluded from tsc.
//
// Spec 27 §7, per surface: render each real surface with the REAL usePronounce
// and a spy data source, and prove (1) rendering makes ZERO pronounce calls and
// (2) a press makes exactly one. Plus the §3 placement rules on each surface:
// speaker only for the learning language, never on a recall front, never on an
// unsaveable sense; romanization only where the view-model put it.

jest.mock('react-native-unistyles', () => {
  const { lightTheme } = require('@/theme/theme');
  return {
    StyleSheet: { create: (s) => (typeof s === 'function' ? s(lightTheme) : s), configure: () => {} },
    createUnistylesElement: (c) => c,
    useUnistyles: () => ({ theme: lightTheme }),
    UnistylesRuntime: { setRootViewBackgroundColor: () => {} },
  };
});

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const builder = () => {
    const b = {};
    const chain = () => b;
    b.duration = chain;
    b.delay = chain;
    return b;
  };
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (c) => c },
    View,
    FadeIn: builder(),
    FadeOut: builder(),
    LinearTransition: builder(),
    useSharedValue: (v) => ({ value: v }),
    useAnimatedStyle: (fn) => (typeof fn === 'function' ? fn() : {}),
    withTiming: (v) => v,
    runOnJS: (fn) => fn,
    cancelAnimation: () => {},
    useReducedMotion: () => false,
  };
});

// SearchScreen is imported only for its pure toCardResult view-model; stub the
// module graph it pulls in at import time (same isolation as maestroSelectors).
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: (props) => props.children,
}));

const mockGetPronunciation = jest.fn();
jest.mock('@/data', () => ({ dataSource: { getPronunciation: (...a) => mockGetPronunciation(...a) } }));
jest.mock('@/store/uiStore', () => ({ useUiStore: (sel) => sel({ showToast: jest.fn() }) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { LookupResult } from '@/domain/translation';
import { __resetPronounceSession } from '@/query/pronounce';
import { toCardResult } from '@/screens/SearchScreen';
import { QuizCardBack, QuizCardFront } from '@/ui/QuizCard';
import { TranslationCard } from '@/ui/TranslationCard';

const t = (k) => k;
const qc = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity, retry: false } } });
const wrap = (ui) => render(<QueryClientProvider client={qc()}>{ui}</QueryClientProvider>);

// en→ru lookup for an English-native user learning Russian.
const EN_RU: LookupResult = {
  translationId: 'row1',
  normalizedSource: 'house',
  displaySource: 'house',
  sourceLang: 'en',
  targetLang: 'ru',
  entryKind: 'word',
  provider: 'azure_dictionary',
  senses: [
    { normalizedTarget: 'дом', displayTarget: 'дом', posTag: 'NOUN', confidence: 0.9, prefixWord: '', backTranslations: [], romanization: 'dom' },
    { normalizedTarget: 'house', displayTarget: 'house', posTag: 'NOUN', confidence: 0.1, prefixWord: '', backTranslations: [], quality: 'unsaveable', qualityReason: 'echo' },
  ],
};
// The same pair searched the other way (ru→en): the headword is the learning word.
const RU_EN: LookupResult = {
  ...EN_RU,
  translationId: 'row2',
  normalizedSource: 'дом',
  displaySource: 'дом',
  sourceLang: 'ru',
  targetLang: 'en',
  sourceRomanization: 'dom',
  senses: [{ normalizedTarget: 'house', displayTarget: 'house', posTag: 'NOUN', confidence: 0.9, prefixWord: '', backTranslations: [] }],
};
const OPTS = { nativeLang: 'en', showRomanization: true };

function card(result, currentIdx = 0) {
  return (
    <TranslationCard result={result} currentIdx={currentIdx} onSetCurrent={() => {}} onSave={() => {}} onDelete={() => {}} />
  );
}

beforeEach(() => {
  mockGetPronunciation.mockReset();
  mockGetPronunciation.mockResolvedValue({ url: 'https://cdn/clip.mp3', cached: true });
  __resetPronounceSession();
});

describe('search card (toCardResult + TranslationCard)', () => {
  it('native→target search: speaker + romanization on the expanded Russian sense, none on the English headword', () => {
    const r = toCardResult(EN_RU, t, 'ru', undefined, OPTS);
    expect(r.headwordPronounce).toBeUndefined();
    expect(r.phonetic).toBe('');
    expect(r.translations[0].pronounce).toEqual({ translationId: 'row1', side: 'target', senseKey: 'дом' });
    expect(r.translations[0].romanization).toBe('dom');
  });

  it('rule 1: an unsaveable (echo) sense gets neither', () => {
    const r = toCardResult(EN_RU, t, 'ru', undefined, OPTS);
    expect(r.translations[1].pronounce).toBeUndefined();
    expect(r.translations[1].romanization).toBeUndefined();
  });

  it('target→native search: the headword carries the speaker and the romanization line', () => {
    const r = toCardResult(RU_EN, t, 'ru', undefined, OPTS);
    expect(r.headwordPronounce).toEqual({ translationId: 'row2', side: 'source' });
    expect(r.phonetic).toBe('dom');
    expect(r.translations[0].pronounce).toBeUndefined();
  });

  it('R6 off: no romanization anywhere, speakers unaffected', () => {
    const r = toCardResult(RU_EN, t, 'ru', undefined, { ...OPTS, showRomanization: false });
    expect(r.phonetic).toBe('');
    expect(r.headwordPronounce).toBeDefined();
  });

  it('R4: a Russian-native user sees no romanization of Russian', () => {
    const r = toCardResult(RU_EN, t, 'en', undefined, { nativeLang: 'ru', showRomanization: true });
    expect(r.phonetic).toBe('');
  });

  it('renders with zero pronounce calls; a press on the sense speaker makes exactly one', async () => {
    wrap(card(toCardResult(EN_RU, t, 'ru', undefined, OPTS)));
    expect(screen.getByTestId('pronounce-result-sense')).toBeTruthy();
    expect(screen.getByTestId('result-sense-romanization').props.children).toBe('dom');
    expect(screen.queryByTestId('pronounce-result-headword')).toBeNull();
    expect(mockGetPronunciation).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('pronounce-result-sense'));
    });
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
    expect(mockGetPronunciation).toHaveBeenCalledWith({ translationId: 'row1', side: 'target', senseKey: 'дом' });
  });

  it('a Latin result keeps the old header exactly: empty phonetic line, no speaker, no romanization', () => {
    const es = { ...EN_RU, targetLang: 'es', senses: [{ ...EN_RU.senses[0], displayTarget: 'casa', normalizedTarget: 'casa', romanization: undefined }] };
    wrap(card(toCardResult(es, t, 'ru', undefined, OPTS)));
    expect(screen.queryByTestId('result-romanization')).toBeNull();
    expect(screen.queryByTestId('pronounce-result-sense')).toBeNull();
  });
});

describe('quiz faces', () => {
  const CONTENT = {
    frontWord: 'house',
    frontPrompt: 'Recall the Russian word.',
    backWord: 'дом',
    backRomanization: 'dom',
    backPronounce: { translationId: 'row1', side: 'target', senseKey: 'дом' },
  };

  it('back: speaker + romanization; rendering makes zero calls, a press makes one', async () => {
    wrap(<QuizCardBack tier="hc" card={CONTENT} />);
    expect(screen.getByTestId('quiz-back-romanization').props.children).toBe('dom');
    expect(mockGetPronunciation).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('pronounce-quiz-back'));
    });
    expect(mockGetPronunciation).toHaveBeenCalledTimes(1);
  });

  it('rule 2: a recall front shows no speaker and no reading, even if handed one', () => {
    wrap(<QuizCardFront tier="hc" mode="recall" card={{ ...CONTENT, frontRomanization: 'should-not-show' }} onReveal={() => {}} autoFocus={false} />);
    expect(screen.queryByTestId('pronounce-quiz-back')).toBeNull();
    expect(screen.queryByLabelText(/Romanization/)).toBeNull();
    expect(mockGetPronunciation).not.toHaveBeenCalled();
  });

  it('an override answer (no backPronounce) has no speaker', () => {
    wrap(<QuizCardBack tier="hc" card={{ ...CONTENT, backWord: 'домик', backPronounce: undefined, backRomanization: undefined }} />);
    expect(screen.queryByTestId('pronounce-quiz-back')).toBeNull();
    expect(screen.queryByTestId('quiz-back-romanization')).toBeNull();
  });
});
