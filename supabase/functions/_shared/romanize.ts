// romanize — the shared core of spec 27 §4 (lexicamp-project).
//
// Turns a translations_cache row's non-Latin side(s) into a Latin-script reading
// via Azure Translator /transliterate, once per row. Used by:
//   • supabase/functions/translate/index.ts — on the UNCACHED path only (27 §4.3)
//   • the one-off backfill (27 §4.4)
//
// PURE + PORTABLE on purpose: no Deno globals, no imports. The HTTP call is
// injected (`TransliterateFn`), so jest can unit-test this file directly
// (src/data/__tests__/romanize.test.ts) and the Deno function and any Node
// script share one implementation instead of two that drift.
//
// The never-throw contract: `romanize` resolves to `null` on ANY failure, and a
// failure must never fail or slow down the lookup that called it. `null` on the
// row means "never computed", which the backfill retries.

/** Azure fromScript for every non-Latin language Lexicamp supports. Mirror of the
 *  `script` column in src/constants/languages.ts for every row whose script is
 *  not `Latn` — the parity block in src/data/__tests__/romanize.test.ts fails CI
 *  if the two drift. Codes are
 *  exactly what /transliterate accepts (verified 2026-11-20 against
 *  /languages?scope=transliteration). */
export const ROMANIZE_SCRIPT: Readonly<Record<string, string>> = {
  ar: 'Arab', fa: 'Arab', ur: 'Arab',
  bg: 'Cyrl', ru: 'Cyrl', uk: 'Cyrl',
  el: 'Grek',
  he: 'Hebr',
  hi: 'Deva',
  bn: 'Beng',
  ta: 'Taml',
  th: 'Thai',
  ja: 'Jpan',
  ko: 'Kore',
  'zh-Hans': 'Hans',
};

/** Stored shape (03 `translations_cache.romanization`). `targets` is keyed like
 *  `examples`: the primary sense by lowercased `translation`, alternates by their
 *  `normalizedTarget`. */
export interface Romanization {
  v: 1;
  source: string | null;
  targets: Record<string, string>;
}

/** One target-side text to romanize, with the key it is stored under. */
export interface RomanizeTarget {
  key: string;
  text: string;
}

export interface RomanizeInput {
  sourceLang: string;
  targetLang: string;
  /** display_source */
  source: string;
  /** Primary sense first, then alternates. `text` = senseDisplayWord. */
  targets: RomanizeTarget[];
}

/** Romanize `texts` (all in `lang`, written in `fromScript`) to Latin. Resolves to
 *  one string per input, same order, or `null` on any failure. */
export type TransliterateFn = (lang: string, fromScript: string, texts: string[]) => Promise<string[] | null>;

/** Azure's per-request limits: 10 elements, 1,000 characters in total. */
const MAX_TEXTS = 10;
const MAX_CHARS = 1000;

/** The examples-map key normalization (examples/index.ts `normTerm`). */
export const normTerm = (s: string): string => s.normalize('NFC').trim().toLowerCase();

/** `prefixWord` + `displayTarget`, as the app renders a sense (domain/translation.ts). */
export const senseDisplayWord = (displayTarget: string, prefixWord?: string | null): string =>
  prefixWord ? `${prefixWord} ${displayTarget}` : displayTarget;

export const needsRomanization = (lang: string): boolean => ROMANIZE_SCRIPT[lang] != null;

/** A romanization equal to its input is Azure echoing the native script back:
 *  storing it would put "дом" in the slot labelled as a Latin reading. */
const usable = (input: string, output: string | undefined): string | null => {
  const out = (output ?? '').normalize('NFC').trim();
  if (out === '') return null;
  return normTerm(out) === normTerm(input) ? null : out;
};

