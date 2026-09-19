begin;

-- Legacy integer-ID user model. Preserve the tables and their rows while
-- preventing browser roles from reading or changing them during migration.
alter table public.users enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_measurements enable row level security;

revoke all privileges on table public.users from anon, authenticated;
revoke all privileges on table public.user_profiles from anon, authenticated;
revoke all privileges on table public.user_measurements from anon, authenticated;

-- Avatar generations are accessed through Express, not directly through the
-- Supabase browser client. The backend database role owns or bypasses RLS and
-- retains its direct PostgreSQL access after this browser-role lockdown.
alter table public.avatar_generations enable row level security;

revoke all privileges on table public.avatar_generations from anon, authenticated;

commit;
