// pronounce — press-only pronunciation audio (spec 27 §5.4, lexicamp-project).
//
// 🔒 THE PRESS-ONLY RULE (27 §0): the app calls this ONLY when a user presses a
// speaker button. Nothing pre-generates or prefetches audio, and this function
// is the ONLY writer of the `pronunciations` bucket + table. A clip exists in
// Supabase only because someone pressed play.
//
// Flow: auth → resolve text + voice from the cache ROW (never the request; an
// edited answer comes from the caller's OWN card row, 27 §3 rule 5) →
// content hash → cache hit? return the URL (free, unthrottled) → kill switch →
// rate limits → Azure TTS → upload → index row → rate-limit event → URL.
// Modelled line for line on examples/index.ts.
//
// Secrets: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (a SEPARATE Azure resource from
// Translator — 27 §5.1). PRONOUNCE_ENABLED must be '1' for new generations; cached
// clips keep playing when it is off (27 §10.5).
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by the platform.
// @ts-ignore — Deno npm: specifier resolved at runtime, not by TS tooling.
import { createClient } from '@supabase/supabase-js';
import {
  applyOverride,
  buildSsml,
  hashInput,
  overrideTextOf,
  resolveSpeech,
  SILENCE,
  speechEndSeconds,
  trimMp3Tail,
  voiceLocale,
  type PronounceRow,
} from '../_shared/pronounce.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const BUCKET = 'pronunciations';
const EVENT = 'pronunciation_generated';

// Rate limits — Azure path ONLY (cache hits are free and never throttled).
// Counted from study_events like translate/examples. The per-minute global cap is
// sized under the Speech F0 request quota (27 R5). Since v3 each new clip costs
// TWO Azure requests (MP3 + the PCM guide for the tail trim), so 9/min keeps us
// at ≤18 requests/min — check-silence.ts drew F0 429s on a ~28-request burst.
// Raise to ~30 on S0.
const RATE_LIMIT_PER_MINUTE = 20; // per user
const RATE_LIMIT_PER_HOUR = 200; // per user
const GLOBAL_LIMIT_PER_MINUTE = 9; // all users — F0 guard (2 Azure calls per clip)
const GLOBAL_LIMIT_PER_HOUR = 600; // all users

