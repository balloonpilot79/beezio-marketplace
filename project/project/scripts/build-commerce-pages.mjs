import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://beezio.co';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link = (href, label) => '<a href="' + esc(href) + '">' + esc(label) + '</a>';
const slugOK = s => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const uuidOK = s => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const imageURL = s => { try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const dollars = n => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(n / 100);

export function normalizeProducts(rows) {
  if (!Array.isArray(rows)) throw Error('Invalid catalog snapshot');
  const seen = new Set();
  return rows.flatMap(p => {
    if (!p || !uuidOK(p.id) || seen.has(p.id) || p.is_active !== true || p.status !== 'active' ||
      p.catalog_preview || p.is_digital || p.restaurant_special || p.service_details ||
      p.in_stock === false || (p.track_inventory !== false && (p.stock_quantity ?? p.total_inventory) != null && Number(p.stock_quantity ?? p.total_inventory) <= 0) ||
      !((p.is_promotable === true && p.affiliate_enabled === true) || (p.direct_marketplace_listing === true && p.affiliate_enabled === false)) ||
      !['shipping','both'].includes(p.pickup_mode) || !['shipping','both'].includes(p.fulfillment?.kind) ||
      typeof p.title !== 'string' || !p.title.trim()) return [];
    // Only explicitly verified nationwide products enter the new discovery shelves.
    // Never infer nationwide shipping or US manufacture from a merchant address.
    if (p.shipping_scope !== 'nationwide') return [];
    const price = Number(p.calculated_customer_price ?? p.price);
    const shipping = Number(p.shipping_price ?? p.shipping_cost);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(shipping) || shipping < 0) return [];
    const region = p.shipping_origin;
    const location = region && typeof region.city === 'string' && /^[A-Z]{2}$/.test(region.state || '') ? {city:region.city,state:region.state} : null;
    seen.add(p.id);
    return [{id:p.id,title:p.title,category:String(p.category || 'Other'),image:imageURL(p.images?.[0]),buyerPriceCents:Math.round(price*100),origin:location,shipping:{scope:'nationwide',mode:shipping===0?'free':'flat',amountCents:Math.round(shipping*100)},affiliateEnabled:p.affiliate_enabled===true,americanMadeVerified:p.american_made_verified===true,giftGuideVerified:p.gift_guide_verified===true,productUrl:'/product/'+p.id}];
  });
}

export function chooseProducts(products, town, max = 4) {
  const city = town.city.toLowerCase();
  return [...products].sort((a,b) => rank(a)-rank(b)).slice(0,max);
  function rank(p) { return p.origin?.state === town.state ? (p.origin.city.toLowerCase() === city ? 0 : 1) : 2; }
}

function cards(products) {
  if (!products.length) return '<p>No verified nationwide-shipping products are featured here yet.</p><p>'+link('/marketplace?area=nationwide','Browse the marketplace')+'</p>';
  return '<div class="grid">'+products.map(p => '<article>'+(p.image?'<img loading="lazy" alt="" src="'+esc(p.image)+'">':'')+'<h3>'+link(p.productUrl,p.title)+'</h3><p>'+dollars(p.buyerPriceCents)+' before tax; confirm total at checkout.</p><p>'+(p.shipping.amountCents===0?'Free shipping':dollars(p.shipping.amountCents)+' shipping; confirm at checkout')+'</p>'+(p.origin?'<p>Ships from '+esc(p.origin.city)+', '+esc(p.origin.state)+'</p>':'')+'</article>').join('')+'</div>';
}
const style = '*,*::before,*::after{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,sans-serif;color:#172033;background:#fff}header,main,footer{max-width:900px;margin:auto;padding:20px}header{border-bottom:3px solid #f7c928}h1{font-size:clamp(1.8rem,5vw,3rem);line-height:1.12}a{color:#795400;overflow-wrap:anywhere}nav{display:flex;gap:12px;flex-wrap:wrap}.cta{display:inline-block;background:#f7c928;padding:12px 18px;border-radius:8px;color:#172033;font-weight:bold}article{border:1px solid #ddd;border-radius:10px;padding:12px;min-width:0;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}img{width:100%;height:130px;object-fit:contain}h3{font-size:1rem}p{overflow-wrap:anywhere}@media(min-width:720px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}';
function html(path,title,body,indexable=true) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | Beezio</title><meta name="description" content="'+esc(title)+' — Shop local, sell everywhere with Beezio."><link rel="canonical" href="'+origin+esc(path)+'">'+(indexable?'':'<meta name="robots" content="noindex,follow">')+'<style>'+style+'</style></head><body><header><strong>'+link('/','Beezio')+'</strong><p>Shop Local, Sell Everywhere.</p><nav>'+link('/marketplace','Shop')+link('/sellers','Sell')+link('/promote','Promote')+'</nav></header><main><h1>'+esc(title)+'</h1>'+body+'</main><footer>'+link('/','Beezio home')+' · '+link('/faq','Help')+'</footer></body></html>';
}
function sellerBody(label, directory) {
  return '<p>Open a free Beezio store for '+esc(label)+'. Sell locally and reach buyers nationwide with eligible shippable products.</p><ul><li>$0 monthly fees for a basic store.</li><li>Keep 100% of your asking price on qualifying completed sales; buyer-side fees are included in the buyer price.</li><li>Set your own shipping terms.</li><li>Choose whether affiliates can promote your products and set their commission.</li></ul><p><a class="cta" href="/signup?intent=sell">Start your free store</a></p>'+(directory?'<p>'+link(directory,'Already listed? Find and claim your business')+'</p>':'')+'<p>Optional paid advertising and directory upgrades are separate. Shipping, refunds and taxes follow applicable terms.</p>';
}

