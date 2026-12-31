// Review-only card generator: renders genuine current local offers with a licensed local photograph.
// No publishing, account access, payments or third-party posting.
import {build} from 'esbuild';
import sharp from 'sharp';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
const [state,city,id,dir='coupon-share-review']=process.argv.slice(2);
if(!state||!city)throw Error('Usage: node scripts/render-coupon-share.mjs STATE CITY [offer-id] [output-dir]');
const buildResult=await build({entryPoints:['shared/couponSharePlan.ts'],bundle:true,format:'esm',platform:'node',write:false,target:'node22'});
const {couponSharePlan}=await import('data:text/javascript;base64,'+Buffer.from(buildResult.outputFiles[0].text).toString('base64'));
const plan=couponSharePlan(state,city,Date.now(),id);if(!plan)throw Error('No current, licensed-photo offer for that town and date');
const root=resolve('public'), photo=resolve(root,'.'+plan.photo.url);if(!photo.startsWith(root+sep))throw Error('Invalid photo path');
const escape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const wrap=(s,max)=>{const lines=[];let line='';for(const word of s.split(/\s+/)){if(line&&line.length+word.length+1>max){lines.push(line);line=word}else line+=(line?' ':'')+word}if(line)lines.push(line);return lines};
const text=(value,x,y,size,color='#f9fafb',w='700')=>'<text x="'+x+'" y="'+y+'" font-family="DejaVu Sans, Arial, sans-serif" font-size="'+size+'" font-weight="'+w+'" fill="'+color+'">'+escape(value)+'</text>';
const lines=(s,x,y,size,max,fill,weight='700')=>wrap(s,max).slice(0,4).map((l,i)=>text(l,x,y+i*(size+9),size,fill,weight)).join('');
const photoLabel='Representative brand photo: '+plan.photo.credit+' · cropped · '+plan.photo.licenseLabel;
const titleParts=wrap(plan.title,24),titleSize=titleParts.length>2?31:39;
const overlay='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect x="600" width="600" height="630" fill="#12283e"/><rect x="626" y="26" width="548" height="46" rx="10" fill="#ffce40"/>'+text('BEEZIO  •  DAILY DEALS',644,57,25,'#12283e')+text(plan.town.toUpperCase(),626,109,23,'#ffce40')+text(plan.merchant,626,146,26)+lines(plan.title,626,196,titleSize,24,'#ffffff')+text('GET THE DEAL ON BEEZIO',626,328,21,'#ffce40')+'<rect x="625" y="354" width="550" height="150" rx="15" fill="#ffce40"/>'+lines(plan.message,648,390,24,34,'#12283e')+text('OPEN A FREE STOREFRONT',648,486,17,'#12283e')+'<rect x="0" y="485" width="600" height="45" fill="#12283e"/>'+lines(photoLabel,12,503,11,86,'#ffffff','400')+'<rect y="530" width="1200" height="100" fill="#ffce40"/>'+text('SHOP LOCAL. SELL EVERYWHERE.',54,567,28,'#12283e')+text(plan.footer,54,601,22,'#12283e')+text('BEEZIO.CO',970,585,27,'#12283e')+'</svg>';
const bitmap=await sharp(photo).resize(600,485,{fit:'cover',position:'centre',background:'#faf8f2'}).toBuffer();
await mkdir(dir,{recursive:true});const filename=resolve(dir,plan.deal.id+'.jpg');
await sharp({create:{width:1200,height:630,channels:3,background:'#12283e'}}).composite([{input:bitmap,left:0,top:0},{input:Buffer.from(overlay),left:0,top:0}]).jpeg({quality:90}).toFile(filename);
await writeFile(resolve(dir,plan.deal.id+'.txt'),plan.caption+'\n'+plan.url+'\nPhoto source: '+plan.photo.source+'\nLicense: '+(plan.photo.license||plan.photo.licenseLabel)+'\nDRAFT ONLY; confirm current offer and exact community-group rules before approval.\n');
console.log('Review card:',filename);
