-- Waitlist for the landing page. Anyone can add an email. Nobody can read the list
-- through the API: it's read in the Supabase dashboard or with the service role.

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);

-- One row per address, whatever the capitals.
create unique index waitlist_email_unique on public.waitlist (lower(email));

alter table public.waitlist enable row level security;

create policy "waitlist_insert_anyone" on public.waitlist
  for insert to anon, authenticated with check (true);
-- No select, update or delete policies: those are refused for anon and authenticated users.
