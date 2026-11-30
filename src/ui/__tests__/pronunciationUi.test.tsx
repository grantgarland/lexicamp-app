// @ts-nocheck — jest mock-factory hoisting forbids identifiers inside the
// factories, so this file is excluded from tsc (see ConfirmDialog.test.tsx).
//
// Spec 27 §6.4 — the pronunciation UI kit: PronounceButton, Romanization and
// ListItem's titleAnnotation. usePronounce is mocked here; its press-only
// behaviour is proven in query/__tests__/usePronounce.test.tsx.

jest.mock('react-native-unistyles', () => {
  const { lightTheme } = require('@/theme/theme');
  return {
    StyleSheet: {
      create: (styles) => (typeof styles === 'function' ? styles(lightTheme) : styles),
      configure: () => {},
    },
    createUnistylesElement: (c) => c,
    useUnistyles: () => ({ theme: lightTheme }),
    UnistylesRuntime: { setRootViewBackgroundColor: () => {} },
  };
});

let mockReduceMotion = false;
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockReduceMotion }));

let mockHook = { state: 'idle', press: jest.fn(), hidden: false };
jest.mock('@/query/pronounce', () => ({ usePronounce: () => mockHook }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet as RNStyleSheet } from 'react-native';

import { ListItem } from '@/ui/List';
import { PronounceButton } from '@/ui/PronounceButton';
import { Romanization } from '@/ui/Romanization';

const REF = { translationId: 't1', side: 'target', senseKey: 'дом' };
const flat = (el) => RNStyleSheet.flatten(el.props.style);

beforeEach(() => {
  mockReduceMotion = false;
  mockHook = { state: 'idle', press: jest.fn(), hidden: false };
});

describe('PronounceButton', () => {
  it('is a labelled button that presses through to usePronounce', () => {
    render(<PronounceButton pronounce={REF} word="дом" testID="pronounce-detail" />);
    const btn = screen.getByTestId('pronounce-detail');
    expect(btn.props.accessibilityRole).toBe('button');
    expect(btn.props.accessibilityLabel).toBe('Play pronunciation of дом');
    expect(btn.props.accessibilityHint).toBe('Plays a recording of this word');
    fireEvent.press(btn);
    expect(mockHook.press).toHaveBeenCalledTimes(1);
  });

  it('meets the 44pt touch minimum through hit slop, at both sizes', () => {
    const { rerender } = render(<PronounceButton pronounce={REF} word="дом" size="md" testID="b" />);
    expect(screen.getByTestId('b').props.hitSlop).toBe(6); // 32 + 2×6 = 44
    rerender(<PronounceButton pronounce={REF} word="дом" size="sm" testID="b" />);
    expect(screen.getByTestId('b').props.hitSlop).toBe(8); // 28 + 2×8 = 44
  });

  it('loading: a spinner in the same box, announced as busy', () => {
    mockHook = { ...mockHook, state: 'loading' };
    render(<PronounceButton pronounce={REF} word="дом" testID="b" />);
    expect(screen.getByTestId('b-loading')).toBeTruthy();
    expect(screen.getByTestId('b').props.accessibilityState).toEqual({ busy: true });
  });

  it('hidden (server said no audio) renders nothing at all', () => {
    mockHook = { ...mockHook, hidden: true };
    render(<PronounceButton pronounce={REF} word="дом" testID="b" />);
    expect(screen.queryByTestId('b')).toBeNull();
  });

  it('playing animates the waves, but holds still under Reduce Motion', () => {
    jest.useFakeTimers();
    try {
      mockHook = { ...mockHook, state: 'playing' };
      const { UNSAFE_root, unmount } = render(<PronounceButton pronounce={REF} word="дом" testID="b" />);
      const paths = () => UNSAFE_root.findAll((n) => n.type === 'RNSVGPath' || n.type === 'Path').length;
      const at0 = paths();
      act(() => jest.advanceTimersByTime(300));
      const at1 = paths();
      expect(at1).not.toBe(at0);
      unmount();

      mockReduceMotion = true;
      const still = render(<PronounceButton pronounce={REF} word="дом" testID="b" />);
      const s0 = still.UNSAFE_root.findAll((n) => n.type === 'RNSVGPath' || n.type === 'Path').length;
      act(() => jest.advanceTimersByTime(900));
      expect(still.UNSAFE_root.findAll((n) => n.type === 'RNSVGPath' || n.type === 'Path').length).toBe(s0);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Romanization', () => {
  it('renders the reading, always LTR, single line, with an explanatory label', () => {
    render(<Romanization text="dom" testID="r" />);
    const el = screen.getByTestId('r');
    expect(el.props.children).toBe('dom');
    expect(el.props.numberOfLines).toBe(1);
    expect(flat(el).writingDirection).toBe('ltr');
    expect(el.props.accessibilityLabel).toBe('Romanization: dom');
  });

  it('uses the mono face (pinyin tone letters, 27 P0-d) at both sizes', () => {
    const { rerender } = render(<Romanization text="nǐ hǎo" testID="r" />);
    const md = flat(screen.getByTestId('r'));
    rerender(<Romanization text="nǐ hǎo" size="sm" testID="r" />);
    const sm = flat(screen.getByTestId('r'));
    expect(md.fontFamily).toMatch(/Mono/i);
    expect(sm.fontFamily).toBe(md.fontFamily);
    expect(sm.fontSize).toBeLessThan(md.fontSize);
  });

  it('renders nothing for empty or missing text, so call sites need no conditional', () => {
    for (const text of [undefined, null, '', '   ']) {
      const { toJSON, unmount } = render(<Romanization text={text} />);
      expect(toJSON()).toBeNull();
      unmount();
    }
  });
});

describe('ListItem titleAnnotation', () => {
  it('shows the romanization inline after the title', () => {
    render(<ListItem title="дом" subtitle="house" titleAnnotation="dom" />);
    expect(screen.getByText('дом')).toBeTruthy();
    expect(screen.getByLabelText('Romanization: dom')).toBeTruthy();
    expect(screen.getByText('house')).toBeTruthy();
  });

  it('renders the plain title when there is no annotation (existing rows unchanged)', () => {
    render(<ListItem title="melancholic" subtitle="melancólico" />);
    expect(screen.queryByLabelText(/Romanization/)).toBeNull();
    expect(screen.getByText('melancholic')).toBeTruthy();
  });

  it('a long title keeps priority: the annotation shrinks first', () => {
    render(<ListItem title="лежачий полицейский" titleAnnotation="lezhachiy politseyskiy" />);
    const title = flat(screen.getByText('лежачий полицейский'));
    const note = flat(screen.getByLabelText('Romanization: lezhachiy politseyskiy'));
    expect(note.flexShrink).toBeGreaterThan(title.flexShrink);
  });
});
