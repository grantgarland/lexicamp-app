// backfill-romanization — one-off fill of translations_cache.romanization for
// rows saved before the translate function started romanizing (spec 27 §4.4).
//
// Run by the OPERATOR, locally, with Deno (it imports the exact module the
// translate Edge Function uses, so the two cannot drift). Keys come from a
// private env file, so nothing is exported into a shell (see
// supabase/scripts/README.md for creating it). From the lexicamp-app folder:
//
//   deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/backfill-romanization.ts --dry-run
//   deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/backfill-romanization.ts
//
// Reads (never printed, never logged):
//   SUPABASE_SERVICE_ROLE_KEY   service role key (Supabase dashboard → API keys)
//   AZURE_TRANSLATOR_KEY        the same key the translate function uses
//   AZURE_TRANSLATOR_REGION     its region
//   SUPABASE_URL                optional; defaults to the production project
//
// Flags:
//   --dry-run   count the rows and romanize a 3-row sample; writes nothing
//   --limit N   stop after N rows (default: all)
//
// Idempotent: it only touches allowed rows whose romanization IS NULL and that
// have a non-Latin side, and each update re-checks `romanization is null`, so a
// re-run (or a lookup racing it) never overwrites a computed value. A row whose
// transliterate call fails stays NULL and is picked up by the next run.
//
// Run it AFTER translate v17+ is deployed (it is, since 2026-11-25), so no new
// row can be inserted unromanized behind it.

// @ts-ignore — Deno npm: specifier.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  ROMANIZE_SCRIPT,
  azureTransliterate,
  romanize,
  romanizeInputFromRow,
} from '../functions/_shared/romanize.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  args: string[];
  exit(code: number): never;
};

const PROJECT_URL = 'https://wtscflpwxqwpciwtsdid.supabase.co';
const AZURE_BASE = 'https://api.cognitive.microsofttranslator.com';
const PAGE = 50;
/** ≤ 2 Azure calls per row; 400 ms between rows keeps us at ≤ 5 requests/second
 *  on the shared F0 resource that live search also depends on. */
const PACE_MS = 400;
const TIMEOUT_MS = 5000; // nobody is waiting on a lookup here, so be patient

const args = Deno.args;
const dryRun = args.includes('--dry-run');
const limitArg = args.indexOf('--limit');
const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;
if (!(limit > 0)) {
  console.error('--limit needs a positive number');
  Deno.exit(2);
}

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) {
    console.error(`Missing ${name} in the environment. Pass --env-file=$HOME/.lexicamp-27.env (see supabase/scripts/README.md).`);
    Deno.exit(2);
  }
  return v;
};
const serviceKey = need('SUPABASE_SERVICE_ROLE_KEY');
const azureKey = need('AZURE_TRANSLATOR_KEY');
const azureRegion = need('AZURE_TRANSLATOR_REGION');

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? PROJECT_URL, serviceKey, {
  auth: { persistSession: false },
});

let azureFailures = 0;
const transliterate = azureTransliterate({
  baseUrl: AZURE_BASE,
  headers: () => ({
    'Ocp-Apim-Subscription-Key': azureKey,
    'Ocp-Apim-Subscription-Region': azureRegion,
    'Content-Type': 'application/json',
  }),
  fetch: (url, init) => fetch(url, init),
  timeoutMs: TIMEOUT_MS,
  onFailure: ({ status, body }) => {
    azureFailures++;
    const b = body as { error?: { code?: unknown } } | null;
    console.error(`  transliterate failed: HTTP ${status ?? 'network'} ${String(b?.error?.code ?? '')}`);
  },
});

const nonLatin = Object.keys(ROMANIZE_SCRIPT);
const list = nonLatin.map((c) => `"${c}"`).join(',');
const pendingFilter = `source_lang.in.(${list}),target_lang.in.(${list})`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pendingCount(): Promise<number> {
  const { count, error } = await supabase
    .from('translations_cache')
    .select('id', { count: 'exact', head: true })
    .eq('gate_status', 'allowed')
    .is('romanization', null)
    .or(pendingFilter);
  if (error) throw new Error(`count failed: ${error.message}`);
  return count ?? 0;
}

async function nextPage(afterId: string | null) {
  let q = supabase
    .from('translations_cache')
    .select('id, source_lang, target_lang, display_source, translation, prefix_word, alt_translations')
    .eq('gate_status', 'allowed')
    .is('romanization', null)
    .or(pendingFilter)
    .order('id', { ascending: true })
    .limit(PAGE);
  if (afterId != null) q = q.gt('id', afterId);
  const { data, error } = await q;
  if (error) throw new Error(`page read failed: ${error.message}`);
  return data ?? [];
}

const before = await pendingCount();
console.log(`${before} allowed rows need romanization.`);

if (dryRun) {
  const sample = (await nextPage(null)).slice(0, 3);
  for (const row of sample) {
    const r = await romanize(romanizeInputFromRow(row), transliterate);
    console.log(`  ${row.display_source} (${row.source_lang}→${row.target_lang}):`, JSON.stringify(r));
    await sleep(PACE_MS);
  }
  console.log('Dry run: nothing written.');
  Deno.exit(0);
}

let done = 0;
let written = 0;
let failed = 0;
let afterId: string | null = null;
while (done < limit) {
  const page = await nextPage(afterId);
  if (page.length === 0) break;
  for (const row of page) {
    if (done >= limit) break;
    afterId = row.id;
    done++;
    const r = await romanize(romanizeInputFromRow(row), transliterate);
    if (r == null) {
      failed++;
    } else {
      const { error } = await supabase
        .from('translations_cache')
        .update({ romanization: r })
        .eq('id', row.id)
        .is('romanization', null);
      if (error) {
        failed++;
        console.error(`  write failed for ${row.id}: ${error.message}`);
      } else {
        written++;
      }
    }
    if (done % 25 === 0) console.log(`  ${done} processed, ${written} written, ${failed} failed`);
    await sleep(PACE_MS);
  }
}

const after = await pendingCount();
console.log(`Done: ${done} processed, ${written} written, ${failed} failed (${azureFailures} Azure failures).`);
console.log(`${after} rows still need romanization.${after > 0 ? ' Re-run to retry them.' : ''}`);
Deno.exit(failed > 0 ? 1 : 0);
