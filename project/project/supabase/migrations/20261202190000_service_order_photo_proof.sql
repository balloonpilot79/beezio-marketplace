alter table public.service_bookings
  add column scope_photos jsonb not null default '[]',
  add column completion_draft jsonb not null default '[]',
  add column address_verification text check (address_verification in ('gps', 'pending', 'staff'));

create or replace function public.service_booking_action(p_order_id uuid, p_actor uuid, p_action text, p_details jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  b public.service_bookings%rowtype;
  v_seller boolean;
  v_buyer boolean;
  v_may_answer boolean;
  v_start timestamptz;
  v_end timestamptz;
  v_slot uuid;
  v_distance numeric;
  v_issue text;
begin
  select * into b from public.service_bookings where order_id = p_order_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(b.seller_id::text, 683));
  perform 1 from public.orders o where o.id = p_order_id
    and lower(o.payment_status::text) in ('paid','completed')
    and nullif(o.provider_capture_id, '') is not null
    and coalesce(o.dispute_status::text, 'NONE') = 'NONE'
    and coalesce(lower(o.status::text), '') !~ '(refund|cancel|revers|fail|denied)'
    and not exists (select 1 from public.disputes d where d.order_id = o.id
      and (d.status in ('open','investigating','awaiting_response') or coalesce(d.refund_amount, 0) > 0))
  for update;
  if not found then return false; end if;
  select * into b from public.service_bookings where order_id = p_order_id for update;
  select starts_at, ends_at into v_start, v_end from public.service_slots where id = b.slot_id;
  v_seller := b.seller_id = p_actor or exists (
    select 1 from public.profiles p where p.id = b.seller_id and p.user_id = p_actor
  );

  v_buyer := b.buyer_user_id = p_actor;
  v_may_answer := case when b.change_proposal->>'requestedBy' = 'buyer' then v_seller else v_buyer end;

  if p_action = 'propose' and (v_seller or v_buyer) and b.status = 'scheduled' and b.before_photo is null
    and b.change_proposal is null
    and (p_details ? 'slotId' or p_details ? 'address') then
    if p_details ? 'slotId' and not exists (
      select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = (p_details->>'slotId')::uuid
    ) then return false; end if;
    update public.service_bookings set change_proposal = p_details || jsonb_build_object(
      'requestedBy',case when v_buyer then 'buyer' else 'provider' end) where order_id = p_order_id;
  elsif p_action = 'accept_change' and v_may_answer and b.change_proposal is not null
    and ((b.status = 'scheduled' and b.before_photo is null)
      or (b.status = 'review' and b.change_proposal->>'returnVisit' = 'true')) then
    v_slot := (b.change_proposal->>'slotId')::uuid;
    if v_slot is not null and not exists (
      select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = v_slot
    ) then return false; end if;
    if b.change_proposal->>'returnVisit' = 'true' then
      update public.service_bookings set status = 'scheduled', slot_id = v_slot, before_photo = null,
        after_photo = null, completion_draft = '[]', address_verification = null, issue = null, change_proposal = null,
        history = history || jsonb_build_array(jsonb_build_object('event','return_visit','at',clock_timestamp(),
          'previousSlot',b.slot_id,'before',b.before_photo,'after',b.after_photo,'draft',b.completion_draft,'issue',b.issue)) where order_id = p_order_id;
    else
      update public.service_bookings set slot_id = coalesce(v_slot, slot_id),
        service_address = coalesce(b.change_proposal->'address', service_address),
        scope_photos = case when b.change_proposal ? 'address' then '[]'::jsonb else scope_photos end,
        change_proposal = null,
        history = history || jsonb_build_array(jsonb_build_object('event','change_accepted','at',clock_timestamp(),
          'previousSlot',b.slot_id,'previousAddress',b.service_address,'scopePhotos',b.scope_photos)) where order_id = p_order_id;
    end if;
  elsif p_action = 'decline_change' and v_may_answer and b.change_proposal is not null then
    update public.service_bookings set change_proposal = null where order_id = p_order_id;
  elsif p_action = 'scope_photo' and v_buyer and b.status = 'scheduled'
    and b.before_photo is null and b.change_proposal is null
    and jsonb_array_length(b.scope_photos) < 8 and p_details ? 'path' then
    update public.service_bookings set scope_photos = scope_photos || jsonb_build_array(jsonb_build_object(
      'path', p_details->>'path', 'recordedAt', clock_timestamp())) where order_id = p_order_id;
  elsif p_action in ('before','completion_photo') and v_seller and b.status = 'scheduled'
    and b.change_proposal is null
    and clock_timestamp() >= v_start - interval '30 minutes'
    and p_details ? 'path' then
    if p_details ? 'position' and b.service_address ? 'position'
      and (p_details->'position'->>'accuracy')::numeric <= 100
      and (b.service_address->'position'->>'accuracy')::numeric <= 100 then
      v_distance := 6371000 * acos(least(1, greatest(-1,
        sin(radians((p_details->'position'->>'lat')::numeric)) *
        sin(radians((b.service_address->'position'->>'lat')::numeric)) +
        cos(radians((p_details->'position'->>'lat')::numeric)) *
        cos(radians((b.service_address->'position'->>'lat')::numeric)) *
        cos(radians((p_details->'position'->>'lng')::numeric - (b.service_address->'position'->>'lng')::numeric))
      )));
    end if;
    p_details := (p_details - 'position' - 'addressConfirmed') || jsonb_build_object('recordedAt', clock_timestamp(),
      'location', case when v_distance > 200 then 'mismatch' when v_distance is not null then 'match' else 'unverified' end);
    if p_action = 'before' and b.before_photo is null then
      update public.service_bookings set before_photo = p_details where order_id = p_order_id;
    elsif p_action = 'completion_photo' and b.before_photo is not null and b.after_photo is null
      and jsonb_array_length(b.completion_draft) < 8
      and nullif(p_details->>'digest', '') is not null
      and b.before_photo->>'digest' is distinct from p_details->>'digest'
      and not exists (select 1 from jsonb_array_elements(b.completion_draft) as photo
        where photo->>'digest' = p_details->>'digest') then
      update public.service_bookings set completion_draft = completion_draft || jsonb_build_array(p_details)
        where order_id = p_order_id;
    else return false; end if;
  elsif p_action = 'submit_proof' and v_seller and b.status = 'scheduled' and b.change_proposal is null
    and b.before_photo is not null and b.after_photo is null and jsonb_array_length(b.completion_draft) >= 2
    and p_details->'addressConfirmed' = 'true'::jsonb then
    if b.before_photo->>'location' = 'mismatch' or exists (
      select 1 from jsonb_array_elements(b.completion_draft) as photo where photo->>'location' = 'mismatch'
    ) then
      v_issue := 'Photo location requires staff review';
    elsif b.before_photo->>'location' is distinct from 'match' or exists (
      select 1 from jsonb_array_elements(b.completion_draft) as photo where photo->>'location' is distinct from 'match'
    ) then
      v_issue := 'Service address requires manual verification';
    end if;
    update public.service_bookings set after_photo = b.completion_draft, completion_draft = '[]',
      status = case when v_issue is null then 'awaiting_customer' else 'review' end,
      issue = v_issue, address_verification = case when v_issue is null then 'gps' else 'pending' end,
      history = history || jsonb_build_array(jsonb_build_object('event','provider_confirmed_address',
        'actor',p_actor,'at',clock_timestamp())) where order_id = p_order_id;
  elsif p_action = 'confirm' and b.buyer_user_id = p_actor and b.status = 'awaiting_customer'
    and b.before_photo is not null and b.after_photo is not null
    and b.address_verification is distinct from 'pending' then
    update public.service_bookings set status = 'completed', completed_at = clock_timestamp() where order_id = p_order_id;
  elsif p_action = 'report' and b.buyer_user_id = p_actor
    and b.status in ('scheduled','awaiting_customer','review','completed')
    and (p_details->>'issue' <> 'No-show' or clock_timestamp() >= v_end)
    and (p_details->>'issue' <> 'Job was never completed' or b.status = 'awaiting_customer') then
    update public.service_bookings set status = 'review', issue = concat_ws(': ', p_details->>'issue', nullif(p_details->>'notes','')) where order_id = p_order_id;
  elsif p_action = 'staff_resume' and b.status = 'review' then
    if (b.address_verification = 'pending' or b.issue = 'Photo location requires staff review')
      and p_details->'addressVerified' is distinct from 'true'::jsonb then return false; end if;
    update public.service_bookings set status = case when b.before_photo is not null and b.after_photo is not null
      then 'awaiting_customer' else 'scheduled' end, completed_at = null, issue = null, change_proposal = null,
      address_verification = case when b.address_verification = 'pending' then 'staff' else b.address_verification end,
      history = case when (b.address_verification = 'pending' or b.issue = 'Photo location requires staff review')
        then history || jsonb_build_array(jsonb_build_object('event','staff_verified_address','actor',p_actor,'at',clock_timestamp()))
        else history end where order_id = p_order_id;
  elsif p_action = 'staff_revisit' and b.status = 'review' and b.completed_at is null then
    v_slot := (p_details->>'slotId')::uuid;
    if not exists (select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = v_slot) then
      return false;
    end if;
    update public.service_bookings set change_proposal = jsonb_build_object('slotId',v_slot,'returnVisit',true)
      where order_id = p_order_id;
  else return false; end if;
  return true;
end;
$$;
