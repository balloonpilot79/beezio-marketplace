-- Offline draft. Do not put in auto-applied migrations until reviewed.
-- This does not wire into checkout, lazy attribution, signup, or payouts.
begin;
create schema if not exists beezio_founding_private;
revoke all on schema beezio_founding_private from public, anon, authenticated;
create table beezio_founding_private.settings (
  singleton boolean primary key default true check (singleton),
  enrollment_open boolean not null default false,
  terms_version text,
  check (not enrollment_open or nullif(btrim(terms_version), '') is not null)
);
insert into beezio_founding_private.settings default values;
create table beezio_founding_private.enrollments (
  profile_id uuid primary key references public.profiles(id) on delete restrict,
  enrolled_at timestamptz not null default statement_timestamp(),
  terms_version text not null check (nullif(btrim(terms_version), '') is not null),
  source text not null check (source in ('explicit_opt_in', 'verified_legacy')),
  evidence_ref text,
  check (source <> 'verified_legacy' or nullif(btrim(evidence_ref), '') is not null)
);
alter table beezio_founding_private.settings enable row level security;
alter table beezio_founding_private.enrollments enable row level security;
revoke all on table beezio_founding_private.settings, beezio_founding_private.enrollments from public, anon, authenticated;

create function public.enroll_founding_referral(p_terms_version text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_profile uuid;
  v_open boolean;
  v_terms text;
  v_date timestamptz;
begin
  if v_user is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select p.id into strict v_profile from public.profiles p where p.user_id = v_user;
  -- Open/close writes serialize against this read. Enrollees are unique per profile.
  select s.enrollment_open, s.terms_version into strict v_open, v_terms
    from beezio_founding_private.settings s where s.singleton for share;
  select e.enrolled_at into v_date from beezio_founding_private.enrollments e where e.profile_id = v_profile;
  if found then return v_date; end if;
  if not v_open then raise exception 'Founding enrollment is closed' using errcode = '42501'; end if;
  if p_terms_version is distinct from v_terms then
    raise exception 'Review the current program terms' using errcode = '22023';
  end if;
  insert into beezio_founding_private.enrollments(profile_id, terms_version, source)
    values(v_profile, v_terms, 'explicit_opt_in') on conflict(profile_id) do nothing;
  select e.enrolled_at into strict v_date from beezio_founding_private.enrollments e where e.profile_id = v_profile;
  return v_date;
end;
$$;
revoke all on function public.enroll_founding_referral(text) from public, anon, authenticated;
grant execute on function public.enroll_founding_referral(text) to authenticated;
commit;
