// Canonical language registry — single source of truth for every language the app
// can translate into and/or render its UI in. Derived from the Azure Translator
// "languages" (translation) set, so `code` values are the exact BCP-47 tags the
// Translator API expects (e.g. 'zh-Hans', 'sr-Latn', 'mww'). Screens NEVER hardcode
// their own language lists — they read from here (mirrors the `TIERS` registry in
// theme/tiers.ts). Adding a language = one row here.
//
// Fields:
//   code        Azure Translator / BCP-47 tag (case-sensitive for the API).
//   name        English display name (exonym).
//   nativeName  Endonym — how speakers write the language's own name (e.g. العربية).
//   dir         Text direction; drives writingDirection/textAlign for native text.
//   script      ISO 15924 script tag. Drives the capture gate's script-consistency
//               check (16 §2 Tier 0): input that contains letters but none in the
//               source language's script is almost certainly the wrong direction.
//   translatable  Supported as a translation target by Azure Translator (capture/search).
//   localized     App interface is fully translated into this language (locale bundle
//                 exists in src/i18n/locales). Today: English + Spanish.
//   flag          Emoji flag for the leaderboard's language column (20 §4.3) — a
//                 country conventionally associated with the language, NOT a claim
//                 of national ownership. Languages with no single country mapping
//                 (stateless, fictional) get 🌐.
//   voice         Azure AI Speech voice for pronunciation audio (27 §5.2), or null.
import type { LanguageCode } from '@/domain/types';

export type TextDirection = 'ltr' | 'rtl';

/** ISO 15924 script tags used across the registry (extend as languages are added). */
export type ScriptTag =
  | 'Latn'
  | 'Arab'
  | 'Cyrl'
  | 'Grek'
  | 'Hebr'
  | 'Deva'
  | 'Beng'
  | 'Taml'
  | 'Thai'
  | 'Hans'
  | 'Jpan'
  | 'Kore';

export interface Language {
  code: LanguageCode;
  name: string;
  nativeName: string;
  dir: TextDirection;
  script: ScriptTag;
  translatable: boolean;
  localized: boolean;
  flag: string;
  /** Azure AI Speech voice for pronunciation audio (27 §5.2), or null = no
   *  speaker button for this language (mww, tlh-Latn have no Azure voice).
   *  Mirrored as VOICE_FOR in supabase/functions/pronounce/index.ts; the parity
   *  test in src/data/__tests__/pronounce.test.ts fails CI if they drift.
   *  ⚠️ Names are from Microsoft's language-support page (2026-11-20) and must be
   *  confirmed against the Speech voices/list endpoint in 27 P1 before release. */
  voice: string | null;
}

// Tuple form keeps the table dense + auditable against the Azure Translator list.
type Row = [
  code: string,
  name: string,
  nativeName: string,
  dir: TextDirection,
  script: ScriptTag,
  translatable: boolean,
  localized: boolean,
  flag: string,
  voice: string | null,
];

