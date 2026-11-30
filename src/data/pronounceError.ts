// Pronunciation failure handling (spec 27 §5.4 / §6.3). Pure module: no React,
// no Supabase. Maps the pronounce Edge Function's error responses onto the three
// things the UI can actually do about them:
//   busy        → toast "try again in Ns" (429: our caps or Azure throttling)
//   unavailable → toast "no audio for this word" and hide the button for the
//                 session (422: no voice for the language, or an echo sense)
//   error       → toast "couldn't load audio, try again" (everything else)

import { parseBusyBody } from './lookupBusy';

export type PronounceErrorKind = 'busy' | 'unavailable' | 'error';

export class PronounceError extends Error {
  constructor(
    readonly kind: PronounceErrorKind,
    /** busy only: seconds until a retry can succeed; null when unknown. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(`pronounce_${kind}`);
    this.name = 'PronounceError';
  }
}

/** Classify a pronounce response by HTTP status + body. */
export function pronounceErrorFrom(status: number | undefined, body: unknown): PronounceError {
  if (status === 429) return new PronounceError('busy', parseBusyBody(body).retryAfterSeconds);
  if (status === 422) return new PronounceError('unavailable');
  return new PronounceError('error');
}

export const isPronounceError = (e: unknown): e is PronounceError => e instanceof PronounceError;
