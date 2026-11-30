// Spec 27 §4 — the shared romanization core. Imported directly from
// supabase/functions/_shared/romanize.ts: the module is pure (no Deno globals,
// HTTP injected), so the Edge Function and these tests run the same code.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LANGUAGES } from '@/constants/languages';

import {
  ROMANIZE_SCRIPT,
  azureTransliterate,
  normTerm,
  romanize,
  romanizeInputFromRow,
  type TransliterateFn,
} from '../../../supabase/functions/_shared/romanize';

/** A fake /transliterate: maps known strings, records every call. */
function fakeTransliterate(table: Record<string, string>) {
  const calls: { lang: string; fromScript: string; texts: string[] }[] = [];
  const fn: TransliterateFn = async (lang, fromScript, texts) => {
    calls.push({ lang, fromScript, texts });
    return texts.map((t) => table[t] ?? t);
  };
  return { fn, calls };
}

describe('romanize', () => {
  it('a Latin pair is computed-but-empty and never calls Azure', async () => {
    const { fn, calls } = fakeTransliterate({});
    const r = await romanize({ sourceLang: 'en', targetLang: 'es', source: 'fly', targets: [{ key: 'mosca', text: 'la mosca' }] }, fn);
    expect(r).toEqual({ v: 1, source: null, targets: {} });
    expect(calls).toHaveLength(0);
  });

  it('en→ru romanizes every target sense in ONE call, keyed like `examples`', async () => {
    const { fn, calls } = fakeTransliterate({ дом: 'dom', жилище: 'zhilishche' });
    const r = await romanize(
      { sourceLang: 'en', targetLang: 'ru', source: 'house', targets: [{ key: 'Дом', text: 'дом' }, { key: 'жилище', text: 'жилище' }] },
      fn,
    );
    expect(r).toEqual({ v: 1, source: null, targets: { дом: 'dom', жилище: 'zhilishche' } });
    expect(calls).toEqual([{ lang: 'ru', fromScript: 'Cyrl', texts: ['дом', 'жилище'] }]);
  });

  it('ru→en romanizes the source side only', async () => {
    const { fn, calls } = fakeTransliterate({ дом: 'dom' });
    const r = await romanize({ sourceLang: 'ru', targetLang: 'en', source: 'дом', targets: [{ key: 'house', text: 'house' }] }, fn);
    expect(r).toEqual({ v: 1, source: 'dom', targets: {} });
    expect(calls).toHaveLength(1);
  });

  it('a non-English pair with two non-Latin sides makes one call per side', async () => {
    const { fn, calls } = fakeTransliterate({ дом: 'dom', 家: 'jiā' });
    const r = await romanize({ sourceLang: 'ru', targetLang: 'zh-Hans', source: 'дом', targets: [{ key: '家', text: '家' }] }, fn);
    expect(r).toEqual({ v: 1, source: 'dom', targets: { 家: 'jiā' } });
    expect(calls.map((c) => c.fromScript)).toEqual(['Cyrl', 'Hans']);
  });

  it('echo guard: Azure handing the native script back is stored as nothing', async () => {
    const { fn } = fakeTransliterate({}); // returns every input unchanged
    const r = await romanize({ sourceLang: 'en', targetLang: 'ru', source: 'house', targets: [{ key: 'дом', text: 'дом' }] }, fn);
    expect(r).toEqual({ v: 1, source: null, targets: {} });
  });

  it('blank output is stored as nothing, not as an empty string', async () => {
    const fn: TransliterateFn = async (_l, _s, texts) => texts.map(() => '  ');
    const r = await romanize({ sourceLang: 'ru', targetLang: 'en', source: 'дом', targets: [] }, fn);
    expect(r).toEqual({ v: 1, source: null, targets: {} });
  });

  it('any failure resolves to null ("never computed"), never throws', async () => {
    const failing: TransliterateFn = async () => null;
    await expect(romanize({ sourceLang: 'ru', targetLang: 'en', source: 'дом', targets: [] }, failing)).resolves.toBeNull();
    const throwing: TransliterateFn = async () => {
      throw new Error('boom');
    };
    await expect(romanize({ sourceLang: 'en', targetLang: 'ja', source: 'x', targets: [{ key: '家', text: '家' }] }, throwing)).resolves.toBeNull();
    const wrongLength: TransliterateFn = async () => ['a', 'b'];
    await expect(romanize({ sourceLang: 'en', targetLang: 'ru', source: 'x', targets: [{ key: 'дом', text: 'дом' }] }, wrongLength)).resolves.toBeNull();
  });

  it('dedupes repeated sense keys and stays inside Azure’s 10-text limit', async () => {
    const { fn, calls } = fakeTransliterate({});
    const targets = Array.from({ length: 14 }, (_, i) => ({ key: `к${i % 12}`, text: `к${i % 12}` }));
    await romanize({ sourceLang: 'en', targetLang: 'ru', source: 'x', targets }, fn);
    expect(calls[0].texts).toHaveLength(10);
    expect(new Set(calls[0].texts).size).toBe(10);
  });
});

