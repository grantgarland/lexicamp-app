// Romanization — the Latin-script reading under (or beside) a non-Latin word
// (spec 27 §6.4). Purely presentational: call sites decide WHETHER to show it via
// domain/pronunciation#shouldRomanize / romanizationFor and pass the string, or
// undefined to render nothing — so no call site needs its own conditional.
//
// Space Mono, like the existing phonetic slot: P0-d found Plus Jakarta Sans has
// no pinyin tone letters (ǎ ǐ ǒ ǔ ǖ ǘ ǚ ǜ), and a tofu box in a reading aid is
// worse than nothing. Always LTR — a romanization under an Arabic or Hebrew
// headword is still Latin text and must not mirror.
import type { StyleProp, TextStyle } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useTranslation } from '@/i18n';

import { RawText } from './Text';

export interface RomanizationProps {
  /** The reading. Empty / undefined renders nothing. */
  text?: string | null;
  /** md: header / detail lines (13pt, muted). sm: inline in rows (11pt, faint). */
  size?: 'md' | 'sm';
  /** Override the size's default token color (e.g. a quiz tier's label color). */
  color?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

export function Romanization({ text, size = 'md', color, style, testID }: RomanizationProps) {
  const { t } = useTranslation();
  const value = text?.trim();
  if (value == null || value === '') return null;
  return (
    <RawText
      numberOfLines={1}
      ellipsizeMode="tail"
      accessibilityLabel={t('romanization.a11y', { text: value })}
      testID={testID}
      style={[size === 'sm' ? styles.sm : styles.md, color != null && { color }, style]}
    >
      {value}
    </RawText>
  );
}

const styles = StyleSheet.create((theme) => ({
  md: {
    fontFamily: theme.fonts.mono.regular,
    fontSize: 13,
    letterSpacing: 0.4,
    color: theme.color.textMuted,
    writingDirection: 'ltr',
  },
  sm: {
    fontFamily: theme.fonts.mono.regular,
    fontSize: 11,
    letterSpacing: 0.3,
    color: theme.color.textFaint,
    writingDirection: 'ltr',
  },
}));
