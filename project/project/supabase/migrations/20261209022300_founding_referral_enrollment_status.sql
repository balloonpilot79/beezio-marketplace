-- Private release candidate. This read-only endpoint doesn't open enrollment.
begin;
create function public.founding_referral_enrollment_status()
returns table(enrollment_open boolean, terms_version text, enrolled_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.enrollment_open, s.terms_version, e.enrolled_at
  from public.profiles p
  cross join beezio_founding_private.settings s
  left join beezio_founding_private.enrollments e on e.profile_id = p.id
  where s.singleton and p.user_id = auth.uid()
    and not coalesce(auth.jwt()->>'is_anonymous' = 'true', false)
$$;
revoke all on function public.founding_referral_enrollment_status() from public, anon, authenticated;
grant execute on function public.founding_referral_enrollment_status() to authenticated;
commit;
