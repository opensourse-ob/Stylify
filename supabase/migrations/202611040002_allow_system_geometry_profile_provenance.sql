begin;

alter table public.garment_geometry_profiles
  add column provenance_kind text not null default 'human'
  check (provenance_kind in ('human', 'system')),
  alter column created_by drop not null;

do $$
declare
  approval_constraint_name text;
begin
  select constraint_name
  into approval_constraint_name
  from information_schema.check_constraints
  where constraint_schema = 'public'
    and constraint_name in (
      select conname
      from pg_constraint
      where conrelid = 'public.garment_geometry_profiles'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) like '%approved_by IS NOT NULL%'
        and pg_get_constraintdef(oid) like '%approved_at IS NOT NULL%'
    );

  if approval_constraint_name is null then
    raise exception 'approved profile provenance constraint not found';
  end if;

  execute format(
    'alter table public.garment_geometry_profiles drop constraint %I',
    approval_constraint_name
  );
end $$;

alter table public.garment_geometry_profiles
  add constraint garment_geometry_profiles_provenance_check check (
    (provenance_kind = 'human' and created_by is not null)
    or (provenance_kind = 'system' and created_by is null and approved_by is null)
  ),
  add constraint garment_geometry_profiles_approval_provenance_check check (
    profile_status <> 'approved'
    or (
      approved_at is not null
      and (
        (provenance_kind = 'human' and approved_by is not null)
        or (provenance_kind = 'system' and approved_by is null)
      )
    )
  );

commit;
