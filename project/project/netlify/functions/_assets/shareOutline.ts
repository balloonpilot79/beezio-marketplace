import {shareGlyphs} from './shareGlyphs';
// Rendering paths removes every dependency on installed OS fonts or fontconfig.
export function shareOutline(text:string,x:number,y:number,size:number,weight:number,color:string,centered=false,maxWidth?:number){
 const font=weight>=600?shareGlyphs.bold:shareGlyphs.regular;
 const glyphs=Array.from(text).map(c=>font.glyphs[c]||font.glyphs[c.normalize('NFKD').replace(/\p{M}/gu,'')]||font.glyphs['?']);
 let offset=0;
 const shapes=glyphs.map(([advance,path])=>{const draw=path?'<path d="'+path+'" transform="translate('+offset+' 0)"/>':'';offset+=advance;return draw}).join('');
 const scale=Math.min(size/font.units,maxWidth&&offset>0?maxWidth/offset:Infinity);
 const start=centered?x-offset*scale/2:x;
 return '<g fill="'+color+'" transform="translate('+start.toFixed(3)+' '+y+') scale('+scale.toFixed(7)+' '+(-scale).toFixed(7)+')">'+shapes+'</g>';
}