export async function romanize(input: RomanizeInput, transliterate: TransliterateFn): Promise<Romanization | null> {
  const result: Romanization = { v: 1, source: null, targets: {} };
  try {
    if (needsRomanization(input.sourceLang) && input.source.trim() !== '') {
      const out = await transliterate(input.sourceLang, ROMANIZE_SCRIPT[input.sourceLang], [input.source]);
      if (out == null || out.length !== 1) return null;
      result.source = usable(input.source, out[0]);
    }

    if (needsRomanization(input.targetLang)) {
      // Dedupe by key (a sense can repeat across primary + alternates) and keep
      // inside Azure's per-request limits. Rows carry ≤ 5 senses, so this never
      // truncates in practice; it exists so a malformed row can't make a call
      // Azure would reject outright.
      const seen = new Set<string>();
      const targets: RomanizeTarget[] = [];
      let chars = 0;
      for (const t of input.targets) {
        const key = normTerm(t.key);
        if (key === '' || t.text.trim() === '' || seen.has(key)) continue;
        if (targets.length >= MAX_TEXTS || chars + t.text.length > MAX_CHARS) break;
        seen.add(key);
        targets.push({ key, text: t.text });
        chars += t.text.length;
      }
      if (targets.length > 0) {
        const out = await transliterate(
          input.targetLang,
          ROMANIZE_SCRIPT[input.targetLang],
          targets.map((t) => t.text),
        );
        if (out == null || out.length !== targets.length) return null;
        targets.forEach((t, i) => {
          const r = usable(t.text, out[i]);
          if (r != null) result.targets[t.key] = r;
        });
      }
    }
    return result;
  } catch {
    return null;
  }
}

export interface AzureTransliterateOptions {
  baseUrl: string;
  /** Read per call, so a rotated secret is picked up without relying on module state. */
  headers: () => Record<string, string>;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
  }>;
  /** Per-call budget. The lookup is waiting on this, so keep it short (27 §4.3). */
  timeoutMs: number;
  /** Called with the failed response (or the thrown error) so the caller can log
   *  it in its own format. Never receives the request headers. */
  onFailure?: (failure: { status: number | null; body: unknown; error?: unknown }) => void | Promise<void>;
}

/** The real /transliterate call, wrapped to the never-throw `TransliterateFn` contract. */
export function azureTransliterate(opts: AzureTransliterateOptions): TransliterateFn {
  return async (lang, fromScript, texts) => {
    const url =
      `${opts.baseUrl}/transliterate?api-version=3.0` +
      `&language=${encodeURIComponent(lang)}&fromScript=${encodeURIComponent(fromScript)}&toScript=Latn`;
    try {
      const res = await opts.fetch(url, {
        method: 'POST',
        headers: opts.headers(),
        body: JSON.stringify(texts.map((Text) => ({ Text }))),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      if (!res.ok) {
        let body: unknown = null;
        try {
          body = await res.json();
        } catch {
          /* non-JSON error page — status alone is the signal */
        }
        await opts.onFailure?.({ status: res.status, body });
        return null;
      }
      const data = (await res.json()) as { text?: unknown }[];
      if (!Array.isArray(data) || data.length !== texts.length) {
        await opts.onFailure?.({ status: res.status, body: 'unexpected_shape' });
        return null;
      }
      return data.map((d) => (typeof d?.text === 'string' ? d.text : ''));
    } catch (error) {
      await opts.onFailure?.({ status: null, body: null, error });
      return null;
    }
  };
}

/** Build the romanize input from a translations_cache-shaped row (the translate
 *  function's insert row, or a row read back by the backfill). */
export function romanizeInputFromRow(row: {
  source_lang: string;
  target_lang: string;
  display_source: string;
  translation: string | null;
  prefix_word?: string | null;
  alt_translations?: { normalizedTarget?: string; displayTarget?: string; prefixWord?: string | null }[] | null;
}): RomanizeInput {
  const targets: RomanizeTarget[] = [];
  if (row.translation != null && row.translation !== '') {
    targets.push({ key: row.translation, text: senseDisplayWord(row.translation, row.prefix_word) });
  }
  for (const alt of row.alt_translations ?? []) {
    const display = alt.displayTarget ?? alt.normalizedTarget ?? '';
    if (display === '') continue;
    targets.push({ key: alt.normalizedTarget ?? display, text: senseDisplayWord(display, alt.prefixWord) });
  }
  return { sourceLang: row.source_lang, targetLang: row.target_lang, source: row.display_source, targets };
}
