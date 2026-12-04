import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeProducts, chooseProducts, build } from './build-commerce-pages.mjs';
const town={slug:'ottumwa-ia',city:'Ottumwa',state:'IA',stateSlug:'iowa'};
const row={id:'12345678-1234-1234-1234-123456789abc',title:'<script>alert(1)</script>',is_active:true,status:'active',direct_marketplace_listing:true,affiliate_enabled:false,pickup_mode:'shipping',fulfillment:{kind:'shipping'},shipping_scope:'nationwide',shipping_origin:{city:'Ottumwa',state:'IA'},price:20,shipping_price:3};
test('reject pickup, unknown shipping, unpublished and duplicates',()=>{
  assert.equal(normalizeProducts([row,row]).length,1);
  for(const change of [{pickup_mode:'pickup'},{shipping_scope:null},{status:'draft'},{catalog_preview:true},{in_stock:false},{is_digital:true}]) assert.equal(normalizeProducts([{...row,...change}]).length,0);
});
test('rank local before regional and nationwide',()=>{
  const local=normalizeProducts([row])[0];
  const regional={...local,origin:{city:'Pella',state:'IA'}}, national={...local,origin:null};
  assert.deepEqual(chooseProducts([national,regional,local],town),[local,regional,national]);
});
test('static output escapes HTML and excludes empty collections from sitemap',async()=>{
  const output=await mkdtemp(join(tmpdir(),'beezio-commerce-'));
  try {
    await build({output,config:{towns:[town],categories:[]},rows:[row]});
    const html=await readFile(join(output,'shop-local/iowa/index.html'),'utf8');
    assert.ok(html.includes('&lt;script&gt;')); assert.ok(!html.includes('<script>'));
    const sitemap=await readFile(join(output,'sitemap-commerce-1.xml'),'utf8');
    assert.ok(sitemap.includes('/sell/ottumwa-ia')); assert.ok(!sitemap.includes('/collections/american-made'));
    const module=JSON.parse(await readFile(join(output,'commerce-static/towns/ottumwa-ia.json'),'utf8'));
    assert.equal(module.products.length,1);
  } finally {await rm(output,{recursive:true,force:true});}
});