const ROWS: Row[] = [
  ['en', 'English', 'English', 'ltr', 'Latn', true, true, '🇺🇸', 'en-US-JennyNeural'],
  ['es', 'Spanish', 'Español', 'ltr', 'Latn', true, true, '🇪🇸', 'es-MX-DaliaNeural'],
  ['af', 'Afrikaans', 'Afrikaans', 'ltr', 'Latn', true, false, '🇿🇦', 'af-ZA-AdriNeural'],
  ['ar', 'Arabic', 'العربية', 'rtl', 'Arab', true, false, '🇸🇦', 'ar-AE-FatimaNeural'],
  ['bg', 'Bulgarian', 'Български', 'ltr', 'Cyrl', true, false, '🇧🇬', 'bg-BG-KalinaNeural'],
  ['bn', 'Bangla', 'বাংলা', 'ltr', 'Beng', true, false, '🇧🇩', 'bn-BD-NabanitaNeural'],
  ['bs', 'Bosnian', 'Bosanski', 'ltr', 'Latn', true, false, '🇧🇦', 'bs-BA-VesnaNeural'],
  ['ca', 'Catalan', 'Català', 'ltr', 'Latn', true, false, '🇦🇩', 'ca-ES-JoanaNeural'],
  ['cs', 'Czech', 'Čeština', 'ltr', 'Latn', true, false, '🇨🇿', 'cs-CZ-VlastaNeural'],
  ['cy', 'Welsh', 'Cymraeg', 'ltr', 'Latn', true, false, '🇬🇧', 'cy-GB-NiaNeural'],
  ['da', 'Danish', 'Dansk', 'ltr', 'Latn', true, false, '🇩🇰', 'da-DK-ChristelNeural'],
  ['de', 'German', 'Deutsch', 'ltr', 'Latn', true, false, '🇩🇪', 'de-DE-KatjaNeural'],
  ['el', 'Greek', 'Ελληνικά', 'ltr', 'Grek', true, false, '🇬🇷', 'el-GR-AthinaNeural'],
  ['et', 'Estonian', 'Eesti', 'ltr', 'Latn', true, false, '🇪🇪', 'et-EE-AnuNeural'],
  ['fa', 'Persian', 'فارسی', 'rtl', 'Arab', true, false, '🇮🇷', 'fa-IR-DilaraNeural'],
  ['fi', 'Finnish', 'Suomi', 'ltr', 'Latn', true, false, '🇫🇮', 'fi-FI-SelmaNeural'],
  ['fr', 'French', 'Français', 'ltr', 'Latn', true, false, '🇫🇷', 'fr-FR-DeniseNeural'],
  ['he', 'Hebrew', 'עברית', 'rtl', 'Hebr', true, false, '🇮🇱', 'he-IL-HilaNeural'],
  ['hi', 'Hindi', 'हिन्दी', 'ltr', 'Deva', true, false, '🇮🇳', 'hi-IN-SwaraNeural'],
  ['hr', 'Croatian', 'Hrvatski', 'ltr', 'Latn', true, false, '🇭🇷', 'hr-HR-GabrijelaNeural'],
  ['hu', 'Hungarian', 'Magyar', 'ltr', 'Latn', true, false, '🇭🇺', 'hu-HU-NoemiNeural'],
  ['id', 'Indonesian', 'Indonesia', 'ltr', 'Latn', true, false, '🇮🇩', 'id-ID-GadisNeural'],
  ['is', 'Icelandic', 'Íslenska', 'ltr', 'Latn', true, false, '🇮🇸', 'is-IS-GudrunNeural'],
  ['it', 'Italian', 'Italiano', 'ltr', 'Latn', true, false, '🇮🇹', 'it-IT-ElsaNeural'],
  ['ja', 'Japanese', '日本語', 'ltr', 'Jpan', true, false, '🇯🇵', 'ja-JP-NanamiNeural'],
  ['ko', 'Korean', '한국어', 'ltr', 'Kore', true, false, '🇰🇷', 'ko-KR-SunHiNeural'],
  ['lt', 'Lithuanian', 'Lietuvių', 'ltr', 'Latn', true, false, '🇱🇹', 'lt-LT-OnaNeural'],
  ['lv', 'Latvian', 'Latviešu', 'ltr', 'Latn', true, false, '🇱🇻', 'lv-LV-EveritaNeural'],
  ['ms', 'Malay', 'Melayu', 'ltr', 'Latn', true, false, '🇲🇾', 'ms-MY-YasminNeural'],
  ['mt', 'Maltese', 'Malti', 'ltr', 'Latn', true, false, '🇲🇹', 'mt-MT-GraceNeural'],
  ['mww', 'Hmong Daw', 'Hmong Daw', 'ltr', 'Latn', true, false, '🌐', null],
  ['nb', 'Norwegian', 'Norsk Bokmål', 'ltr', 'Latn', true, false, '🇳🇴', 'nb-NO-PernilleNeural'],
  ['nl', 'Dutch', 'Nederlands', 'ltr', 'Latn', true, false, '🇳🇱', 'nl-NL-FennaNeural'],
  ['pl', 'Polish', 'Polski', 'ltr', 'Latn', true, false, '🇵🇱', 'pl-PL-AgnieszkaNeural'],
  ['pt', 'Portuguese (Brazil)', 'Português (Brasil)', 'ltr', 'Latn', true, false, '🇧🇷', 'pt-BR-FranciscaNeural'],
  ['ro', 'Romanian', 'Română', 'ltr', 'Latn', true, false, '🇷🇴', 'ro-RO-AlinaNeural'],
  ['ru', 'Russian', 'Русский', 'ltr', 'Cyrl', true, false, '🇷🇺', 'ru-RU-SvetlanaNeural'],
  ['sk', 'Slovak', 'Slovenčina', 'ltr', 'Latn', true, false, '🇸🇰', 'sk-SK-ViktoriaNeural'],
  ['sl', 'Slovenian', 'Slovenščina', 'ltr', 'Latn', true, false, '🇸🇮', 'sl-SI-PetraNeural'],
  ['sr-Latn', 'Serbian', 'Srpski', 'ltr', 'Latn', true, false, '🇷🇸', 'sr-Latn-RS-SophieNeural'],
  ['sv', 'Swedish', 'Svenska', 'ltr', 'Latn', true, false, '🇸🇪', 'sv-SE-SofieNeural'],
  ['sw', 'Swahili', 'Kiswahili', 'ltr', 'Latn', true, false, '🇹🇿', 'sw-KE-ZuriNeural'],
  ['ta', 'Tamil', 'தமிழ்', 'ltr', 'Taml', true, false, '🇮🇳', 'ta-IN-PallaviNeural'],
  ['th', 'Thai', 'ไทย', 'ltr', 'Thai', true, false, '🇹🇭', 'th-TH-PremwadeeNeural'],
  ['tlh-Latn', 'Klingon', 'Klingon', 'ltr', 'Latn', true, false, '🌐', null],
  ['tr', 'Turkish', 'Türkçe', 'ltr', 'Latn', true, false, '🇹🇷', 'tr-TR-EmelNeural'],
  ['uk', 'Ukrainian', 'Українська', 'ltr', 'Cyrl', true, false, '🇺🇦', 'uk-UA-PolinaNeural'],
  ['ur', 'Urdu', 'اردو', 'rtl', 'Arab', true, false, '🇵🇰', 'ur-IN-GulNeural'],
  ['vi', 'Vietnamese', 'Tiếng Việt', 'ltr', 'Latn', true, false, '🇻🇳', 'vi-VN-HoaiMyNeural'],
  ['zh-Hans', 'Chinese', '中文 (简体)', 'ltr', 'Hans', true, false, '🇨🇳', 'zh-CN-XiaoxiaoNeural'],
];

