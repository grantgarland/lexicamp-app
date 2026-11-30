# supabase/scripts — operator-run Deno scripts

One-off maintenance scripts that need production secrets. They run on the
operator's machine, never in CI, and they import the same shared modules the
Edge Functions use (`supabase/functions/_shared/`), so the two can't drift.

Excluded from `tsc` (like `supabase/functions`). Type-check them with
`deno check <file>`.

## Keys: one private env file

Deno reads keys from a file with `--env-file`, so nothing has to be exported
into a shell or typed into a chat. Create it once, readable only by you:

```bash
touch ~/.lexicamp-27.env && chmod 600 ~/.lexicamp-27.env && open -e ~/.lexicamp-27.env
```

Put these lines in it, filling in each value after the `=` from the Supabase
dashboard (Project Settings → API keys) and the Azure portal (each resource →
Keys and Endpoint):

```
SUPABASE_SERVICE_ROLE_KEY=
AZURE_TRANSLATOR_KEY=
AZURE_TRANSLATOR_REGION=
AZURE_SPEECH_KEY=
AZURE_SPEECH_REGION=
```

Delete the file when the spec 27 rollout is done.

## The scripts

Run these from the `lexicamp-app` folder.

| Script | What it does | Spec |
|---|---|---|
| `check-voices.ts` | Confirms every voice in `VOICE_FOR` exists in your Speech region; suggests alternatives for any that don't | 27 P1, §5.2 |
| `backfill-romanization.ts` | Romanizes legacy `translations_cache` rows (`--dry-run` first) | 27 §4.4 |
| `check-silence.ts` | Synthesizes a few words directly with the v1 and v2 SSML and prints clip durations, to diagnose Azure's 1.872 s padding. Writes nothing. | 27 §13 |

```bash
deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/check-voices.ts
```

```bash
deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/backfill-romanization.ts --dry-run
```

```bash
deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/backfill-romanization.ts
```

```bash
deno run --allow-net --allow-env --env-file=$HOME/.lexicamp-27.env supabase/scripts/check-silence.ts
```
