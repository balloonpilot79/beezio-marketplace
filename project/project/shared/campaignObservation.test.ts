import {describe,it,expect} from 'vitest';
import { CampaignPageObservation, canonicalCampaignEdition, nativeDealCampaignMarker } from './campaignObservation';
const id='00000000-0000-4000-8000-000000000001';
const href='https://beezio.co/deals/'+id;
describe('real native card observation qualification',()=>{
  it('uses only the exact canonical town route and real native promotion ID/path',()=>{
    expect(canonicalCampaignEdition('/directory/ia/ottumwa')).toEqual({state:'IA',townKey:'ottumwa'});
    expect(canonicalCampaignEdition('/home?city=Ottumwa&state=IA')).toBeNull();
    expect(canonicalCampaignEdition('/directory/ia/ottumwa/deals')).toBeNull();
    expect(canonicalCampaignEdition('/directory/zz/ottumwa')).toBeNull();
    expect(nativeDealCampaignMarker({native:true,id:'beezio-'+id,url:href,measurementPromotionId:id})).toBe(id);
    expect(nativeDealCampaignMarker({native:true,id:'beezio-'+id,url:href})).toBeUndefined();
    expect(nativeDealCampaignMarker({native:true,id:'beezio-'+id,url:'https://evil.example/deals/'+id,measurementPromotionId:id})).toBeUndefined();
  });
  it('requires continuous half-visible foreground time and successful image',()=>{
    const page=new CampaignPageObservation(),node={};
    const sample=(now:number,ratio=.6,foreground=true,imageLoaded=true,connected=true,element=node)=>
      page.sample({id,element,now,ratio,foreground,imageLoaded,connected});
    expect(sample(0)).toBeUndefined();
    expect(sample(999)).toBeUndefined();
    expect(sample(1000,.4)).toBeUndefined();
    expect(sample(1100)).toBeUndefined();
    expect(sample(1800,.6,false)).toBeUndefined();
    expect(sample(2000,.6,true,false)).toBeUndefined();
    expect(sample(2100)).toBeUndefined();
    expect(sample(3100)).toBe('impression');
    expect(sample(4000,.6,true,true,true,{})).toBeUndefined(); // duplicated/hydrated card
  });
  it('drops removed/backgrounded views and separates destination clicks from share or synthetic clicks',()=>{
    const page=new CampaignPageObservation(),node={};
    const sample=(now:number)=>page.sample({id,element:node,now,ratio:.5,foreground:true,imageLoaded:true,connected:true});
    sample(0);page.remove(node);expect(sample(1100)).toBeUndefined();
    page.hide();expect(sample(3000)).toBeUndefined();expect(sample(4000)).toBe('impression');
    expect(page.click(id,href,false,true)).toBeUndefined();
    expect(page.click(id,href,true,false)).toBeUndefined();
    expect(page.click(id,'https://beezio.co/store/owner',true,true)).toBeUndefined();
    expect(page.click(id,href+'?ref=test',true,true)).toBe('click');
    expect(page.click(id,href,true,true)).toBeUndefined();
  });
});
