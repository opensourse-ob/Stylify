begin;

create table public.garment_geometry_profiles (
  id uuid primary key default gen_random_uuid(),
  item_id text not null references public.items(id) on delete restrict,
  source_image_path text not null,
  source_image_sha256 text not null check (source_image_sha256 ~ '^[0-9a-f]{64}$'),
  source_width integer not null check (source_width > 0),
  source_height integer not null check (source_height > 0),
  source_avatar_geometry_profile_id text not null,
  source_body_preset text not null check (source_body_preset in ('rectangle', 'pear', 'hourglass', 'apple')),
  source_coordinate_space_version text not null,
  source_placement jsonb not null,
  source_placement_signature text not null,
  source_avatar_checksum text check (source_avatar_checksum is null or source_avatar_checksum ~ '^[0-9a-f]{64}$'),
  category text not null check (category in ('top', 'bottom', 'outerwear', 'shoes')),
  fit_intent text not null check (fit_intent in ('fitted', 'regular', 'relaxed', 'oversized')),
  texture_sensitivity text not null check (texture_sensitivity in ('standard', 'stripe_sensitive')),
  coordinate_system_version text not null,
  alpha_geometry jsonb not null,
  semantic_anchors jsonb not null,
  anchor_provenance jsonb not null,
  semantic_regions jsonb not null,
  ease_allowances jsonb not null,
  rigidity_weights jsonb not null,
  deformation_limits jsonb not null,
  validation_result jsonb not null,
  profile_status text not null check (
    profile_status in ('pending_analysis', 'needs_review', 'approved', 'rejected', 'superseded')
  ),
  profile_version integer not null check (profile_version > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  supersedes_profile_id uuid references public.garment_geometry_profiles(id) on delete restrict,
  unique (item_id, profile_version),
  unique (item_id, source_image_sha256, coordinate_system_version, profile_version),
  check (profile_status <> 'approved' or (approved_by is not null and approved_at is not null)),
  check (profile_status <> 'approved' or (validation_result->>'valid')::boolean = true)
);

create unique index garment_geometry_profiles_one_approved_item_idx
  on public.garment_geometry_profiles (item_id)
  where profile_status = 'approved';

create index garment_geometry_profiles_exact_source_idx
  on public.garment_geometry_profiles (
    item_id, source_image_sha256, source_width, source_height,
    source_avatar_geometry_profile_id, source_coordinate_space_version,
    source_placement_signature, source_avatar_checksum, profile_version desc
  );

alter table public.garment_geometry_profiles enable row level security;
revoke all privileges on table public.garment_geometry_profiles from anon, authenticated;

commit;
