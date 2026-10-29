begin;

create table public.avatar_geometry_profiles (
  id uuid primary key default gen_random_uuid(),
  avatar_generation_id bigint not null references public.avatar_generations(id) on delete cascade,
  image_sha256 text not null check (image_sha256 ~ '^[0-9a-f]{64}$'),
  image_width integer not null check (image_width > 0),
  image_height integer not null check (image_height > 0),
  declared_body_preset text check (declared_body_preset in ('rectangle', 'pear', 'hourglass', 'apple')),
  coordinate_system_version text not null,
  extractor_name text not null,
  extractor_version text not null,
  profile_status text not null check (profile_status in ('pending', 'valid', 'invalid', 'review_required')),
  overall_confidence double precision not null check (overall_confidence between 0 and 1),
  pose_orientation text not null check (pose_orientation in ('front', 'left_oblique', 'right_oblique', 'side', 'unknown')),
  landmarks jsonb not null,
  silhouette jsonb not null,
  validation_result jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (avatar_generation_id, image_sha256, coordinate_system_version, extractor_name, extractor_version)
);

create index avatar_geometry_profiles_generation_created_idx
  on public.avatar_geometry_profiles (avatar_generation_id, created_at desc);

create index avatar_geometry_profiles_exact_valid_idx
  on public.avatar_geometry_profiles (avatar_generation_id, image_sha256, created_at desc)
  where profile_status = 'valid';

alter table public.avatar_geometry_profiles enable row level security;
revoke all privileges on table public.avatar_geometry_profiles from anon, authenticated;

commit;
