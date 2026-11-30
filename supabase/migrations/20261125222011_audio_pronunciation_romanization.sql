-- audio_pronunciation_romanization — spec 27 §4.2 + §5.3 (lexicamp-project).
-- Additive only. Nothing reads or writes these until the translate and
-- pronounce Edge Functions ship, so older app builds are unaffected.

-- 1) Romanization on the shared cache row (27 §4.2).
--    NULL = never computed. {"v":1,"source":null,"targets":{}} = nothing to
--    romanize. Written only by the service role (translate + the backfill),
--    so it inherits translations_cache's existing RLS unchanged.
alter table public.translations_cache
  add column if not exists romanization jsonb;

comment on column public.translations_cache.romanization is
  'Latin-script reading of the non-Latin side(s): {"v":1,"source":text|null,"targets":{normalizedTarget:text}}. NULL = never computed. Spec 27 §4.2.';

-- 2) Audio cache index (27 §5.3). Content-addressed by sha256("v1|voice|text").
--    Written ONLY by the pronounce Edge Function after a user presses a speaker
--    button (27 §0, the press-only rule). Service role only: RLS on, no policies,
--    and no table privileges for the API roles.
create table if not exists public.pronunciations (
  hash         text primary key,
  voice        text not null,
  lang         text not null references public.languages (code),
  text         text not null,
  storage_path text not null,
  bytes        integer not null check (bytes > 0),
  created_at   timestamptz not null default now()
);

comment on table public.pronunciations is
  'Index of synthesized pronunciation clips (Azure AI Speech). Written only by the pronounce Edge Function after a user press. Spec 27 §5.3.';

alter table public.pronunciations enable row level security;
revoke all on table public.pronunciations from anon, authenticated;

-- Covering index for the FK (performance advisor) and per-language storage checks.
create index if not exists pronunciations_lang_idx on public.pronunciations (lang);

-- 3) Public-read bucket for the clips (27 §5.3). Public URLs need no
--    storage.objects SELECT policy. No insert/update/delete policies are
--    created, so only the service role can write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pronunciations', 'pronunciations', true, 65536, array['audio/mpeg'])
on conflict (id) do nothing;