describe('romanizeInputFromRow', () => {
  it('primary keyed by translation, alternates by normalizedTarget, display words include prefixWord', () => {
    const input = romanizeInputFromRow({
      source_lang: 'en',
      target_lang: 'ar',
      display_source: 'book',
      translation: 'كتاب',
      prefix_word: 'ال',
      alt_translations: [{ normalizedTarget: 'مؤلف', displayTarget: 'مؤلف', prefixWord: null }],
    });
    expect(input.source).toBe('book');
    expect(input.targets).toEqual([
      { key: 'كتاب', text: 'ال كتاب' },
      { key: 'مؤلف', text: 'مؤلف' },
    ]);
  });

  it('an MT row (no alternates, no prefix) has exactly one target', () => {
    const input = romanizeInputFromRow({ source_lang: 'en', target_lang: 'ja', display_source: 'speed bump', translation: 'スピードバンプ' });
    expect(input.targets).toEqual([{ key: 'スピードバンプ', text: 'スピードバンプ' }]);
  });
});

describe('azureTransliterate', () => {
  const okFetch = (payload: unknown, status = 200) => {
    const calls: { url: string; init: { headers: Record<string, string>; body: string } }[] = [];
    const fetch = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      calls.push({ url, init });
      return { ok: status >= 200 && status < 300, status, json: async () => payload };
    };
    return { fetch, calls };
  };

  it('builds the documented request and maps the response in order', async () => {
    const { fetch, calls } = okFetch([{ text: 'dom', script: 'Latn' }, { text: 'zhilishche', script: 'Latn' }]);
    const tl = azureTransliterate({ baseUrl: 'https://azure.test', headers: () => ({ k: 'v' }), fetch, timeoutMs: 1500 });
    await expect(tl('ru', 'Cyrl', ['дом', 'жилище'])).resolves.toEqual(['dom', 'zhilishche']);
    expect(calls[0].url).toBe('https://azure.test/transliterate?api-version=3.0&language=ru&fromScript=Cyrl&toScript=Latn');
    expect(JSON.parse(calls[0].init.body)).toEqual([{ Text: 'дом' }, { Text: 'жилище' }]);
    expect(calls[0].init.headers).toEqual({ k: 'v' });
  });

  it('URL-encodes the language code (zh-Hans)', async () => {
    const { fetch, calls } = okFetch([{ text: 'jiā' }]);
    await azureTransliterate({ baseUrl: 'https://azure.test', headers: () => ({}), fetch, timeoutMs: 1500 })('zh-Hans', 'Hans', ['家']);
    expect(calls[0].url).toContain('language=zh-Hans&fromScript=Hans');
  });

  it('a non-2xx response resolves to null and reports status + body, never headers', async () => {
    const failures: unknown[] = [];
    const { fetch } = okFetch({ error: { code: 429001, message: 'throttled' } }, 429);
    const tl = azureTransliterate({ baseUrl: 'https://azure.test', headers: () => ({ secret: 'k' }), fetch, timeoutMs: 1500, onFailure: (f) => void failures.push(f) });
    await expect(tl('ru', 'Cyrl', ['дом'])).resolves.toBeNull();
    expect(failures).toEqual([{ status: 429, body: { error: { code: 429001, message: 'throttled' } } }]);
    expect(JSON.stringify(failures)).not.toContain('secret');
  });

  it('a network error or timeout resolves to null', async () => {
    const fetch = async () => {
      throw new Error('aborted');
    };
    await expect(azureTransliterate({ baseUrl: 'https://azure.test', headers: () => ({}), fetch, timeoutMs: 1 })('ru', 'Cyrl', ['дом'])).resolves.toBeNull();
  });

  it('a response of the wrong length resolves to null', async () => {
    const { fetch } = okFetch([{ text: 'dom' }]);
    await expect(azureTransliterate({ baseUrl: 'https://azure.test', headers: () => ({}), fetch, timeoutMs: 1500 })('ru', 'Cyrl', ['дом', 'жилище'])).resolves.toBeNull();
  });
});

