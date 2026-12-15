import { parseRestaurantWindow } from '../../shared/restaurantWindow';
import { resolvePaidLocalOfferTax } from './_lib/salesTax';
import { sendTransactionalEmail } from './_lib/email';
import { dispatchOwnerAlerts } from './_lib/owner-alerts';
import type { Handler } from '@netlify/functions';
import { extractAuthHeader, getAuthedUser, requireAdmin } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { resolveOwnedProfileIdsForUser } from './_lib/owned-profiles';
import { json } from './_lib/http';
import { parseServiceAddress, parseServiceDetails, parseServicePosition, serviceUuid } from '../../shared/serviceBookings';
import { createHash, randomUUID } from 'node:crypto';

const bucket = 'service-booking-photos';
const productFields = 'id,seller_id,title,description,is_active,status,affiliate_enabled,service_details,restaurant_special,restaurant_window,pickup_zip,pickup_state';
const bookingFields = 'order_id,product_id,seller_id,buyer_user_id,slot_id,service_address,offer_snapshot,status,before_photo,after_photo,scope_photos,completion_draft,address_verification,change_proposal,issue,completed_at,service_slots(id,starts_at,ends_at)';
const reply = (status: number, body: unknown) => json(status, body, { 'Cache-Control': 'private, no-store' });
const verify = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const handler: Handler = async event => {
  if (!['GET', 'POST'].includes(event.httpMethod)) return reply(405, { error: 'Method not allowed.' });
  const header = extractAuthHeader(event);
  if (!header) return reply(401, { error: 'Sign in to view service bookings.' });
  try {
    const { user } = await getAuthedUser(header);
    if (!user) return reply(401, { error: 'Sign in to view service bookings.' });
    const db = createSupabaseAdmin();
    const mode = event.queryStringParameters?.mode || 'booking';
    const orderId = event.queryStringParameters?.order;
    let body: any = {};
    if (event.httpMethod === 'POST') {
      try { body = JSON.parse(event.body || '{}'); }
      catch { return reply(400, { error: 'Invalid request.' }); }
    }
    const owners = await resolveOwnedProfileIdsForUser({ supabaseAdmin: db, user });
    let staff = false;
    if (mode === 'staff' || body.action === 'staff_resume' || body.action === 'staff_revisit' || (orderId && event.httpMethod === 'GET')) {
      try { await requireAdmin(event); staff = true; } catch { /* Participants do not need staff access. */ }
    }

    if (mode === 'manage' || mode === 'staff') {
      if (mode === 'staff' && !staff) return reply(403, { error: 'Staff access required.' });
      if (event.httpMethod === 'GET') {
        const products = db.from('products').select(productFields).or('status.is.null,status.neq.archived');
        const offersPromise = mode === 'staff'
          ? products.or('service_details.not.is.null,restaurant_special.eq.true').order('is_active').limit(100)
          : products.not('service_details', 'is', null).in('seller_id', owners);
        const bookings = db.from('service_bookings').select('order_id,status,offer_snapshot,service_slots(starts_at,ends_at)')
          .not('status', 'in', '(held,capturing,cancelled)').order('created_at', { ascending: false }).limit(100);
        const bookingsPromise = mode === 'staff' ? bookings.eq('status', 'review') : bookings.in('seller_id', owners);
        const [offers, jobs, slots] = await Promise.all([
          offersPromise, bookingsPromise,
          mode === 'staff' ? Promise.resolve({ data: [], error: null }) :
            db.from('service_slots').select('id,seller_id,starts_at,ends_at,active')
              .in('seller_id', owners).gte('ends_at', new Date().toISOString()).order('starts_at').limit(100),
        ]);
        verify(offers.error); verify(jobs.error); verify(slots.error);
        return reply(200, { offers: offers.data, bookings: jobs.data, slots: slots.data });
      }
      if (!serviceUuid(body.productId)) return reply(400, { error: 'Choose a service listing.' });
      const { data: product, error: productError } = await db.from('products').select(productFields)
        .eq('id', body.productId).maybeSingle();
      verify(productError);
      if (!product || product.status === 'archived' || (!product.service_details && !(staff && product.restaurant_special)) || (!staff && !owners.includes(product.seller_id))) return reply(404, { error: 'Service listing unavailable.' });
      if (staff && body.action === 'suspend') {
        const { data, error } = await db.rpc(product.restaurant_special ? 'review_restaurant_offer' : 'review_service_offer', {
          p_product_id: product.id, p_staff_id: user.id, ...(product.restaurant_special ? {} : { p_details: product.service_details }), p_approve: false,
        });
        verify(error);
        return data === true ? reply(200, { ok: true }) : reply(409, { error: 'The listing changed. Reload it before reviewing.' });
      }
      if (staff && body.action === 'approve') {
        if (body.businessVerified !== true) return reply(400, { error: 'Confirm the business representative and phone before approving.' });
        const details = parseServiceDetails(product.service_details);
        if (!product.restaurant_special && !details) return reply(409, { error: 'The service pricing, terms, or coverage needs correction.' });
        const mealWindow = parseRestaurantWindow(product.restaurant_window);
        if (product.restaurant_special && (!mealWindow || Date.parse(mealWindow.endsAt) <= Date.now())) {
          return reply(409, { error: 'Set a current redemption window and meal limit before approving.' });
        }
        if (product.restaurant_special && (!product.description?.trim() || !product.pickup_zip || !product.pickup_state)) {
          return reply(409, { error: 'Add the meal details, redemption terms, and restaurant location before approving.' });
        }
        const taxForZip = (state: string, zip: string, snowRemoval = false) => resolvePaidLocalOfferTax({
          state, zip, snowRemoval, configuredRatesJson: process.env.PAYMENT_TAX_RATES_JSON,
        });
        if (product.restaurant_special ? !taxForZip(product.pickup_state, product.pickup_zip) :
          details?.zipCodes.some(zip => !taxForZip('IA', zip, details.kind === 'snow_removal'))) {
          return reply(409, { error: 'Paid checkout is not configured for one of this offer’s ZIP codes.' });
        }
        const { data: sellerProfile, error } = await db.from('profiles').select('id,user_id')
          .or(`id.eq.${product.seller_id},user_id.eq.${product.seller_id}`).limit(1).maybeSingle();
        verify(error);
        const sellerUser = await db.auth.admin.getUserById(sellerProfile?.user_id || product.seller_id);
        if (!sellerUser.data.user?.email_confirmed_at) return reply(409, { error: 'The provider’s email is unverified.' });
        const { data: payee, error: payeeError } = await db.from('paypal_accounts').select('user_id')
          .in('user_id', [...new Set([product.seller_id, sellerProfile?.id, sellerProfile?.user_id].filter(Boolean))])
          .eq('role', 'SELLER').eq('is_verified', true).limit(1).maybeSingle();
        verify(payeeError);
        if (!payee) return reply(409, { error: 'Verify the provider’s seller payout account before publishing.' });
        const { data, error: publishError } = await db.rpc(product.restaurant_special ? 'review_restaurant_offer' : 'review_service_offer', {
          p_product_id: product.id, p_staff_id: user.id, ...(product.restaurant_special ? {} : { p_details: product.service_details }), p_approve: true,
        });
        verify(publishError);
        return data === true ? reply(200, { ok: true }) : reply(409, { error: 'The listing changed. Reload it before reviewing.' });
      }
      if (mode !== 'manage') return reply(400, { error: 'Unknown service action.' });
      if (body.action === 'add_slot') {
        const requested = Array.isArray(body.slots) ? body.slots : [body];
        if (!requested.length || requested.length > 12) return reply(400, { error: 'Enter between 1 and 12 appointment times.' });
        const slots: Array<{ seller_id: string; starts_at: string; ends_at: string }> = [];
        for (const item of requested) {
          const start = typeof item?.startsAt === 'string' ? Date.parse(item.startsAt) : NaN;
          const end = typeof item?.endsAt === 'string' ? Date.parse(item.endsAt) : NaN;
          if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.now() ||
              end <= start || end - start > 12 * 60 * 60 * 1000) {
            return reply(400, { error: 'Enter future appointments with an end time within 12 hours of the start.' });
          }
          slots.push({ seller_id: product.seller_id, starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() });
        }
        const { data, error } = await db.from('service_slots')
          .upsert(slots, { onConflict: 'seller_id,starts_at', ignoreDuplicates: true }).select('id');
        verify(error);
        if (!data?.length) return reply(409, { error: 'Those times already exist. Choose a different start time.' });
        return reply(200, { ok: true });
      }
      if (body.action === 'close_slot' && serviceUuid(body.slotId)) {
        const { error } = await db.from('service_slots').update({ active: false })
          .eq('id', body.slotId).eq('seller_id', product.seller_id);
        verify(error);
        return reply(200, { ok: true });
      }
      return reply(400, { error: 'Unknown service action.' });
    }

    if (!serviceUuid(orderId)) return reply(400, { error: 'A service order is required.' });
    const { data: booking, error: bookingError } = await db.from('service_bookings')
      .select(bookingFields).eq('order_id', orderId).maybeSingle();
    verify(bookingError);
    const buyer = booking?.buyer_user_id === user.id;
    const seller = booking && owners.includes(booking.seller_id);
    if (!booking || (!buyer && !seller && !staff) || ['held', 'capturing', 'cancelled'].includes(booking.status)) {
      return reply(404, { error: 'Service booking unavailable.' });
    }
    if (event.httpMethod === 'GET') {
      const signedPhoto = async (photo: any) => {
        if (!photo?.path) return null;
        const { data, error } = await db.storage.from(bucket).createSignedUrl(photo.path, 120);
        verify(error);
        return { url: data?.signedUrl, recordedAt: photo.recordedAt, location: photo.location };
      };
      const signPhotos = (photos: unknown[]) => Promise.all(photos.map(signedPhoto));
      const afterRecords = Array.isArray(booking.after_photo) ? booking.after_photo :
        booking.after_photo ? [booking.after_photo] : [];
      const [before, after, scope, draft, times] = await Promise.all([
        signedPhoto(booking.before_photo), signPhotos(afterRecords), signPhotos(booking.scope_photos),
        signPhotos(seller || staff ? booking.completion_draft : []),
        seller || buyer || staff ? db.rpc('available_service_provider_slots', { p_seller_id: booking.seller_id })
          : Promise.resolve({ data: [], error: null }),
      ]);
      verify(times.error);
      const { seller_id, buyer_user_id, before_photo, after_photo, scope_photos, completion_draft, ...visible } = booking;
      const { position, ...address } = visible.service_address;
      const proposedAddress = visible.change_proposal?.address;
      const { position: proposedPosition, ...displayProposedAddress } = proposedAddress || {};
      const { amountCents, sellerCents, commissionCents, funding, ...publicOffer } = visible.offer_snapshot;
      const proposedSlot = visible.change_proposal?.slotId;
      let proposedTime = null;
      if (serviceUuid(proposedSlot)) {
        const { data, error } = await db.from('service_slots').select('id,starts_at,ends_at').eq('id', proposedSlot).maybeSingle();
        verify(error);
        proposedTime = data;
      }
      return reply(200, { booking: { ...visible, service_address: address, before_photo: before, after_photo: after[0] ?? null,
        completion_photos: after, scope_photos: scope, completion_draft: draft,
        offer_snapshot: publicOffer, proposedTime, change_proposal: visible.change_proposal ?
          { slotId: proposedSlot, requestedBy: visible.change_proposal.requestedBy || 'provider', returnVisit: Boolean(visible.change_proposal.returnVisit), address: proposedAddress ? displayProposedAddress : undefined } : null }, buyer, seller, staff, slots: times.data });
    }

    const action = body.action;
    const staffAction = action === 'staff_resume' || action === 'staff_revisit';
    if (staffAction && !staff) return reply(403, { error: 'Staff access required.' });
    if (!['before','completion_photo','scope_photo','submit_proof','propose','accept_change','decline_change','confirm','report','staff_resume','staff_revisit'].includes(action)) {
      return reply(400, { error: 'Unknown booking action.' });
    }
    let details: Record<string, unknown> = {};
    let uploaded: string | null = null;
    if (action === 'before' || action === 'completion_photo' || action === 'scope_photo') {
      const scope = action === 'scope_photo';
      if (!(scope ? buyer : seller) || booking.status !== 'scheduled') {
        return reply(403, { error: 'Photo uploads are unavailable for this order.' });
      }
      const file = typeof body.image === 'string' && body.image.length <= 4194304 &&
        /^[a-z0-9+/]+={0,2}$/i.test(body.image) ? Buffer.from(body.image, 'base64') : null;
      const mime = file && imageType(file);
      if (!file || !mime || file.length > 3145728) return reply(400, { error: 'Upload a JPEG, PNG, or WebP photo under 3 MB.' });
      const digest = createHash('sha256').update(file).digest('hex');
      if (action === 'completion_photo' && (booking.before_photo?.digest === digest ||
        booking.completion_draft.some((photo: { digest: string }) => photo.digest === digest))) {
        return reply(409, { error: 'Take a different completion photo to show another view of the finished work.' });
      }
      const path = `${orderId}/${randomUUID()}`;
      const { error } = await db.storage.from(bucket).upload(path, file, { contentType: mime, upsert: false });
      verify(error);
      uploaded = path;
      details = { path, digest, position: scope ? undefined : parseServicePosition(body.position) };
    } else if (action === 'submit_proof') {
      if (!seller || body.addressConfirmed !== true) return reply(400, { error: 'Confirm the service address before submitting.' });
      details = { addressConfirmed: true };
    } else if (action === 'staff_resume') {
      details = { addressVerified: body.addressVerified === true };
    } else if (action === 'propose' || action === 'staff_revisit') {
      if (serviceUuid(body.slotId)) details.slotId = body.slotId;
      if (body.address) {
        const address = parseServiceAddress(body.address);
        if (!address || address.state !== 'IA' || !booking.offer_snapshot.zipCodes.includes(address.zip)) return reply(400, { error: 'Enter a complete address in the service area.' });
        details.address = address;
      }
    } else if (action === 'report') {
      if (!['No-show','Job was never completed','Incomplete work','Wrong address','Other issue'].includes(body.issue)) return reply(400, { error: 'Select a service issue.' });
      details = { issue: body.issue, notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 800) : '' };
    }
    const { data: changed, error: actionError } = await db.rpc('service_booking_action', {
      p_order_id: orderId, p_actor: user.id, p_action: action, p_details: details,
    });
    if (changed !== true || actionError) {
      if (uploaded && !actionError) await db.storage.from(bucket).remove([uploaded]);
      verify(actionError);
      return reply(409, { error: 'This action is unavailable for the current booking. Refresh the order and confirm timing and status.' });
    }
    if (action === 'submit_proof' || action === 'propose' || action === 'staff_revisit') {
      const subject = action === 'submit_proof' ? 'Beezio service photos are ready' :
        action === 'propose' ? 'Review a change to your Beezio appointment' : 'Review a proposed Beezio return visit';
      try {
        let recipient = booking.buyer_user_id;
        if (action === 'propose' && buyer) {
          const { data: sellerProfile } = await db.from('profiles').select('user_id').eq('id', booking.seller_id).maybeSingle();
          recipient = sellerProfile?.user_id || booking.seller_id;
        }
        const { data } = await db.auth.admin.getUserById(recipient);
        if (data.user?.email) await sendTransactionalEmail({ to: data.user.email, subject,
          html: '<p>Sign in to view the latest update on your service order.</p><p><a href="https://beezio.co/orders/service/' +
            orderId + '">View your service order</a></p>',
          timeoutMs: 3500,
        });
      } catch { /* The update remains available in the buyer's order. */ }
    }
    if (action === 'report' || action === 'submit_proof') {
      try { await dispatchOwnerAlerts(db); } catch { /* The stored alert can retry later. */ }
    }
    return reply(200, { ok: true });
  } catch (error) {
    console.error('[service-bookings]', error instanceof Error ? error.message : 'request failed');
    return reply(503, { error: 'Service bookings are temporarily unavailable.' });
  }
};