export async function build({output=resolve(root,'dist'),config,rows=[]}) {
  const products = normalizeProducts(rows);
  const pages = [];
  const paths = new Set();
  async function page(path,title,body,indexable=true) {
    if (paths.has(path)) throw Error('Duplicate generated route: '+path);
    paths.add(path);
    const dest = resolve(output,path.slice(1),'index.html');
    await mkdir(dirname(dest),{recursive:true}); await writeFile(dest,html(path,title,body,indexable));
    if(indexable) pages.push(path);
  }
  for (const town of config.towns) {
    if (!slugOK(town.slug) || !slugOK(town.stateSlug) || !/^[A-Z]{2}$/.test(town.state)) throw Error('Invalid town');
    const dir = '/stores?'+new URLSearchParams({city:town.city,state:town.state,scope:'local'});
    await page('/sell/'+town.slug,'Sell online from '+town.city+', '+town.state,sellerBody(town.city,dir));
    const selected=chooseProducts(products,town);
    const module={title:'Shop Local Products That Ship Nationwide',products:selected,shopUrl:'/shop-local/'+town.stateSlug,sellUrl:'/sell/'+town.slug};
    const dest=resolve(output,'commerce-static','towns',town.slug+'.json');
    await mkdir(dirname(dest),{recursive:true}); await writeFile(dest,JSON.stringify(module));
  }
  for(const cat of config.categories) {
    if(!slugOK(cat.slug)) throw Error('Invalid category');
    await page('/sell/'+cat.slug,'Sell '+cat.name+' online',sellerBody(cat.name));
  }
  for(const stateSlug of new Set(config.towns.map(t=>t.stateSlug))) {
    const t=config.towns.find(t=>t.stateSlug===stateSlug);
    const selected=products.filter(p=>p.origin?.state===t.state).slice(0,48);
    await page('/shop-local/'+stateSlug,'Shop products shipping from '+stateSlug.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),cards(selected)+'<p>'+link('/marketplace?area=nationwide','Explore nationwide products')+'</p>',selected.length>0);
  }
  for(const [slug,title,selected] of [['small-town-gifts','Small-town gifts',products.filter(p=>p.giftGuideVerified)],['american-made','American-made products',products.filter(p=>p.americanMadeVerified)]]) {
    await page('/collections/'+slug,title,cards(selected.slice(0,48)),selected.length>0);
  }
  await page('/promote','Earn by promoting Beezio products','<p>Join free. Choose eligible products, share tracked links and use QR codes where available. Earn seller-defined commissions on qualifying sales. Earnings and payout timing depend on the program terms.</p><p><a class="cta" href="/signup?intent=earn">Start promoting</a></p><p>'+link('/affiliates','Learn about affiliate storefronts')+' · '+link('/referrals','Explore referrals')+'</p>');
  const sitemapFiles=[];
  for(let i=0;i<pages.length;i+=45000) {
    const name='sitemap-commerce-'+(i/45000+1)+'.xml'; sitemapFiles.push(name);
    await writeFile(resolve(output,name),'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+pages.slice(i,i+45000).map(p=>'<url><loc>'+origin+esc(p)+'</loc></url>').join('')+'</urlset>');
  }
  await writeFile(resolve(output,'sitemap-commerce.xml'),'<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+sitemapFiles.map(n=>'<sitemap><loc>'+origin+'/'+n+'</loc></sitemap>').join('')+'</sitemapindex>');
  return {pages:paths.size, indexable:pages.length, products:products.length};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const config=JSON.parse(await readFile(resolve(root,'shared/commercePilot.json'),'utf8'));
  const rows=process.env.BEEZIO_COMMERCE_CATALOG ? JSON.parse(await readFile(process.env.BEEZIO_COMMERCE_CATALOG,'utf8')) : [];
  console.log(await build({config,rows}));
}
