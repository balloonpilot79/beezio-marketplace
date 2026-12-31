import {describe,it,expect} from 'vitest';
import {verifyTriggeredFreeSignup} from './freeHostingSignup';
function fixture({uid='one',profile='one',store=true,roles=['seller'],confirmed=true}={}){
 const result:Record<string,unknown>={profile_directory:{id:profile,user_id:uid,role:'seller',primary_role:'seller'},user_roles:roles.map(role=>({role})),store_settings:store?{seller_id:profile,subdomain:'real-store'}:null};
 const calls:string[]=[];
 const client={auth:{getUser:async()=>({data:{user:{id:uid,email:'a@example.com',email_confirmed_at:confirmed?'2026-12-30':undefined}},error:null})},from:(table:string)=>{calls.push(table);const chain:any={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data:result[table],error:null}),then:(resolve:any)=>resolve({data:result[table],error:null})};return chain}};
 return {client,calls};
}
describe('verify free store after actual auth confirmation without server credential',()=>{
 it('accepts verified self-profile, granted role and provisioned store',async()=>{const {client,calls}=fixture();expect(await verifyTriggeredFreeSignup(client,'one','a@example.com')).toMatchObject({role:'seller'});expect(calls).toEqual(['profile_directory','user_roles','store_settings'])});
 it('rejects identity mismatch, unverified session and missing store',async()=>{for(const f of [fixture({uid:'other'}),fixture({confirmed:false}),fixture({store:false})])await expect(verifyTriggeredFreeSignup(f.client,'one','a@example.com')).rejects.toThrow()});
 it('requires stored role grant instead of metadata',async()=>{const {client}=fixture({roles:['buyer']});expect(await verifyTriggeredFreeSignup(client,'one','a@example.com')).toMatchObject({role:'buyer'});});
});
