import {createClient} from '@supabase/supabase-js';
import {describe,it,expect,vi} from 'vitest';
import {createPreviewSupabaseFetch,previewSupabaseOptions} from './previewSupabase';
import {eventFields,promotionFields} from '../../shared/publicBusinessActivity';
import {PROMOTION_FIELDS} from '../utils/promotionKit';
const project='https://jzciypbdqkuwrepbfipx.supabase.co',key='fixture-public-anon';
const id='00000000-0000-0000-0000-000000000001';
const now='2026-12-31T20:00:00Z';
function fixture(){
 const provider=vi.fn(async(_input:RequestInfo|URL,_init?:RequestInit)=>Response.json([]));
 const client=createClient(project,key,previewSupabaseOptions(project,key,provider));
 return {client,provider};
}
describe('actual preview SDK public reader',()=>{
 it('does not persist, restore, refresh or accept URL sessions; refuses auth, mutation and RPC before provider',async()=>{
  const {client,provider}=fixture();const options=previewSupabaseOptions(project,key,provider);
  expect(options.auth).toMatchObject({persistSession:false,autoRefreshToken:false,detectSessionInUrl:false});
  expect((await client.auth.getSession()).data.session).toBeNull();
  expect((await client.auth.signInWithPassword({email:'example@example.test',password:'not-real'})).error).toBeTruthy();
  expect((await client.rpc('public_sourced_town_listings',{town_name:'Ottumwa',state_code:'IA'})).error).toBeTruthy();
  expect((await client.from('business_events').insert({id})).error).toBeTruthy();
  expect((await client.from('profiles').select('id,email')).error).toBeTruthy();
  expect((await client.from('storefronts').select('owner_id').eq('slug','christiansicecream').eq('is_active',true).maybeSingle()).error).toBeTruthy();
  expect((await client.from('store_settings').select('seller_id').in('subdomain',['christiansicecream']).maybeSingle()).error).toBeTruthy();
  expect((await client.from('affiliate_store_settings').select('affiliate_id').in('subdomain',['christiansicecream']).maybeSingle()).error).toBeTruthy();
  expect((await client.from('profile_directory').select('id').eq('subdomain','christiansicecream').maybeSingle()).error).toBeTruthy();
  expect((await client.from('business_menu_items').select('*').eq('published',true).eq('owner_user_id',id)).error).toBeTruthy();
  expect(provider).not.toHaveBeenCalled();
 });
 it('permits only actual shopper SDK projections and publication filters using anonymous credential',async()=>{
  const {client,provider}=fixture();
  expect((await client.from('public_directory_promotions').select(promotionFields+',placement,directory_spotlight_eligible')
    .in('placement',['daily_deal','featured']).eq('cancelled',false).lte('starts_at',now).gt('ends_at',now).eq('state','IA').ilike('city','Ottumwa').order('starts_at',{ascending:false}).limit(500)).error).toBeNull();
  expect((await client.from('business_events').select(eventFields).eq('status','published').gt('ends_at',now).eq('state','IA').limit(500)).error).toBeNull();
  expect((await client.from('business_menu_items').select('id,name,category,description,price_cents,published,image_url').eq('owner_user_id',id).eq('published',true).order('category').order('name')).error).toBeNull();
  expect((await client.from('public_directory_town_homepage_media').select('photo_url,photo_alt,featured_business_owner_id').eq('state','IA').eq('city_key','ottumwa')).error).toBeNull();
  expect((await client.from('buyer_products').select(PROMOTION_FIELDS).in('id',[id])).error).toBeNull();
  expect(provider).toHaveBeenCalledTimes(5);
  for(const [,options] of provider.mock.calls){
   const h=new Headers(options?.headers);expect(h.get('authorization')).toBe('Bearer '+key);
   expect(h.get('apikey')).toBe(key);expect(options?.method).toBe('GET');expect(options?.credentials).toBe('omit');expect(options?.redirect).toBe('error');
  }
 });
 it('rejects nonpublic fields, missing visibility, other bearer/host and private storage; known directory JSON allowed',async()=>{
  const provider=vi.fn(async()=>Response.json([]));const f=createPreviewSupabaseFetch(project,key,provider);
  const permitted=project+'/rest/v1/business_menu_items?select=id,name&published=eq.true&owner_user_id=eq.'+id;
  for(const [url,init] of [
   [permitted,{headers:{Authorization:'Bearer real-account'}}],
   [permitted,{headers:{apikey:'other-key'}}],
   [permitted,{headers:{Cookie:'session=fixture'}}],
   [permitted,{headers:{'accept-profile':'private'}}],
   [permitted.replace('id,name','id,owner_email'),{}],
   [permitted.replace('published=eq.true&',''),{}],
   [permitted+'&select=*',{}],
   [permitted.replace(project,'https://example.test'),{}],
   [project+'/auth/v1/user',{}],
   [project+'/rest/v1/rpc/classified_search',{}],
   [project+'/storage/v1/object/authenticated/directory-source/raw.json',{}],
  ] as [string,RequestInit][]){
   expect((await f(url,init)).status).toBe(403);
  }
  expect(provider).not.toHaveBeenCalled();
  expect((await f(project+'/storage/v1/object/public/directory-public/v1/ottumwa-ia/manifest.json',{method:'HEAD'})).status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(1);
 });
});
