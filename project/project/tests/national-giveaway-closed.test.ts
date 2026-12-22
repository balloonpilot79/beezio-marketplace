import {expect,it,vi} from 'vitest';
import {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE} from '../shared/nationalGiveaway';
import {shareGiveawayOpen,cardTextSvg} from '../shared/localShareCard';
import {handler} from '../netlify/functions/giveaway-email';
import {businessShareCaption,giveawayShareCaption} from '../src/utils/giveawayShareCaption';
it('closes the national giveaway and removes promotional language even inside its original period',()=>{
 expect(NATIONAL_GIVEAWAY_PUBLIC_ACTIVE).toBe(false);
 expect(shareGiveawayOpen(Date.parse('2026-12-22T19:22:00Z'))).toBe(false);
 expect(cardTextSvg('Business','Ottumwa',4,true,'','Local business',Date.parse('2026-12-22T19:22:00Z'))).not.toMatch(/gift card|giveaway/i);
 for(const caption of [businessShareCaption(4,'Cafe'),giveawayShareCaption(4,'Cafe')])expect(caption).not.toMatch(/giveaway|gift card/i);
});
it('blocks new giveaway email requests before calling any outside provider',async()=>{
 const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
 try{const r=await handler({httpMethod:'POST'} as any,{} as any) as any;expect(r.statusCode).toBe(409);expect(fetcher).not.toHaveBeenCalled();}
 finally{vi.unstubAllGlobals();}
});
