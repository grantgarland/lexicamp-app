// PronounceButton — the speaker on a word (spec 27 §6.4). Owns its
// usePronounce call, the same way WordDetailSheet owns useExamples: a surface
// just drops one beside a word with that word's PronounceRef.
//
// 🔒 Press-only (27 §0): nothing here fetches or plays until onPress. The
// first press of a word generates its clip server-side; later presses replay
// from the session memo.
//
// Visual: a light 32pt (md) / 28pt (sm) circle, hit-slopped to the 44pt
// minimum (the WordDetailSheet pencil precedent: visually light, ergonomically
// compliant). Every state renders in the same box, so nothing around it shifts:
//   idle → speaker with both waves · loading → spinner · playing → waves step
//   0→1→2 (static when Reduce Motion is on) · error → back to idle (a toast
//   carries the message).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import type { PronounceRef } from '@/domain/pronunciation';
import { useTranslation } from '@/i18n';
import { usePronounce } from '@/query/pronounce';

import { IconSpeaker } from './icons';

/** Wave step while playing. Slow enough to read as "sound", not a spinner. */
const WAVE_STEP_MS = 300;

export interface PronounceButtonProps {
  /** Which word to speak. Named `pronounce`, not `ref`, which React reserves. */
  pronounce: PronounceRef;
  /** The word as shown, for the accessibility label ("Play pronunciation of дом"). */
  word: string;
  size?: 'md' | 'sm';
  /** brand: on plain surfaces · glass: inside the brand-tinted expanded block ·
   *  custom: pass fillColor/iconColor (the quiz uses its tier colors). */
  tone?: 'brand' | 'glass' | 'custom';
  fillColor?: string;
  iconColor?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function PronounceButton({ pronounce, word, size = 'md', tone = 'brand', fillColor, iconColor, testID, style }: PronounceButtonProps) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const { state, press, hidden } = usePronounce(pronounce);
  const waves = useWaves(state === 'playing' && !reduceMotion);

  // A 422 (no voice / echo) hides the button for the session: a press that can
  // never work is worse than no button (27 §3 rule 1).
  if (hidden) return null;

  const box = size === 'md' ? 32 : 28;
  const fill = tone === 'custom' ? (fillColor ?? theme.color.brandTint) : tone === 'glass' ? theme.color.overlayGlass : theme.color.brandTint;
  const ink = tone === 'custom' ? (iconColor ?? theme.color.brand) : theme.color.brand;
  const slop = (44 - box) / 2;

  return (
    <Pressable
      onPress={() => void press()}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={t('pronounce.a11y', { word })}
      accessibilityHint={t('pronounce.a11yHint')}
      accessibilityState={{ busy: state === 'loading' }}
      testID={testID}
      style={({ pressed }) => [styles.base, { width: box, height: box, borderRadius: box / 2, backgroundColor: fill }, pressed && styles.pressed, style]}
    >
      {state === 'loading' ? (
        <ActivityIndicator size="small" color={ink} testID={testID != null ? `${testID}-loading` : undefined} />
      ) : (
        <IconSpeaker size={size === 'md' ? 18 : 16} color={ink} waves={state === 'playing' ? waves : 2} />
      )}
    </Pressable>
  );
}

/** 0 → 1 → 2 → 0 … while `active`; a constant 2 otherwise. setState runs in the
 *  interval callback, never synchronously in the effect body (react-hooks rule). */
function useWaves(active: boolean): 0 | 1 | 2 {
  const [step, setStep] = useState<0 | 1 | 2>(2);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setStep((s) => ((s + 1) % 3) as 0 | 1 | 2), WAVE_STEP_MS);
    return () => clearInterval(id);
  }, [active]);
  return active ? step : 2;
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