/** Every known language, registry order. */
export const LANGUAGES: Language[] = ROWS.map(([code, name, nativeName, dir, script, translatable, localized, flag, voice]) => ({
  code,
  name,
  nativeName,
  dir,
  script,
  translatable,
  localized,
  flag,
  voice,
}));

// Case-insensitive lookup: API tags are case-sensitive but callers often pass
// lowercased codes (e.g. stored 'zh-hans'), so we index by lowercase.
const BY_CODE: Record<string, Language> = Object.fromEntries(LANGUAGES.map((l) => [l.code.toLowerCase(), l]));

/** Resolve a language by code (case-insensitive); undefined if unknown. */
export function findLanguage(code: LanguageCode): Language | undefined {
  return BY_CODE[code.toLowerCase()];
}

/** Explicit short-label overrides, keyed by lowercased code. EMPTY today: the
 *  derived rule below is already unique across all 50 registry languages. Add an
 *  entry here only when `languageShortLabel.test.ts` fails — it exists so a
 *  collision is a loud test failure with an obvious fix, not two identical chips
 *  shipped to users. */
const SHORT_OVERRIDES: Record<string, string> = {};

/** Compact chip label for a language code: 'en' → 'EN', 'tlh-Latn' → 'TLH',
 *  'zh-Hans' → 'ZH', 'sr-Latn' → 'SR'.
 *
 *  Why this exists (2026-07-30): chips live in width-constrained furniture — the
 *  search direction toggle renders TWO codes plus an arrow, beside a language
 *  pill and a close button. Raw BCP-47 tags run to 8 characters ('TLH-LATN'),
 *  which overflowed the header and drew the toggle straight over the picker.
 *  The primary subtag is ≤3 chars for every language Azure supports and is
 *  currently unique, so it is derived rather than hand-maintained: adding a
 *  language to ROWS above needs no second edit here, and the guard test catches
 *  the one case that would break it (e.g. a future 'zh-Hant' colliding with
 *  'zh-Hans' — both would want 'ZH', so one gets an override).
 *
 *  This is a DISPLAY label only. Never send it to the API or use it as a key;
 *  `code` remains the identity everywhere else. */
export function languageShortLabel(code: LanguageCode): string {
  const key = code.toLowerCase();
  return SHORT_OVERRIDES[key] ?? (key.split('-')[0] || key).toUpperCase();
}

/** English display name for a code, falling back to the uppercased code. */
export function languageDisplayName(code: LanguageCode): string {
  return findLanguage(code)?.name ?? code.toUpperCase();
}

// Unicode Script property matchers per ISO 15924 tag. Japanese spans three scripts
// (kanji + kana); everything else maps to a single \p{Script=…} class.
const SCRIPT_MATCHER: Record<ScriptTag, RegExp> = {
  Latn: /\p{Script=Latin}/u,
  Arab: /\p{Script=Arabic}/u,
  Cyrl: /\p{Script=Cyrillic}/u,
  Grek: /\p{Script=Greek}/u,
  Hebr: /\p{Script=Hebrew}/u,
  Deva: /\p{Script=Devanagari}/u,
  Beng: /\p{Script=Bengali}/u,
  Taml: /\p{Script=Tamil}/u,
  Thai: /\p{Script=Thai}/u,
  Hans: /\p{Script=Han}/u,
  Jpan: /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u,
  Kore: /\p{Script=Hangul}/u,
};

/** True if `text` contains at least one letter in the given script. */
export function textHasScript(text: string, script: ScriptTag): boolean {
  return SCRIPT_MATCHER[script].test(text);
}

/** Languages selectable as a translation/learning target (Azure Translator set). */
export const TRANSLATABLE_LANGUAGES: Language[] = LANGUAGES.filter((l) => l.translatable);

/** Languages the app UI is fully localized into (locale bundles present). */
export const LOCALIZED_LANGUAGES: Language[] = LANGUAGES.filter((l) => l.localized);
