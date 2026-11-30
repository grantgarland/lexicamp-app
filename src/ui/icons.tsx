// Icon set (react-native-svg) — ported from the prototypes' inline nav SVGs.
// Stroke-based, 24×24 viewBox (SearchPlus 26×26). Pass `size` + `color`.
// Grows as screens need more glyphs; keep them here so the kit owns its icons.
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export interface IconProps {
  size?: number;
  color?: string;
}

const STROKE = '#3e4951'; // text-body default; callers usually override

export function IconHome({ size = 22, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 12L12 3l9 9" />
      <Path d="M5 10v9a1 1 0 001 1h4v-5h4v5h4a1 1 0 001-1v-9" />
    </Svg>
  );
}

export function IconList({ size = 22, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
      <Line x1="9" y1="6" x2="21" y2="6" />
      <Line x1="9" y1="12" x2="21" y2="12" />
      <Line x1="9" y1="18" x2="21" y2="18" />
      <Circle cx="3.5" cy="6" r="1.1" fill={color} stroke="none" />
      <Circle cx="3.5" cy="12" r="1.1" fill={color} stroke="none" />
      <Circle cx="3.5" cy="18" r="1.1" fill={color} stroke="none" />
    </Svg>
  );
}

export function IconChart({ size = 22, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="3" y="12" width="4" height="9" rx="1.2" />
      <Rect x="10" y="7" width="4" height="14" rx="1.2" />
      <Rect x="17" y="3" width="4" height="18" rx="1.2" />
    </Svg>
  );
}

export function IconGear({ size = 22, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx="12" cy="12" r="3" />
      <Path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" />
    </Svg>
  );
}

