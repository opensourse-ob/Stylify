begin;

create table public.saved_outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.saved_outfit_items (
  saved_outfit_id uuid not null references public.saved_outfits(id) on delete cascade,
  slot text not null check (slot in ('top', 'bottom', 'outerwear', 'shoes')),
  item_id text references public.items(id) on delete set null,
  primary key (saved_outfit_id, slot)
);

create index saved_outfits_user_created_id_idx
  on public.saved_outfits (user_id, created_at desc, id desc);

alter table public.saved_outfits enable row level security;
alter table public.saved_outfit_items enable row level security;

-- Saved outfits are accessed through authenticated Express endpoints. The
-- backend database role must own or bypass RLS, matching the existing server
-- pool pattern; browser roles receive no direct table privileges.
revoke all privileges on table public.saved_outfits from anon, authenticated;
revoke all privileges on table public.saved_outfit_items from anon, authenticated;

commit;
