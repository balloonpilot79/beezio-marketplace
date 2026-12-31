import restaurantReports from './reportedRestaurantSavings.json' with {type:'json'};
// Explicit reviewed codes only: never infer a code from prose or an app-only offer.
const reviewed: Record<string,{code:string;url:string;through:string;detail:string;orderUrl:string}> = {
  'myrtle-beach-ripleys-tree-2026':{code:'TREE',url:'https://www.ripleys.com/attractions/ripleys-aquarium-of-myrtle-beach/events/tree-mendous-savings',orderUrl:'https://www.ripleys.com/attractions/ripleys-aquarium-of-myrtle-beach/events/tree-mendous-savings',through:'2027-01-04T05:00:00Z',detail:'Qualifying Myrtle Beach aquarium and attraction combination; order by Jan 3.'},
  'west-des-moines-topgolf-daly-2027':{code:'DALY',url:'https://topgolf.com/us/des-moines/',orderUrl:'https://topgolf.com/us/des-moines/',through:'2027-01-06T06:00:00Z',detail:'Book by Jan 5; two free hours apply to a qualifying return visit in January.'},
  'des-moines-blank-park-zoo-kidfind':{code:'KIDFIND',url:'https://www.blankparkzoo.com/kidfind',orderUrl:'https://www.blankparkzoo.com/kidfind',through:'2027-01-01T06:00:00Z',detail:'Eligible Iowa State Fair wristband and paid adult admission required.'},
  'orlando-gatorland-visit-orlando-2026':{code:'VGLNOW',url:'https://www.gatorland.com/specials/visit-orlando-sale/',orderUrl:'https://www.gatorland.com/specials/visit-orlando-sale/',through:'2027-01-01T05:00:00Z',detail:'Apply at official online ticket checkout; blackout dates apply.'},
  'caseys-pizza':{code:'TOUCHDOWN',url:'https://investor.caseys.com/news-releases/news-release-details/college-football-back-caseys-breakfast-pizza-returns-official',orderUrl:'https://www.caseys.com/menu/c/pizza',through:'2027-01-03T06:00:00Z',detail:'Saturdays only at eligible stores through January 2; confirm at checkout.'},
};
export function verifiedRedemption(id:string, url:string, now=Date.now()){
 const official=restaurantReports.find(row=>row.id===id&&row.kind==='official-code'&&row.codes?.length);
 const offer=Object.hasOwn(reviewed,id)?reviewed[id]:official?{code:official.codes![0],url:official.url,orderUrl:official.url,through:official.expires!,detail:official.terms}:undefined;
 return offer&&url===offer.url&&now<Date.parse(offer.through)?offer:null;
}

const reports: Record<string,{codes:string[];url:string;through:string;detail:string;orderUrl:string;reported:boolean}> = {
  'subway-reported-fl699':{codes:['FL699','FL799','FL899'],url:'https://www.subway.com/en-us/menunutrition/menu',orderUrl:'https://www.subway.com/en-us/menunutrition/menu',through:'2027-01-01T05:00:00Z',detail:'Reported online codes; participating stores only. Try the alternatives if your store has a different price tier.',reported:true},
  'subway-reported-fl1299':{codes:['FL1299','FL1399','FL1699'],url:'https://www.subway.com/en-us/menunutrition/menu',orderUrl:'https://www.subway.com/en-us/menunutrition/menu',through:'2027-01-01T05:00:00Z',detail:'Reported online codes; select your restaurant and confirm the discount in your cart.',reported:true},
  'subway-reported-meal999':{codes:['MEAL999'],url:'https://www.subway.com/en-us/menunutrition/menu',orderUrl:'https://www.subway.com/en-us/menunutrition/menu',through:'2027-01-01T05:00:00Z',detail:'Reported online code, not guaranteed at each restaurant. Confirm in cart.',reported:true},
};
export function reportedRedemption(id:string,url:string,now=Date.now()){
 const extra=restaurantReports.find(row=>row.id===id&&row.kind==='reported-code'&&row.codes?.length);
 const offer=Object.hasOwn(reports,id)?reports[id]:extra?{codes:extra.codes!,url:extra.url,orderUrl:extra.url,through:extra.reviewBy,detail:extra.terms,reported:true}:undefined;
 return offer&&url===offer.url&&now>=Date.parse('2026-12-30T00:00:00Z')&&now<Date.parse(offer.through)?offer:null;
}
