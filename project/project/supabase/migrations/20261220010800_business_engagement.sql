-- Public aggregate reactions only. This does not read or write entries, prizes or draws.
create table public.business_engagement (
  scope text not null,
  business text not null,
  member uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('like','share')),
  primary key (business, scope, kind, member)
);
alter table public.business_engagement enable row level security;
revoke all on public.business_engagement from public, anon, authenticated;

-- Look up a claimed map listing's storefront so both surfaces use the same key.
create function public.business_engagement_scope(p_keys text[])
returns table (input text,business text,aliases text[],scope text)
language sql stable set search_path='' as $$
  with targets as (
    select distinct k as input,
      coalesce('store:' || nullif(s.subdomain,''),'store:' || nullif(bs.subdomain,''),k) as business
    from unnest(p_keys) as k
    left join public.directory_crm_businesses d
      on d.source_id=split_part(k,':',2) and k=d.market || ':' || d.source_id
    left join public.store_settings s on s.id=d.store_id
    left join public.b2b_businesses b on k='profile:' || b.owner_user_id::text
    left join public.store_settings bs on bs.seller_id=public.following_profile(b.owner_user_id)
    where k ~ '^((profile|directory):[0-9a-f-]{36}|store:[a-z0-9][a-z0-9-]{0,100}|[a-z0-9-]{3,100}:(node|way|relation)-[0-9]{1,20})$'
  )
  select t.input,t.business,array[t.business]||coalesce(mapped.aliases,array[]::text[]),
    coalesce('local:' || lc.claim_id::text,'national:' || extract(epoch from n.starts_at)::text,'general')
  from targets t
  left join lateral (
    select array_agg(alias) as aliases from (
      select d.market || ':' || d.source_id as alias
      from public.store_settings s join public.directory_crm_businesses d on d.store_id=s.id
      where t.business like 'store:%' and s.subdomain=split_part(t.business,':',2)
      union all
      select 'profile:' || b.owner_user_id::text
      from public.store_settings s
      join public.profiles p on p.id=s.seller_id
      join public.b2b_businesses b on b.owner_user_id=p.user_id
      where t.business like 'store:%' and s.subdomain=split_part(t.business,':',2)
    ) a
  ) mapped on true
  left join lateral (
    select c.claim_id
    from public.business_giveaway_claims g join public.business_giveaway_campaigns c on c.claim_id=g.id
    where t.business like 'store:%' and g.store_slug=split_part(t.business,':',2) and c.starts_at<=now() and c.ends_at>now()
    order by c.starts_at desc,c.claim_id limit 1
  ) lc on true
  left join public.beezio_giveaway_campaign n
    on n.id='discover-local' and n.state='scheduled' and n.starts_at<=now() and n.ends_at>now();
$$;

create function public.business_engagement_counts(p_keys text[],p_member uuid default null)
returns table (key text,likes integer,shares integer,liked boolean)
language sql stable security definer set search_path='' as $$
  select s.input,count(distinct e.member) filter (where e.kind='like')::integer,
    count(distinct e.member) filter (where e.kind='share')::integer,
    coalesce(bool_or(e.kind='like' and e.member=p_member),false)
  from public.business_engagement_scope(case when cardinality(p_keys)<=60 then p_keys else array[]::text[] end) s
  left join public.business_engagement e on e.business=any(s.aliases) and e.scope='lifetime'
  group by s.input;
$$;

create function public.business_engagement_save(p_key text,p_member uuid,p_action text)
returns table (key text,likes integer,shares integer,liked boolean)
language plpgsql security definer set search_path='' as $$
declare target record;
begin
  if p_member is null or p_action not in ('like','unlike','share') then return; end if;
  select * into target from public.business_engagement_scope(array[p_key]);
  if not found then return; end if;
  if p_action='unlike' then
    delete from public.business_engagement e
      where e.business=any(target.aliases) and e.scope in ('lifetime',target.scope) and e.member=p_member and e.kind='like';
  else
    insert into public.business_engagement(business,scope,member,kind)
    values(target.business,'lifetime',p_member,p_action),
          (target.business,target.scope,p_member,p_action) on conflict do nothing;
  end if;
  return query select * from public.business_engagement_counts(array[p_key],p_member);
end;
$$;
-- Preserve existing verified business-share history without seeding giveaway scores.
insert into public.business_engagement(business,scope,member,kind)
select distinct a.target_id,'lifetime',a.user_id,'share'
from public.beezio_local_share_activity a
where a.target_id ~ '^(store:[a-z0-9][a-z0-9-]{0,100}|[a-z0-9-]{3,100}:(node|way|relation)-[0-9]{1,20})$'
on conflict do nothing;

-- Separate internal aggregates: a member taking both actions is still one supporter.
create function public.business_engagement_round_counts(p_scope text,p_keys text[])
returns table (key text,likes integer,shares integer,supporters integer)
language sql stable security definer set search_path='' as $$
  select s.input,count(distinct e.member) filter (where e.kind='like')::integer,
    count(distinct e.member) filter (where e.kind='share')::integer,
    count(distinct e.member)::integer
  from public.business_engagement_scope(case when cardinality(p_keys)<=60 then p_keys else array[]::text[] end) s
  left join public.business_engagement e on e.business=any(s.aliases) and e.scope=p_scope
    and p_scope ~ '^(local:[0-9a-f-]{36}|national:[0-9]+([.][0-9]+)?)$'
  group by s.input;
$$;

revoke all on function public.business_engagement_scope(text[]),
  public.business_engagement_round_counts(text,text[]),
  public.business_engagement_counts(text[],uuid),public.business_engagement_save(text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.business_engagement_round_counts(text,text[]),public.business_engagement_counts(text[],uuid),
  public.business_engagement_save(text,uuid,text) to service_role;
create index directory_crm_business_engagement_store_idx on public.directory_crm_businesses(store_id);
create index business_giveaway_claims_store_slug_idx on public.business_giveaway_claims(store_slug);