// The server's script map must match the app's language registry, or a language
// added to languages.ts would silently never be romanized (or vice versa).
describe('romanize parity with src/constants/languages.ts', () => {
  it('ROMANIZE_SCRIPT has exactly the non-Latin registry rows, with the same scripts', () => {
    const fromRegistry = Object.fromEntries(LANGUAGES.filter((l) => l.script !== 'Latn').map((l) => [l.code, l.script]));
    expect(ROMANIZE_SCRIPT).toEqual(fromRegistry);
  });

  it('normTerm matches the examples function’s key normalization', () => {
    const examplesSrc = readFileSync(join(__dirname, '..', '..', '..', 'supabase/functions/examples/index.ts'), 'utf8');
    expect(examplesSrc).toContain("const normTerm = (s: string): string => s.normalize('NFC').trim().toLowerCase();");
    expect(normTerm('  Дом́ ')).toBe('дом́'.normalize('NFC'));
  });
});

// Wiring the unit tests can't reach: WHERE translate calls romanize. Read as
// source, the house pattern for supabase/functions/ (lookupRateLimitContract).
describe('translate romanization wiring (27 §4.3)', () => {
  const fn = readFileSync(join(__dirname, '..', '..', '..', 'supabase/functions/translate/index.ts'), 'utf8');

  it('runs only for allowed rows, behind the kill switch', () => {
    expect(fn).toMatch(/if \(row\.gate_status === 'allowed' && Deno\.env\.get\('ROMANIZE_ENABLED'\) !== '0'\) \{/);
  });

  it('never runs on the cached path: the call sits after the cache return, before the persist', () => {
    const cacheReturn = fn.indexOf('if (cached) return json(rowToOutcome(cached));');
    const call = fn.indexOf('await romanize(');
    const persist = fn.indexOf(".from('translations_cache')\n    .upsert(");
    expect(cacheReturn).toBeGreaterThan(0);
    expect(call).toBeGreaterThan(cacheReturn);
    expect(persist).toBeGreaterThan(call);
    expect(fn.split('await romanize(').length - 1).toBe(1);
  });

  it('the response carries romanization without decorating unsaveable senses', () => {
    expect(fn).toMatch(/if \(s\.quality === 'unsaveable' \|\| rom\?\.targets == null\) return s;/);
    expect(fn).toMatch(/\.\.\.\(sourceRomanization != null \? \{ sourceRomanization \} : \{\}\)/);
  });

  it('gives up fast: the lookup is waiting on it', () => {
    expect(fn).toMatch(/const ROMANIZE_TIMEOUT_MS = 1500;/);
  });
});