export function IconChevronRight({ size = 14, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function IconChevronLeft({ size = 14, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M15 6l-6 6 6 6" />
    </Svg>
  );
}

export function IconTrash({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 6h18" />
      <Path d="M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2" />
      <Path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
      <Path d="M10 11v6M14 11v6" />
    </Svg>
  );
}

export function IconFolderPlus({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      <Path d="M12 11v4M10 13h4" />
    </Svg>
  );
}

export function IconLock({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="5" y="11" width="14" height="10" rx="2" />
      <Path d="M8 11V7a4 4 0 018 0v4" />
    </Svg>
  );
}

export function IconArrowRight({ size = 12, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12h14M13 6l6 6-6 6" />
    </Svg>
  );
}

export function IconChevronDown({ size = 14, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function IconChevronUp({ size = 14, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 15l6-6 6 6" />
    </Svg>
  );
}

export function IconBook({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </Svg>
  );
}

/** Speaker for pronunciation audio (spec 27 §6.4). Same 1.8 stroke and round
 *  caps as IconBook/IconInfo. `waves` (0–2) lets PronounceButton animate the
 *  arcs while a clip plays without a second glyph; idle shows both. */
export function IconSpeaker({ size = 18, color = STROKE, waves = 2 }: IconProps & { waves?: 0 | 1 | 2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      {waves >= 1 && <Path d="M15.5 9.2a4 4 0 010 5.6" />}
      {waves >= 2 && <Path d="M18.3 6.6a7.6 7.6 0 010 10.8" />}
    </Svg>
  );
}

export function IconCheck({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 13l4 4L19 7" />
    </Svg>
  );
}

export function IconSearch({ size = 17, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="11" cy="11" r="7" />
      <Path d="M21 21l-4.3-4.3" />
    </Svg>
  );
}

export function IconX({ size = 12, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

/** Password reveal pair. Each glyph shows the field's CURRENT state (eye = the
 *  password is hidden, tap to show; struck eye = it is visible), the convention
 *  iOS, Android and the major web sign-in forms share. */
export function IconEye({ size = 20, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <Circle cx="12" cy="12" r="3" />
    </Svg>
  );
}

export function IconEyeOff({ size = 20, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.2 18.2 0 0 1 4.1-4.9M9.9 5.2A9.3 9.3 0 0 1 12 5c6.4 0 10 7 10 7a18.3 18.3 0 0 1-2.2 3.1M14.1 14.1a3 3 0 0 1-4.2-4.2" />
      <Line x1="3" y1="3" x2="21" y2="21" />
    </Svg>
  );
}

export function IconFire({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none">
      <Path d="M12 2C9 6 7.5 8 7.5 11.5a4.5 4.5 0 009 0c0-1.8-.9-3.2-1.8-4.3.1 1.3-.6 2.1-1.4 2.1-1 0-1.5-.8-1.5-2C11.8 5.6 12 3.8 12 2z" />
    </Svg>
  );
}

export function IconClock({ size = 15, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 7v5l3 2" />
    </Svg>
  );
}

export function IconCalendar({ size = 15, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="3" y="5" width="18" height="16" rx="2" />
      <Path d="M3 9h18M8 3v4M16 3v4" />
    </Svg>
  );
}

export function IconArrowUp({ size = 12, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 19V5M6 11l6-6 6 6" />
    </Svg>
  );
}

export function IconArrowDown({ size = 12, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 5v14M18 13l-6 6-6-6" />
    </Svg>
  );
}

export function IconMountain({ size = 36, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none">
      <Path d="M3 20l6-11 3.5 6 2.5-4 6 9z" />
    </Svg>
  );
}

export function IconPlay({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none">
      <Path d="M7 5v14l11-7z" />
    </Svg>
  );
}

export function IconMinus({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round">
      <Path d="M5 12h14" />
    </Svg>
  );
}

export function IconArchive({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M21 8v13H3V8" />
      <Path d="M1 3h22v5H1z" />
      <Path d="M10 12h4" />
    </Svg>
  );
}

export function IconPlus({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round">
      <Path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function IconSliders({ size = 18, color = STROKE }: IconProps) {
  // Vertical sliders ("tune") — three tracks with a handle at a different height each.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round">
      <Line x1="6" y1="4" x2="6" y2="20" />
      <Line x1="12" y1="4" x2="12" y2="20" />
      <Line x1="18" y1="4" x2="18" y2="20" />
      <Line x1="3" y1="9" x2="9" y2="9" strokeWidth={2.6} />
      <Line x1="9" y1="15" x2="15" y2="15" strokeWidth={2.6} />
      <Line x1="15" y1="7.5" x2="21" y2="7.5" strokeWidth={2.6} />
    </Svg>
  );
}

export function IconInfo({ size = 13, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5" />
      <Path d="M12 8h.01" />
    </Svg>
  );
}

export function IconMoreVertical({ size = 18, color = STROKE }: IconProps) {
  // Kebab / overflow menu — the "more actions here" affordance on a sheet head.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none">
      <Circle cx="12" cy="5" r="1.9" />
      <Circle cx="12" cy="12" r="1.9" />
      <Circle cx="12" cy="19" r="1.9" />
    </Svg>
  );
}


export function IconWifi({ size = 14, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
      <Path d="M4.5 12a10.5 10.5 0 0115 0" />
      <Path d="M8 15.5a5.5 5.5 0 018 0" />
      <Circle cx="12" cy="19" r="1" fill={color} stroke="none" />
    </Svg>
  );
}

export function IconSearchPlus({ size = 26, color = '#fff' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round">
      <Circle cx="11" cy="11" r="6.5" />
      <Line x1="15.8" y1="15.8" x2="22" y2="22" />
      <Line x1="11" y1="7.5" x2="11" y2="14.5" />
      <Line x1="7.5" y1="11" x2="14.5" y2="11" />
    </Svg>
  );
}

export function IconBell({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <Path d="M13.73 21a2 2 0 01-3.46 0" />
    </Svg>
  );
}

export function IconMail({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="2" y="4" width="20" height="16" rx="2" />
      <Path d="M22 6l-10 7L2 6" />
    </Svg>
  );
}

export function IconStar({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none">
      <Path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </Svg>
  );
}

export function IconGlobe({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="10" />
      <Line x1="2" y1="12" x2="22" y2="12" />
      <Path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
    </Svg>
  );
}

export function IconInfinity({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
      <Path d="M12 12c-2-2.5-4-4-6-4a4 4 0 000 8c2 0 4-1.5 6-4z" />
      <Path d="M12 12c2 2.5 4 4 6 4a4 4 0 000-8c-2 0-4 1.5-6 4z" />
    </Svg>
  );
}

// Generic person glyph — Settings "User Info" row (replaces the initial-letter
// avatar now that the username isn't shown on the Settings home list).
export function IconUser({ size = 16, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="8" r="4" />
      <Path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </Svg>
  );
}

// Recycle/re-roll glyph — 20 §3 v2 username cycler icon button.
export function IconRefresh({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M23 4v6h-6" />
      <Path d="M1 20v-6h6" />
      <Path d="M3.51 9a9 9 0 0114.13-3.36L23 10" />
      <Path d="M20.49 15a9 9 0 01-14.13 3.36L1 14" />
    </Svg>
  );
}

/** Pencil — "edit this text". Feather's `edit-2`, matching the stroke set. */
export function IconPencil({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
    </Svg>
  );
}

/** Monitor — "follow the system". Feather's `monitor`. */
export function IconMonitor({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <Path d="M8 21h8" />
      <Path d="M12 17v4" />
    </Svg>
  );
}

/** Sun — light appearance. Feather's `sun`. */
export function IconSun({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="12" cy="12" r="4" />
      <Path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </Svg>
  );
}

/** Moon — dark appearance. Feather's `moon`. */
export function IconMoon({ size = 18, color = STROKE }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
    </Svg>
  );
}
