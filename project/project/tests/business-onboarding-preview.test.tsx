import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { vi, it, expect } from 'vitest';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import FrontDoorPage, { EntryHeader } from '../src/pages/FrontDoorPage';
import PricingPage from '../src/pages/PricingPage';
import IntroductoryPromotionPreview from '../src/components/IntroductoryPromotionPreview';
import AdminPricingDrafts from '../src/components/AdminPricingDrafts';
vi.mock('../src/contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null, userRoles: [] }) }));
vi.mock('../src/hooks/useResolvedShoppingArea', () => ({ useResolvedShoppingArea: () => ({area:null,approximate:false}) }));
vi.mock('../src/lib/supabase', () => ({ supabase: {}, supabaseUrl: 'https://example.invalid', supabaseAnonKey: 'isolated-preview', isSupabaseConfigured: false }));
it('renders seven industry choices and owner-approved prices without opening checkout', () => {
  const seller = renderToStaticMarkup(<StaticRouter location="/sell"><EntryHeader /><FrontDoorPage /></StaticRouter>);
  const pricing = renderToStaticMarkup(<StaticRouter location="/pricing"><PricingPage /></StaticRouter>);
  const admin = renderToStaticMarkup(<StaticRouter location="/admin/billing"><AdminPricingDrafts /></StaticRouter>);
  expect(seller.match(/Get started free/g)?.length).toBe(7);
  expect(pricing).toContain('five active listing slots');
  for (const price of ["$5","$20","$15","$39","$49","$29.99"]) expect(pricing).toContain(price);
  expect(pricing).toContain('6–25 active listings');
  expect(pricing).toContain('26+ active listings (unlimited)');
  expect(pricing).toContain('One monthly plan payment');
  expect(pricing).not.toContain('Each additional occupied slot');
  expect(pricing).toContain("purchases are not open yet");
  expect(pricing).not.toContain("Pay now");
  expect(admin).toContain('Market size');
  expect(admin).toContain('0 = waived');
  expect(admin).toContain('flat nationwide');
  if (process.env.MAKE_PREVIEW === '1') {
    const cssFile = readdirSync('dist/assets').find(file=>file.startsWith('main-')&&file.endsWith('.css'))!;
    const css = readFileSync('dist/assets/'+cssFile,'utf8');
    const markup = [seller, pricing, '<div class="mx-auto max-w-3xl p-4">'+admin+'</div>'].map((html,i) =>
      '<section class="review-section"><p class="review-label">'+['01 · Business sign-up','02 · Public pricing explanation','03 · Private pricing controls'][i]+'</p>'+html+'</section>').join('');
    const images = markup.replace(/src="(\/[^"]+\.(?:png|jpg|svg|webp))"/g, (all, path) => {
      try { const buf=readFileSync('public'+path); const ext=path.split('.').pop(); return 'src="data:image/'+(ext==='svg'?'svg+xml':ext==='jpg'?'jpeg':ext)+';base64,'+buf.toString('base64')+'"'; } catch { return all; }
    });
    writeFileSync('../Beezio-Approved-Flat-Pricing-Preview.html', '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Beezio private review</title><style>'+css+'\n.review-label{background:#142b42;color:white;padding:10px 20px;font-weight:700}.review-section .min-h-screen{min-height:0!important}.review-section a{pointer-events:none}.review-section{margin-bottom:1rem;border-bottom:1px solid #aac1cf}.review-banner{padding:15px 20px;background:#fff3cf;color:#142b42;font:600 15px system-ui}</style></head><body><div class="review-banner">Private static review • actual staged page markup • controls and links do not change Beezio</div>'+images+'</body></html>');
  }
});

it('shows dated introductory terms only while upcoming or in-window and never opens a claim or checkout',()=>{
  const preview = (time:string,privateReview=false) => renderToStaticMarkup(<IntroductoryPromotionPreview now={Date.parse(time)} privateReview={privateReview} />);
  for (const date of ['2026-12-23T00:00:00Z','2027-03-01T06:00:00Z']) {
    const page = preview(date);
    expect(page).toContain('January 1–March 31, 2027');
    expect(page).toContain('one 24-hour Daily Deal and one 7-day Featured Business placement');
    expect(page).toContain('no automatic paid conversion');
    expect(page).toContain('not available to claim or purchase');
    expect(page).not.toContain('<button');
  }
  expect(preview('2027-04-01T05:00:00Z')).toBe('');
  expect(preview('2027-04-01T05:00:00Z',true)).toContain('introductory dates ended');
});