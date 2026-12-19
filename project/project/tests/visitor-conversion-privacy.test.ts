import {afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {safeSignupDraft,clearLegacySignupPassword,SIGNUP_DRAFT_KEY} from '../src/utils/signupDraft';
import {trackVisitorAction} from '../src/lib/visitorConversionAnalytics';
afterEach(()=>vi.unstubAllGlobals());
describe('conversion measurement without secret or private signup fields',()=>{
 it('keeps campaign attribution but strips email, auth tokens, next and hashes before GA config or page view',()=>{
  const html=readFileSync('index.html','utf8');
  const script=html.match(/<script>\s*window\.dataLayer[\s\S]*?<\/script>/)![0].replace(/^<script>|<\/script>$/g,'');
  const ctx:any={URL,URLSearchParams,location:{origin:'https://beezio.co',href:'https://beezio.co/auth/verify?email=private%40example.test&token_hash=secret&utm_source=facebook&ref=ABC-123&next=%2Fbusiness%3Femail%3Dprivate%40example.test#access_token=secret'},document:{title:'Verify email',referrer:'https://other.example/page?email=private@example.test#token'},history:{pushState(){},replaceState(){}},window:{addEventListener(){}},setTimeout(fn:Function){fn()}};
  Object.defineProperty(ctx,'dataLayer',{get:()=>ctx.window.dataLayer});
  vm.runInNewContext(script,ctx);
  const sent=JSON.stringify(ctx.window.dataLayer.map((args:any)=>Array.from(args)));
  expect(sent).toContain('utm_source=facebook');
  expect(sent).toContain('ref=ABC-123');
  expect(sent).toContain('https://other.example/page');
  expect(sent).not.toMatch(/private|token_hash|access_token|secret|next=/);
  ctx.location.href='https://beezio.co/directory/fl/daytona-beach?utm_campaign=summer&email=private@example.test';
  ctx.history.pushState();
  const next=JSON.stringify(ctx.window.dataLayer.map((args:any)=>Array.from(args)));
  expect(next).toContain('utm_campaign=summer');
  expect(next).not.toContain('private');
 });
 it('preserves old non-secret draft inputs but removes the old plaintext password before restoring',()=>{
  const original={formData:{email:'example@example.test',storeName:'Sample',password:'not-real-secret',unexpected:'no'},acceptedTerms:true};
  const storage={getItem:vi.fn().mockReturnValue(JSON.stringify(original)),setItem:vi.fn(),removeItem:vi.fn()};
  clearLegacySignupPassword(storage);
  expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(SIGNUP_DRAFT_KEY,JSON.stringify({formData:{email:original.formData.email,storeName:'Sample'},acceptedTerms:true}));
  expect(safeSignupDraft(original).formData).not.toHaveProperty('password');
 });
 it('tracks only fixed enums; confirmed ticket event contains no identity or free text',()=>{
  const gtag=vi.fn(); vi.stubGlobal('window',{gtag});
  trackVisitorAction('giveaway_entry_confirmed',{action_kind:'share',item_kind:'deal',email:'private@example.test'} as any);
  expect(gtag).toHaveBeenCalledExactlyOnceWith('event','giveaway_entry_confirmed',{action_kind:'share',item_kind:'deal'});
  trackVisitorAction('share_preview_open',{item_kind:'private@example.test'} as any);
  expect(gtag).toHaveBeenLastCalledWith('event','share_preview_open',{});
  vi.stubGlobal('window',{gtag:()=>{throw Error('blocked')}});
  expect(()=>trackVisitorAction('business_claim_start')).not.toThrow();
 });
});
