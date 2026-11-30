// Lexicamp UI kit — primitives. Compose these everywhere; never hardcode tokens.
// Grows through P2 (Sheet, TabBar, icons…).
export { Text, RawText, FONT_SCALE_MAX, type TextProps, type TextVariant } from './Text';
export { SaveWithEditSheet } from './SaveWithEditSheet';
export { Screen, SCREEN_MAX_WIDTH, type ScreenProps } from './Screen';
export { Tooltip, InfoDot, type TooltipProps } from './Tooltip';
export { Confetti, type ConfettiProps } from './Confetti';
export { Button, type ButtonProps, type ButtonVariant } from './Button';
export { Card, type CardProps } from './Card';
export { Callout, type CalloutProps, type CalloutTone } from './Callout';
export { TierBadge, type TierBadgeProps, type TierBadgeVariant } from './TierBadge';
export { Toggle, type ToggleProps } from './Toggle';
// ── Empty / loading states ──
// The vocabulary: GhostRows (silhouette — pulsing = loading, static = empty),
// EmptyStateCard (the message), EmptyOverlay (card over ghost). See Ghost.tsx.
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { EmptyStateCard, type EmptyStateCardProps } from './EmptyStateCard';
export { EmptyOverlay, type EmptyOverlayProps } from './EmptyOverlay';
export { GhostRows, GhostBlock, type GhostVariant, type GhostRowsProps } from './Ghost';
export { InlineNote, type InlineNoteProps } from './InlineNote';
export { Input, type InputProps } from './Input';
export { ProgressDots, type ProgressDotsProps } from './ProgressDots';
export { Sheet, type SheetProps } from './Sheet';
export { LanguagePickerSheet, type LanguagePickerSheetProps } from './LanguagePickerSheet';
export { TabBar, TAB_BAR_CORE_HEIGHT, TAB_BAR_FAB_OVERHANG, type TabBarProps, type TabId } from './TabBar';
export { SearchBar, type SearchBarProps } from './SearchBar';
export { SegmentedTabs, type SegmentedTab, type SegmentedTabsProps } from './SegmentedTabs';
export { SegmentedPills, type SegmentedPill, type SegmentedPillsProps } from './SegmentedPills';
export { ForecastChart, type ForecastChartProps, type ForecastChartPoint, type ForecastChartThreshold } from './ForecastChart';
export { ButtonRow, type ButtonRowButton, type ButtonRowProps } from './ButtonRow';
export { List, ListItem, Checkbox, type ListProps, type ListItemProps } from './List';
export { Romanization, type RomanizationProps } from './Romanization';
export { PronounceButton, type PronounceButtonProps } from './PronounceButton';
export { HowItWorksList } from './HowItWorksList';
export {
  ScrollIntoView,
  ScrollIntoViewScrollView,
  useScrollIntoView,
  revealOffset,
  type ScrollIntoViewProps,
  type ScrollIntoViewScrollViewProps,
  type ScrollIntoViewOptions,
  type RevealGeometry,
} from './ScrollIntoView';
export { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
export { Portal, PortalHost, useOverlayOpen } from './Portal';
export { Toast } from './Toast';
export { DetailStats, type DetailStat } from './DetailStats';
export { PremiumBadge, type PremiumBadgeProps } from './PremiumBadge';
export { WordDetailSheet, type WordDetailSheetProps } from './WordDetailSheet';
export { EditTranslationSheet, type EditTranslationSheetProps, TARGET_OVERRIDE_MAX } from './EditTranslationSheet';
export {
  IconHome,
  IconEye,
  IconEyeOff,
  IconList,
  IconChart,
  IconGear,
  IconSearchPlus,
  IconWifi,
  IconChevronRight,
  IconChevronLeft,
  IconChevronDown,
  IconChevronUp,
  IconArrowRight,
  IconTrash,
  IconFolderPlus,
  IconLock,
  IconBook,
  IconCheck,
  IconSpeaker,
  IconPlay,
  IconFire,
  IconClock,
  IconCalendar,
  IconSearch,
  IconX,
  IconArrowUp,
  IconArrowDown,
  IconMountain,
  IconArchive,
  IconPlus,
  IconInfo,
  IconSliders,
  IconMinus,
  IconBell,
  IconMail,
  IconStar,
  IconSun,
  IconGlobe,
  IconInfinity,
  IconRefresh,
  IconUser,
  IconMonitor,
  IconMoon,
  IconMoreVertical,
  IconPencil,
  type IconProps,
} from './icons';
export { PRESS_OPACITY, pressableOpacity } from './pressable';
export {
  ForgettingCurve,
  IntervalTrack,
  CardSorter,
  DailyPractice,
  SummitScene,
  // Empty-state set (ES-02…ES-05) — theme-aware, unlike the infographics above.
  IllustWordCards,
  IllustEmptyDeck,
  IllustSearchEmpty,
  IllustNetworkError,
} from './illustrations';

// ── P3 composed domain components ──
export { RatingButtons, AUTO_ADVANCE_MS, type RatingButtonsProps, type Rating } from './RatingButtons';
export { WordRow, type WordRowProps, type WordItem } from './WordRow';
export { DeckRow, type DeckRowProps, type DeckItem } from './DeckRow';
export {
  TranslationCard,
  type TranslationCardProps,
  type TranslationResult,
  type Translation,
} from './TranslationCard';
export { WordCharInput, type WordCharInputProps } from './WordCharInput';
export { MasteryCard, type MasteryCardProps } from './MasteryCard';
export {
  QuizCardFront,
  QuizCardBack,
  QuizRevealButton,
  type QuizCardFrontProps,
  type QuizCardBackProps,
  type QuizCardData,
  type QuizMode,
} from './QuizCard';
export { BrandMark, Wordmark } from './Wordmark';
export { OnboardingShot, type OnboardingShotName } from './OnboardingShot';
export { ForgettingCurveInfo, MountainRoute, ReminderPreview, RouteSummary } from './onboardingArt';
