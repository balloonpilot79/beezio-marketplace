import {describe,it,expect} from 'vitest';
import {classifyFreeApi,freeApi} from './free-api';
describe('free hosting API boundary',()=>{
it('denies all payment and unknown endpoints even with a bearer token',async()=>{
 for(const endpoint of ['paypal-create-order','business-ad-checkout','paypal-webhook','payouts-run-batch','admin-user-moderation','signup-bootstrap','unknown']){
   expect(classifyFreeApi(endpoint,'POST','',true)).toBe('deny');
   expect((await freeApi(new Request('https://qa/functions/v1/beezio-free-api/'+endpoint,{method:'POST',headers:{authorization:'Bearer test'},body:'{}'}))).status).toBe(503);
 }
});
it('allows safe public reads and no anonymous merchant changes',()=>{
 expect(classifyFreeApi('public-store-get','GET','',false)).toBe('public');
 expect(classifyFreeApi('seller-add-product','POST','',false)).toBe('deny');
 expect(classifyFreeApi('seller-add-product','POST','',true)).toBe('account');
 expect(classifyFreeApi('business-engagement','POST','',false,'read')).toBe('public');
 expect(classifyFreeApi('directory-claims','POST','checkout',true)).toBe('deny');
 expect(classifyFreeApi('business-follows','POST','track',false)).toBe('deny');
 expect(classifyFreeApi('business-advertising-inquiries','GET','review',false)).toBe('deny');
 expect(classifyFreeApi('business-advertising-inquiries','GET','mine',true)).toBe('account');
 expect(classifyFreeApi('business-advertising-inquiries','POST','submit',true)).toBe('account');
 expect(classifyFreeApi('business-advertising-inquiries','POST','checkout',true)).toBe('deny');
 expect(classifyFreeApi('referral-account-summary','GET','',true)).toBe('account');
 expect(classifyFreeApi('referral-account-summary','GET','',false)).toBe('deny');
 expect(classifyFreeApi('referral-account-summary','POST','',true)).toBe('deny');
});
});
