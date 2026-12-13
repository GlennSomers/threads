-- Lightroom Preset Generator: saved looks, generations and preset files.
-- Photos are never stored. Only numbers measured in the browser land here.

create table public.looks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  reference_stats jsonb not null,
  created_at timestamptz not null default now()
);

create table public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  look_id uuid references public.looks (id) on delete set null,
  shoot_stats jsonb not null,
  sliders jsonb not null,
  created_at timestamptz not null default now()
);

create table public.xmps (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references public.generations (id) on delete cascade,
  file_path text not null,
  lightroom_version text not null,
  created_at timestamptz not null default now()
);

create index looks_user_id_idx on public.looks (user_id, created_at desc);
create index generations_user_id_idx on public.generations (user_id, created_at desc);
create index generations_look_id_idx on public.generations (look_id);
create index xmps_generation_id_idx on public.xmps (generation_id);

alter table public.looks enable row level security;
alter table public.generations enable row level security;
alter table public.xmps enable row level security;

-- looks: each user sees and changes only their own rows.
create policy "looks_select_own" on public.looks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "looks_insert_own" on public.looks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "looks_update_own" on public.looks
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "looks_delete_own" on public.looks
  for delete to authenticated using ((select auth.uid()) = user_id);

-- generations: own rows only, and a linked look must be the user's too.
create policy "generations_select_own" on public.generations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "generations_insert_own" on public.generations
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and (look_id is null or exists (
      select 1 from public.looks l where l.id = look_id and l.user_id = (select auth.uid())
    ))
  );
create policy "generations_delete_own" on public.generations
  for delete to authenticated using ((select auth.uid()) = user_id);

-- xmps: no user_id column, so ownership comes from the parent generation.
create policy "xmps_select_own" on public.xmps
  for select to authenticated using (exists (
    select 1 from public.generations g where g.id = generation_id and g.user_id = (select auth.uid())
  ));
create policy "xmps_insert_own" on public.xmps
  for insert to authenticated with check (exists (
    select 1 from public.generations g where g.id = generation_id and g.user_id = (select auth.uid())
  ));
create policy "xmps_delete_own" on public.xmps
  for delete to authenticated using (exists (
    select 1 from public.generations g where g.id = generation_id and g.user_id = (select auth.uid())
  ));

-- Private bucket for the preset files. Path: <user_id>/<generation_id>.xmp
insert into storage.buckets (id, name, public)
values ('presets', 'presets', false)
on conflict (id) do nothing;

create policy "presets_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'presets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "presets_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'presets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "presets_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'presets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Setup check used by `npm run check-setup`. Only the service role can call it.
create or replace function public.rls_status()
returns table (table_name text, rls_enabled boolean)
language sql
security definer
set search_path = ''
as $$
  select c.relname::text, c.relrowsecurity
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('looks', 'generations', 'xmps')
  order by c.relname;
$$;
revoke all on function public.rls_status() from public, anon, authenticated;
grant execute on function public.rls_status() to service_role;
