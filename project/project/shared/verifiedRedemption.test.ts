import {expect,it} from 'vitest';
import {verifiedRedemption} from './verifiedRedemption';
import {savingsCatalog} from './savingsCatalog';
it('only publishes explicitly reviewed source-matched current codes',()=>{
 const now=Date.parse('2026-12-30T16:30:00Z');
 expect(verifiedRedemption('orlando-gatorland-visit-orlando-2026','https://www.gatorland.com/specials/visit-orlando-sale/',now)?.code).toBe('VGLNOW');
 expect(verifiedRedemption('orlando-gatorland-visit-orlando-2026','https://example.com/',now)).toBeNull();
 expect(verifiedRedemption('orlando-gatorland-visit-orlando-2026','https://www.gatorland.com/specials/visit-orlando-sale/',Date.parse('2027-01-01T05:00:00Z'))).toBeNull();
 expect(verifiedRedemption('ottumwa-subway-menu-of-day','https://restaurants.subway.com/united-states/ia/ottumwa/318-bar-dell-st',now)).toBeNull();
 const caseys=savingsCatalog.find(x=>x.id==='caseys-pizza')!;
 expect(verifiedRedemption(caseys.id,caseys.url,now)?.code).toBe('TOUCHDOWN');
});
