import type { Handler } from '@netlify/functions';
import { randomUUID } from 'node:crypto';
import { businessGiveawayClaimOpen, businessGiveawayFields, businessGiveawayMaxImage } from '../../shared/businessGiveawayClaim';
import { assertEmailVerified, requireAdmin, requireSellerOrAdmin } from './_lib/auth';
import { reply, unwrap } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

const bucketName = 'business-giveaway-artwork';
const fields = 'id,business_name,store_slug,city,state,prize_cents,requested_end,claimed_at';
const messages: Record<string, [number,string]> = {
  already:[409,'You already claimed a free promotion for this business.'],
  profile:[409,'Publish your free business page before claiming a spot.'],
  closed:[410,'Free claims closed January 31.'],
  invalid:[400,'Check your gift card details and proposed end date.'],
};

export function readGiveawayArtwork(value: unknown) {
  if (typeof value !== 'string' || value.length > Math.ceil(businessGiveawayMaxImage / 3)*4
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) return null;
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length < 16 || bytes.length > businessGiveawayMaxImage) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return {bytes,mime:'image/jpeg',ext:'jpg'};
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return {bytes,mime:'image/png',ext:'png'};
  if (bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') return {bytes,mime:'image/webp',ext:'webp'};
  return null;
}

export const handler: Handler = async event => {
  if (!['GET','POST'].includes(event.httpMethod)) return reply(405, {error:'Method not allowed.'});
  try {
    if (event.httpMethod === 'GET' && event.queryStringParameters?.view === 'review') {
      await requireAdmin(event);
      const raw = event.queryStringParameters?.page || '1';
      if (!/^\d{1,6}$/.test(raw) || Number(raw)<1) return reply(400,{error:'Invalid page.'});
      const first = (Number(raw)-1)*20;
      const db = createSupabaseAdmin();
      const rows = await unwrap(db.from('business_giveaway_claims').select(fields+',image_path')
        .order('claimed_at',{ascending:false}).order('id',{ascending:false}).range(first,first+20));
      const claims = await Promise.all((rows || []).slice(0,20).map(async ({image_path,...row}) => ({
        ...row, artwork: (await db.storage.from(bucketName).createSignedUrl(image_path,300)).data?.signedUrl || null,
      })));
      return reply(200,{claims,more:(rows?.length||0)>20});
    }

    const { userId } = await requireSellerOrAdmin(event);
    const db = createSupabaseAdmin();
    const owner = await unwrap(db.rpc('following_profile',{owner:userId}));
    if (!owner) return reply(409,{error:'Your business account is still being set up.'});
    if (event.httpMethod === 'GET') {
      const claim = await unwrap(db.from('business_giveaway_claims').select(fields).eq('seller_id',owner).maybeSingle());
      const campaign = claim && process.env.BEEZIO_BUSINESS_GIVEAWAY_PUBLIC_ENABLED==='true'
        ? await unwrap(db.from('business_giveaway_campaigns').select('claim_id').eq('claim_id',claim.id).maybeSingle()) : null;
      return reply(200,{claim,live:!!campaign,open:businessGiveawayClaimOpen()});
    }
    if (!businessGiveawayClaimOpen()) return reply(410,{error:messages.closed[1]});
    const {data,error} = await db.auth.admin.getUserById(userId);
    if (error || !data.user) return reply(401,{error:'Sign in again to claim a giveaway.'});
    assertEmailVerified(data.user);
    if (!event.body || event.isBase64Encoded || event.body.length > 1400000) return reply(400,{error:'Upload an image up to 1 MB.'});
    let body: Record<string,unknown>;
    try {
      body = JSON.parse(event.body);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    } catch { return reply(400,{error:'Invalid request.'}); }
    const today = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format();
    const gift = businessGiveawayFields(body,today);
    if (!gift) return reply(400,{error:'Enter a gift card amount of $25 or more, a future end date, and confirm the image has no gift card codes.'});
    const image = readGiveawayArtwork(body.artwork);
    if (!image) return reply(400,{error:'Choose a JPG, PNG or WebP image up to 1 MB.'});
    const existing = await unwrap(db.from('business_giveaway_claims').select('id').eq('seller_id',owner).maybeSingle());
    if (existing) return reply(409,{error:messages.already[1]});
    const file = owner+'/'+randomUUID()+'.'+image.ext;
    const bucket = db.storage.from(bucketName);
    await unwrap(bucket.upload(file,image.bytes,{contentType:image.mime,upsert:false}));
    const result = await db.rpc('claim_business_giveaway',{owner_id:owner,gift_cents:gift.cents,gift_end:gift.endDate,artwork:file});
    // If the database response is ambiguous, retain the image so a successfully
    // claimed row never points to deleted artwork.
    if (result.error) throw result.error;
    if (result.data !== 'claimed') {
      await bucket.remove([file]);
      const [status,error] = messages[String(result.data)] || [500,'Could not reserve the spot. Try again.'];
      return reply(status,{error});
    }
    return reply(201,{claimed:true});
  } catch (error) {
    const reason = error as {statusCode?:number;code?:string};
    const status = reason.statusCode || 500;
    return reply(status,{error:status===401?'Sign in to your Beezio business account.':reason.code==='EMAIL_NOT_VERIFIED'?'Confirm your business email before claiming a spot.':status===403?'A business account or authorized admin is required.':'Could not load or save the giveaway. Try again.'});
  }
};
