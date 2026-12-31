// Opt-in only: package the same app shell with a bounded coupon SEO Worker.
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output=resolve(process.argv[2]||'dist');
await build({entryPoints:['cloudflare/coupon-seo.ts'],outfile:resolve(output,'_worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true});
await writeFile(resolve(output,'_routes.json'),JSON.stringify({version:1,include:['/directory/*','/coupon-sitemap.xml'],exclude:[]}));
console.log('Cloudflare coupon SEO Worker bundled. Preview hosts remain noindex; no deploy performed.');
