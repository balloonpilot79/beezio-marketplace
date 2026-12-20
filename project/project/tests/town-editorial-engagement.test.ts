import { expect,it } from 'vitest';
import { businessEngagementTarget } from '../src/components/BusinessEngagement';
import { townEditorialBusinessPath } from '../src/utils/townEditorialBusinessLinks';

it('routes reviewed business cards to the exact existing business counter',()=>{
 const joe=townEditorialBusinessPath('daytona-beach-fl','joes')!;
 expect(joe).toBe('/directory/fl/daytona-beach/way-333300756?category=restaurants&page=3');
 expect(businessEngagementTarget(joe)).toMatchObject({key:'daytona-beach-fl:way-333300756'});
 expect(townEditorialBusinessPath('daytona-beach-fl','go-kart')).toBe(townEditorialBusinessPath('daytona-beach-fl','lagoon'));
 expect(townEditorialBusinessPath('ottumwa-ia','christians-ice-cream')).toBe('/store/christiansicecream');
 expect(townEditorialBusinessPath('ottumwa-ia','joes')).toBeUndefined();
 expect(townEditorialBusinessPath('daytona-beach-fl','track-tour')).toBeUndefined();
});