/** Azure TTS budget. The user pressed play and is waiting. */
const TTS_TIMEOUT_MS = 6000;
/** Mirrors the bucket's file_size_limit. A word is ~5–15 KB. */
const MAX_CLIP_BYTES = 65_536;
/** Fallback cool-down when Azure throttles without saying for how long. */
const AZURE_BUSY_RETRY_S = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** The B15 429 contract: why, and an honest when (mirrored in Retry-After). */
const tooMany = (reason: 'rate_limited' | 'service_busy', retryAfterSeconds: number) =>
  json(
    { error: reason === 'rate_limited' ? 'rate limit exceeded' : 'pronunciation service busy', reason, retryAfterSeconds },
    429,
    { 'Retry-After': String(retryAfterSeconds) },
  );

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Log why Azure refused us (same shape as translate's azureFailure). Never logs
 *  headers — the key is in them — and never logs the spoken text. */
async function azureFailure(res: Response): Promise<'error' | 'busy'> {
  let code: unknown = null;
  let message = '';
  try {
    const body = await res.clone().json();
    code = body?.error?.code ?? null;
    message = String(body?.error?.message ?? '').slice(0, 200);
  } catch {
    message = (await res.clone().text().catch(() => '')).slice(0, 200);
  }
  const kind = res.status === 429 ? 'busy' : 'error';
  console.error(JSON.stringify({ at: 'azure', op: 'tts', kind, httpStatus: res.status, azureCode: code, azureMessage: message }));
  return kind;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  // Same auth stance as translate/examples: verify_jwt checked the signature; we
  // require a real signed-in user (the anon key has no authenticated sub).
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  let userId: string | null = null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    if (payload.role === 'authenticated' && typeof payload.sub === 'string') userId = payload.sub;
  } catch {
    /* fall through */
  }
  if (!userId) return json({ error: 'authentication required' }, 401);

  let body: { translationId?: unknown; side?: unknown; senseKey?: unknown; cardId?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  if (typeof body.translationId !== 'string') return json({ error: 'translationId required' }, 400);
  if (body.cardId != null && (typeof body.cardId !== 'string' || !UUID.test(body.cardId))) {
    return json({ error: 'cardId must be a uuid' }, 400);
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 1–3. Resolve text + voice from the ROW. Everything up to step 5 is free.
  const { data: row, error: rowErr } = await supabase
    .from('translations_cache')
    .select('source_text, display_source, translation, prefix_word, alt_translations, source_lang, target_lang, gate_status')
    .eq('id', body.translationId)
    .maybeSingle();
  if (rowErr) return json({ error: 'lookup failed' }, 500);
  // 2b. Edited answer (27 §3 rule 5). The text comes from the caller's OWN card
  //     (user_id filter: the service role bypasses RLS, so ownership is checked
  //     here) and that card must belong to this translation. No edit on it →
  //     the original word, same as a press without a cardId.
  let override: string | null = null;
  if (typeof body.cardId === 'string') {
    const { data: card, error: cardErr } = await supabase
      .from('cards')
      .select('translation_id, card_target_overrides(target_text)')
      .eq('id', body.cardId)
      .eq('user_id', userId)
      .maybeSingle();
    if (cardErr) return json({ error: 'lookup failed' }, 500);
    if (card == null || card.translation_id !== body.translationId) return json({ error: 'unknown card' }, 404);
    override = overrideTextOf(card.card_target_overrides);
  }
  const resolved = applyOverride(resolveSpeech(row as PronounceRow | null, body.side, body.senseKey), override, body.side);
  if (!resolved.ok) {
    return json({ error: resolved.error, ...(resolved.reason ? { reason: resolved.reason } : {}) }, resolved.status);
  }
  const { text, lang, voice } = resolved;
  const fromOverride = resolved.override === true;

  // 4. Content-addressed cache hit — free, no Azure, no rate-limit charge.
  const hash = await sha256Hex(hashInput(voice, text));
  const path = `${voiceLocale(voice)}/${hash}.mp3`;
  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl as string;
  const { data: existing, error: idxErr } = await supabase.from('pronunciations').select('hash').eq('hash', hash).maybeSingle();
  if (idxErr) return json({ error: 'lookup failed' }, 500);
  if (existing) return json({ url: publicUrl, cached: true });

  // 5. Kill switch — checked AFTER the cache, so cached clips keep playing.
  if (Deno.env.get('PRONOUNCE_ENABLED') !== '1') {
    return json({ error: 'pronunciation unavailable', reason: 'disabled' }, 503);
  }

  // 6. Rate limits (Azure path only). Same honest retry-after as translate.
  const now = Date.now();
  const countEvents = async (opts: { user?: string; since: string }) => {
    let q = supabase.from('study_events').select('id', { count: 'exact', head: true }).eq('event', EVENT).gte('occurred_at', opts.since);
    if (opts.user) q = q.eq('user_id', opts.user);
    const { count } = await q;
    return count ?? 0;
  };
  /** Seconds until this window has room, or null if it has room now. A slot
   *  opens when the (count − limit + 1)-th oldest event ages out. */
  const retryAfterFor = async (opts: { user?: string; windowMs: number; limit: number }) => {
    const since = new Date(now - opts.windowMs).toISOString();
    const count = await countEvents({ user: opts.user, since });
    if (count < opts.limit) return null;
    let q = supabase
      .from('study_events')
      .select('occurred_at')
      .eq('event', EVENT)
      .gte('occurred_at', since)
      .order('occurred_at', { ascending: true })
      .range(count - opts.limit, count - opts.limit);
    if (opts.user) q = q.eq('user_id', opts.user);
    const { data } = await q;
    const edge = data?.[0]?.occurred_at ? Date.parse(data[0].occurred_at) : now;
    return Math.max(1, Math.ceil((edge + opts.windowMs - Date.now()) / 1000));
  };
  const perMinute = await retryAfterFor({ user: userId, windowMs: 60_000, limit: RATE_LIMIT_PER_MINUTE });
  if (perMinute != null) return tooMany('rate_limited', perMinute);
  const perHour = await retryAfterFor({ user: userId, windowMs: 3_600_000, limit: RATE_LIMIT_PER_HOUR });
  if (perHour != null) return tooMany('rate_limited', perHour);
  const globalMinute = await retryAfterFor({ windowMs: 60_000, limit: GLOBAL_LIMIT_PER_MINUTE });
  if (globalMinute != null) return tooMany('service_busy', globalMinute);
  const globalHour = await retryAfterFor({ windowMs: 3_600_000, limit: GLOBAL_LIMIT_PER_HOUR });
  if (globalHour != null) return tooMany('service_busy', globalHour);

  // 7. Synthesize. The first line in this function that can spend money.
  const region = Deno.env.get('AZURE_SPEECH_REGION') ?? '';
  const ssml = buildSsml(voice, text);
  const synth = (format: string) =>
    fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': Deno.env.get('AZURE_SPEECH_KEY') ?? '',
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': format,
        'User-Agent': 'lexicamp-pronounce',
      },
      body: ssml,
      signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
    });
  let audio: Uint8Array;
  try {
    const res = await synth('audio-24khz-48kbitrate-mono-mp3');
    if (!res.ok) {
      const kind = await azureFailure(res);
      if (kind === 'busy') return tooMany('service_busy', AZURE_BUSY_RETRY_S);
      return json({ error: 'pronunciation unavailable', reason: 'upstream' }, 503);
    }
    audio = new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    console.error(JSON.stringify({ at: 'azure', op: 'tts', kind: 'error', httpStatus: null, azureCode: 'network', azureMessage: e instanceof Error ? e.name : '' }));
    return json({ error: 'pronunciation unavailable', reason: 'upstream' }, 503);
  }
  if (audio.byteLength === 0 || audio.byteLength > MAX_CLIP_BYTES) {
    console.error(JSON.stringify({ at: 'azure', op: 'tts', kind: 'error', httpStatus: 200, azureCode: 'bad_size', azureMessage: String(audio.byteLength) }));
    return json({ error: 'pronunciation unavailable', reason: 'upstream' }, 503);
  }

  // 7b. Trim Azure's trailing padding (v3, 27 §13). The MP3's silent tail is
  //     encoded noise, so the end of speech is found in a PCM rendering of the
  //     same SSML instead, and the MP3 is cut on a frame boundary just after it.
  //     Best effort: ANY failure here (429, timeout, odd bytes) keeps the
  //     untrimmed clip — a padded clip beats no clip.
  try {
    const pcmRes = await synth('riff-24khz-16bit-mono-pcm');
    if (pcmRes.ok) {
      const end = speechEndSeconds(new Uint8Array(await pcmRes.arrayBuffer()));
      if (end != null) {
        const before = audio.byteLength;
        audio = trimMp3Tail(audio, end + SILENCE.trailingMs / 1000);
        console.log(JSON.stringify({ at: 'pronounce', op: 'trim', before, after: audio.byteLength, speechEndMs: Math.round(end * 1000) }));
      }
    } else {
      console.error(JSON.stringify({ at: 'azure', op: 'tts-pcm', kind: pcmRes.status === 429 ? 'busy' : 'error', httpStatus: pcmRes.status, azureCode: null, azureMessage: 'kept untrimmed clip' }));
    }
  } catch (e) {
    console.error(JSON.stringify({ at: 'azure', op: 'tts-pcm', kind: 'error', httpStatus: null, azureCode: 'network', azureMessage: e instanceof Error ? e.name : '' }));
  }

  // 8. Upload. upsert:false — a conflict means a concurrent first press of the
  //    same word won the race, which is success, not an error.
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, audio, { contentType: 'audio/mpeg', upsert: false });
  const alreadyThere = upErr != null && /exist|duplicate|409/i.test(`${upErr.message} ${(upErr as { statusCode?: string }).statusCode ?? ''}`);
  if (upErr && !alreadyThere) {
    console.error(JSON.stringify({ at: 'storage', op: 'upload', message: upErr.message.slice(0, 200) }));
    return json({ error: 'storage write failed' }, 500);
  }

  // 9. Index row (idempotent). An edited answer is the user's own writing: the
  //    clip is content-addressed and unattributed, but the index keeps no copy of
  //    the text (`text` is informational only — nothing reads it back).
  const { error: insErr } = await supabase
    .from('pronunciations')
    .upsert({ hash, voice, lang, text: fromOverride ? '' : text, storage_path: path, bytes: audio.byteLength }, { onConflict: 'hash', ignoreDuplicates: true });
  if (insErr) return json({ error: 'index write failed' }, 500);

  // 10. The rate-limit counter — written only after Azure was called AND the clip
  //     persisted (translate's ordering: a failed persist must not be charged).
  await supabase.from('study_events').insert({ user_id: userId, event: EVENT, props: { lang, voice, chars: text.length, ...(fromOverride ? { override: true } : {}) } });

  // 11.
  return json({ url: publicUrl, cached: false });
});
