import { nativeDealCampaignMarker } from '../../shared/campaignObservation';
import { currentNationalCoupons, nationalOfferKind } from '../../shared/legacyNationalCoupons.js';
export { currentNationalCoupons } from '../../shared/legacyNationalCoupons.js';
import { paymentsAvailable } from '../utils/freeHostingSignup';
import { isCorporateCouponMerchant } from '../../shared/corporateCouponPolicy';
import { couponIllustration } from '../../shared/couponIllustration';
import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';
import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import { cityData, editorialDeal, currentEditorialDeals } from '../../shared/reviewedTownEditorial.js';
import { townEditorialBusinessPath } from '../utils/townEditorialBusinessLinks';
import { townCardPhoto } from '../utils/townCardPhoto';
import { orlandoOfficialPicks } from './orlandoOfficialPicks.js';
import townBaseStyles from '../../public/daytona-market/style.css?raw';
import mainStreetStyles from './mainStreet.css?inline';
import approvedStyles from './mainStreetApproved.css?inline';
import townTabletStyles from './orlandoTablet.css?inline';
import giveawayDiscoveryStyles from './giveawayDiscovery.css?raw';
import townHomeBodyStyles from './townHomeBody.css?inline';
import townSavingsStyles from './townSavings.css?inline';
import orlandoEditorialStyles from './orlandoEditorialHome.css?inline';
import townShowcaseStyles from './townShowcase.css?inline';
import { nationalCouponArt, reviewedDealPhoto, chainDealVisual } from '../utils/reviewedDealPhoto';
import { isAttractionPhotoHeld, moreAttractionOffersLabel } from '../utils/attractionPhotoReview';
import { inferPlanning, listingSearch } from '../utils/localPlanning';
import { businessShareStorage, isBeezioBusinessShareUrl, nextBusinessSharePackage } from '../utils/giveawayShareCaption';
import {supportedLocalShareUrl} from '../../shared/localShareCard';
import { couponPlacement } from '../../shared/couponPlacement';
import { townDirectDeals } from '../../shared/townDirectDeals';
import { townReviewedEvents } from '../../shared/townReviewedEvents';
import { visitorMarket } from '../../shared/townVisitorOffers';
import visitorStyles from './townVisitorGuide.css?inline';
import townHeroPhotos from '../../shared/townHeroPhotos.json';
const shareSignoff='Come to Beezio. Shop Local, Sell Everywhere.';
const restaurantReviewPhotos={
 'Stones Throw': ['stones-venue-0','Food at Stones Throw','https://www.armatureworks.com/stones-throw/'],
 'Crabby Joe’s': ['crabby-menu-a','Crabby Joe’s restaurant menu photo','https://www.crabbyjoesdaytona.com/menu'],
 'Sushi Saint Downtown': ['sushi-plates','Small plates at Sushi Saint in downtown Orlando','https://www.sushisaint.com/downtown'],
 'Café Tu Tu Tango': ['tutu','Café Tu Tu Tango dining room','https://cafetututango.com/'],
 'Ocean Prime Orlando': ['ocean','Ocean Prime Orlando dining room','https://ocean-prime.com/locations-menus/orlando/holiday-buzz/'],
 'The Melting Pot Tampa': ['melting','Dessert fondue from The Melting Pot’s Tampa page','https://www.meltingpot.com/tampa-fl/melting-pot-events.aspx'],
};
const dealTitle=d=>/^\$/.test(d.art)&&!d.offer.includes(d.art)?d.offer+' · '+d.art:d.offer;
const DAYTONA_PATHS={
 nationwide:'https://beezio.co/marketplace?area=nationwide',local:'https://beezio.co/marketplace?area=local&town_shop=1&city=Daytona+Beach&state=FL', deal:'https://beezio.co/deals?city=Daytona+Beach&state=FL', events:'https://beezio.co/events?city=Daytona+Beach&state=FL',
 list:'https://beezio.co/signup?intent=community&city=Daytona+Beach&state=FL', sell:'https://beezio.co/signup?intent=sell&city=Daytona+Beach&state=FL', town:'https://beezio.co/directory/fl/daytona-beach?view=directory#businesses'};
const glyph={
 share:'<path d="M12 16V3m-4 4 4-4 4 4M5 11H4v10h16V11h-1"/>',
 pin:'<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.4"/>',
 tag:'<path d="M3 4h8l10 10-7 7L3 10V4Z"/><path d="M7 8h.01"/>',
 heart:'<path d="M20.8 8.5c0 4.8-8.8 10.2-8.8 10.2S3.2 13.3 3.2 8.5a4.8 4.8 0 0 1 8.8-2.4 4.8 4.8 0 0 1 8.8 2.4Z"/>',
 car:'<path d="m4 11 2-5h12l2 5M3 17v-5l2-1h14l2 1v5H3Zm2 0v2m14-2v2M6 14h2m8 0h2"/>',
 house:'<path d="m3 11 9-7 9 7v9H3v-9Zm7 9v-6h4v6"/>',
 tools:'<path d="M14 7a5 5 0 0 0-6-4l3 3-4 4-3-3a5 5 0 0 0 6 6l7 7a2 2 0 0 0 3-3l-7-7 1-3Z"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
 coffee:'<path d="M4 9h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Zm13 1h2a2 2 0 1 1-2 4M3 21h17M8 3v3m5-3v3"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
 bed:'<path d="M3 18V6m18 12v-5a3 3 0 0 0-3-3H3m0 6h18M6 10V7h5v3"/>',
 bag:'<path d="M5 8h14l2 12H3L5 8Zm4 1V6a3 3 0 1 1 6 0v3"/>',
 chevron:'<path d="m6 9 6 6 6-6"/>',
 camera:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 7 2-3h4l2 3"/><circle cx="12" cy="13" r="3"/>',
 music:'<path d="M9 18V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="15" rx="3" ry="2"/>',
 flower:'<path d="M12 5a3 3 0 1 0-5 3 3 3 0 1 0 1 5 4 4 0 0 0 4 4 4 4 0 0 0 4-4 3 3 0 1 0 1-5 3 3 0 1 0-5-3Zm0 12v5"/><circle cx="12" cy="10" r="1.5"/>',
 food:'<path d="M6 3v7m-3-7v5a3 3 0 0 0 6 0V3M6 11v10M18 3c-3 0-4 4-4 7h4m0-7v18"/>',
 burger:'<path d="M3 10a9 7 0 0 1 18 0H3Zm0 4h18m0 4H3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3ZM8 6h.01M12 5h.01M16 6h.01"/>',
 taco:'<path d="M2 18h20A10 10 0 0 0 2 18Zm4-6 2 2m1-4 2 3m2-3 1 2m3 1 1 1"/>',
 gift:'<rect x="3" y="9" width="18" height="5" rx="1"/><path d="M5 14v7h14v-7m-7-5v12m0-12C4 9 6 2 10 5l2 4Zm0 0c8 0 6-7 2-4l-2 4Z"/>',
 plate:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><path d="M10 12h4m-2-2v4"/>',
 globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z"/>'};
const icon=(n)=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(glyph[n]||glyph.pin)+'</svg>';
const places=[
 {id:'hilton',name:'Hilton Daytona Beach Oceanfront Resort',where:'Daytona Beach',desc:'Oceanfront ceremony spaces, ballrooms, and on-site catering.',cats:['weddings'],tags:['Venues','Catering'],icon:'heart',pic:'hilton',url:'https://www.daytonahilton.com/weddings',label:'See wedding venues'},
 {id:'jennifer',name:'Jennifer Juniper Photography',where:'Daytona Beach',desc:'Wedding photography from a Daytona Beach photographer.',cats:['weddings','services'],tags:['Photography'],icon:'camera',url:'https://jennifer-juniper.com/About-Jennifer-Juniper-Photography'},
 {id:'dj',name:'COS Celebrations',where:'Serves Daytona Beach',desc:'Wedding DJ and live saxophone entertainment.',cats:['weddings'],tags:['DJs','Entertainment'],icon:'music',url:'https://coscelebrations.com/daytona-beach-wedding-dj/'},
 {id:'corwin',name:'Corwin’s Catering',where:'Serves Daytona Beach',desc:'Wedding catering and custom event menus.',cats:['weddings','food'],tags:['Catering'],icon:'food',url:'https://www.corwinscatering.com/daytona-beach-caterer/'},
 {id:'rachael',name:'Rachael Kasie Designs',where:'Daytona Beach area',desc:'Wedding flowers and event décor.',cats:['weddings'],tags:['Florists','Décor'],icon:'flower',url:'https://www.riverfrontesplanade.com/weddings'},
 {id:'esplanade',name:'Riverfront Esplanade',where:'Beach Street, Daytona Beach',desc:'Waterfront garden spaces for weddings and receptions.',cats:['weddings'],tags:['Venues'],icon:'heart',url:'https://www.riverfrontesplanade.com/weddings'},
 {id:'planner',name:'A Lovely Engagement',where:'Serves Daytona Beach',desc:'Wedding planning, day-of coordination, officiating, and ceremony rentals.',cats:['weddings'],tags:['Planners','Officiants','Rentals','Décor'],icon:'heart',url:'https://floridavows.com/'},
 {id:'cakes',name:'Treats & Sweets Cakery',where:'Daytona Beach',desc:'Custom wedding cakes from a Daytona Beach bakery.',cats:['weddings','food'],tags:['Cakes'],icon:'food',url:'https://www.yourcakery.com/'},
 {id:'bridal',name:'Beauty by Stephanie Mazzeo',where:'Serves Daytona Beach',desc:'Bridal hair styling and wedding makeup.',cats:['weddings','services'],tags:['Hair & makeup'],icon:'flower',url:'https://www.stephaniemazzeo.com/'},
 {id:'video',name:'Michael’s Photography & Video',where:'Daytona Beach area',desc:'Wedding films and photography packages.',cats:['weddings','services'],tags:['Videography','Photography'],icon:'camera',url:'https://michaelsphotography.cc/wedding-pricing'},
 {id:'showcase',name:'Showcase Detailing',where:'Serves Daytona Beach',desc:'Mobile car detailing across Daytona Beach and nearby communities.',cats:['auto','services'],tags:['Car detailing','Mobile services'],icon:'car',url:'https://showcasedetailingdaytona.com/contact/'},
 {id:'stevens',name:'Stevens Tire & Auto',where:'Main Street, Daytona Beach',desc:'Tires, brakes, oil changes, and general repairs.',cats:['services','auto'],tags:['Car repair','Tires','Brakes'],icon:'tools',url:'https://www.stevenstire.com/Automotive-Services'},
 {id:'kia',name:'Daytona Kia',where:'Nova Road, Daytona Beach',desc:'Browse pre-owned cars and SUVs at the dealership.',cats:['auto'],tags:['Dealers','Used cars'],icon:'car',url:'https://www.daytonakia.com/inventory/used',label:'View used inventory'},
 {id:'ford',name:'Gary Yeomans Ford',where:'Daytona Beach',desc:'Dealer inventory for used cars, trucks, and SUVs.',cats:['auto'],tags:['Dealers','Used cars','Trucks'],icon:'car',url:'https://www.garyyeomansford.com/used-vehicles/'},
 {id:'copper',name:'Copperline Coffee + Café',where:'South Beach Street, Daytona Beach',desc:'Coffee and baked goods in the Riverfront Shops district.',cats:['food'],tags:['Coffee','Cafés'],icon:'coffee',url:'https://www.copperlinecoffee.com/hours-and-locations'},
 {id:'angell',name:'Angell & Phelps Chocolate Factory',where:'South Beach Street, Daytona Beach',desc:'Shop handmade chocolates and Daytona souvenirs directly from the maker.',cats:['food'],tags:['Local shops','Gifts'],icon:'gift',url:'https://www.angellandphelps.com/'},
 {id:'porch',name:'The Porch Health Bar',where:'Daytona Beach',desc:'Bowls, coffee, and a local-honey listing on its pickup menu.',cats:['food'],tags:['Local shops','Restaurants'],icon:'coffee',url:'https://theporchhealthbar.com/order'},
 {id:'mcd',name:'McDonald’s',where:'2994 US Highway 92, Daytona Beach',desc:'Use the McDonald’s app and select this restaurant to see offers available at that location.',cats:['food'],tags:['Fast food','App offers'],icon:'food',url:'https://www.mcdonalds.com/us/en-us/location/FL/DAYTONA-BEACH/2994-US-HWY-92/7274.html',label:'See official Daytona location'},
 {id:'wendys',name:'Wendy’s',where:'Two Daytona Beach locations',desc:'Select a Daytona location in the Wendy’s app to check which offers are available.',cats:['food'],tags:['Fast food','App offers'],icon:'food',url:'https://www.wendys.com/offers-coupons',label:'Check official app offers'},
 {id:'blue',name:'Blue Flame',where:'Victory Circle, Daytona Beach',desc:'American dining at ONE DAYTONA.',cats:['food'],tags:['Restaurants','Dining'],icon:'food',url:'https://www.blueflamedaytona.com/'},
 {id:'bennett',name:'Bennett’s Lawn Care',where:'Daytona Beach area',desc:'Lawn care and mowing. Confirm service area directly.',cats:['services'],tags:['Lawn care','Mowing'],icon:'tools',url:'https://bennettslawncare.com/bennetts-lawn-care'},
 {id:'speedway',name:'Daytona International Speedway',where:'Daytona Beach',desc:'Take a track tour and visit the Motorsports Hall of Fame, the current stop for racing history.',cats:['things'],tags:['Racing','Tours','Daytona USA'],icon:'car',pic:'speedway',url:'https://www.daytonainternationalspeedway.com/tours/',label:'See speedway tours'},
 {id:'joes',name:'Joe’s Crab Shack',where:'Main Street Pier · Daytona Beach',desc:'Seafood at the end of Main Street Pier. See menus and pickup options.',cats:['food'],tags:['Restaurants'],icon:'food',pic:'joes-pier',url:'https://www.joescrabshack.com/location/joes-crab-shack-daytona-beach/',label:'Daytona menu & hours',phone:'+13862384050'},
 {id:'lagoon',pic:'lagoon',name:'Go-karts at Daytona Lagoon',where:'Daytona Beach',desc:'Go-kart track at the family fun park.',cats:['things'],tags:['Go-karts','Family fun'],icon:'car',url:'https://daytonalagoon.com/attractions/go-karts/'},
 {id:'parasail',name:'Daytona Beach Parasail',where:'Nearby · Ponce Inlet',desc:'Parasailing trips depart from Ponce Inlet, south of Daytona Beach.',cats:['things'],tags:['Parasailing','On the water'],icon:'sun',url:'https://daytonaparasail.com/'},
 {id:'zip',name:'Daytona Beach Zipline Adventure',where:'Tuscawilla Park, Daytona Beach',desc:'Wooded aerial adventure courses. Check operator hours before going.',cats:['things'],tags:['Zip lines','Outdoors'],icon:'sun',url:'https://daytonazipline.com/index.html'},
];
const goods=[
 {id:'sand-dollar',pic:'riverfront',caption:'South Beach Street · neighborhood photo',shop:'Angell & Phelps Chocolate Factory',area:'South Beach Street · Daytona Beach',topic:'Shop',name:'Chocolate sand dollar',note:'Milk, dark, or white chocolate.',price:'$3.75',url:'https://www.angellandphelps.com/chocolate-sand-dollar/',action:'Buy from Angell & Phelps',art:'sun',style:'sand'},
 {id:'chocolate-bar',shop:'Angell & Phelps Chocolate Factory',area:'South Beach Street · Daytona Beach',topic:'Shop',name:'Daytona Beach chocolate bar',note:'One-ounce Daytona Beach souvenir bar in milk, dark, or white chocolate.',price:'$4.25',url:'https://www.angellandphelps.com/daytona-beach-chocolate-bar/',action:'Buy from Angell & Phelps',art:'gift',style:'cocoa'},
 {id:'local-honey',shop:'The Porch Health Bar',area:'Daytona Beach',topic:'Shop',name:'Local honey',note:'Shop the local honey listed by The Porch. Check pickup options on its order page.',price:'$16.99',url:'https://theporchhealthbar.com/order',action:'See the pickup menu',art:'bag',style:'sand'},
 {id:'copper-biscuit',pic:'riverfront',caption:'South Beach Street · neighborhood photo',shop:'Copperline Coffee + Café',area:'South Beach Street · Daytona Beach',topic:'Eat',name:'Fried chicken biscuit',note:'House-made biscuit and a Daytona café menu with coffee and desserts.',url:'https://www.copperlinecoffee.com/menu',action:'See the café menu',art:'coffee',style:'cocoa'},
 {id:'crabby-meal',shop:'Crabby Joe’s',area:'Nearby · Daytona Beach Shores',topic:'Eat',name:'Three-course pier dinner',note:'Pick a starter, main, and dessert from the special menu. Daily 11 a.m.–close through Jan. 31.',until:'2027-02-01T00:00:00-05:00',price:'$25 special',url:'https://www.crabbyjoesdaytona.com/happenings/the-belly-buster-special-is-back',action:'See the dinner offer',art:'plate',style:'water'},
 {id:'car-detail',shop:'Showcase Detailing',area:'Mobile · Serves Daytona Beach',topic:'Hire',name:'Mobile car detailing',note:'Ask the business about interior and exterior detailing at your location.',url:'https://showcasedetailingdaytona.com/contact/',action:'Ask Showcase for a quote',art:'car',style:'water'},
 {id:'cake',shop:'Treats & Sweets Cakery',area:'Daytona Beach',topic:'Hire',name:'Custom wedding cake',note:'See the bakery’s cake options and contact it about your date and design.',url:'https://www.yourcakery.com/',action:'Ask the bakery',art:'flower',style:'sand'},
 {id:'track-tour',shop:'Daytona International Speedway',area:'Daytona Beach',topic:'Do',name:'Track tour & Hall of Fame',note:'Compare the Speedway’s tour options and check availability on the official site.',url:'https://www.daytonainternationalspeedway.com/tours/',action:'See official tour options',art:'car',pic:'museum',style:'water'},
 {id:'go-kart',pic:'lagoon',shop:'Daytona Lagoon',area:'Daytona Beach',topic:'Do',name:'Go-karts at Daytona Lagoon',note:'Get the park’s track details, operating hours, and admission options.',url:'https://daytonalagoon.com/attractions/go-karts/',action:'See the go-kart track',art:'sun',style:'sand'},
];
const groups=[
 ['weddings','Possibilities for your wedding','Weddings','heart',['All','Venues','Planners','Photography','Videography','DJs','Catering','Cakes','Florists','Décor','Rentals','Officiants','Hair & makeup']],
 ['things','From on-the-water to trackside','Things to Do','sun',['All','Parasailing','Daytona USA','Go-karts','Zip lines']],
 ['food','Places to eat and drink','Food & Drink','coffee',['All','Coffee','Restaurants','Fast food','App offers','Catering','Local shops','Gifts']],
 ['services','Find someone local for the job','Local Services','tools',['All','Car repair','Car detailing','Lawn care','Photography','Videography','Hair & makeup']],
 ['auto','Dealers, mechanics and detailing','Automotive','car',['All','Dealers','Car repair','Car detailing','Used cars','Trucks','Tires','Brakes']],
];
const events=[
 {day:'11',when:'Fri, Dec. 11 · 6–9 p.m. ET',title:'Holiday Bazaar & Santa Sightings',place:'Riverfront Esplanade',desc:'Local vendors and a holiday evening downtown.',url:'https://riverfrontshopsofdaytona.com/event/holiday-bazaar-santa-sightings/2026-12-11/',until:'2026-12-11T21:00:00-05:00'},
 {day:'12',when:'Sat, Dec. 12 · 3–7 p.m. ET',title:'Wonderland Artisan Market',place:'ONE DAYTONA',desc:'Free indoor market with local makers and holiday gifts.',url:'https://www.daytonabeach.com/event/wonderland-holiday-markets/56064/',until:'2026-12-12T19:00:00-05:00'},
 {day:'12',when:'Sat, Dec. 12 · Starts at 6 p.m. ET',title:'Daytona Beach Christmas Parade',place:'Beach Street',desc:'A free downtown parade with floats and local performers.',url:'https://www.daytonabeach.gov/1025/Christmas-Parade',until:'2026-12-12T20:00:00-05:00'},
 {day:'13',when:'Sun, Dec. 13 · 3–8 p.m. ET',title:'Midtown Sundayz',place:'Daisy Stocking Park',desc:'Free community celebration with music and activities.',url:'https://www.daytonabeach.gov/m/NewsFlash/Home/Detail/2109',until:'2026-12-13T20:00:00-05:00'}
];
const photos=[
 ['Daytona beach view','https://commons.wikimedia.org/wiki/File:Daytona_Beach_view.jpg','Keiteay','https://creativecommons.org/licenses/by/4.0/','CC BY 4.0'],
 ['Daytona Beach Boardwalk','https://commons.wikimedia.org/wiki/File:Daytona_Beach_boardwalk_looking_north.jpg','Dough4872','https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'],
 ['Daytona Lagoon','https://commons.wikimedia.org/wiki/File:DaytonaLagoon-0681.JPG','Gamweb','https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'],
 ['Motorsports Hall of Fame','https://commons.wikimedia.org/wiki/File:Car_at_the_Motorsports_Hall_of_Fame.jpg','JazzyJoeyD','https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0'],
 ['Joe’s Crab Shack on Daytona Beach Pier','https://commons.wikimedia.org/wiki/File:Joe%27s_Crab_Shack,_Daytona,_Florida.jpg','nshepheard','https://creativecommons.org/licenses/by-sa/2.0/','CC BY-SA 2.0'],

 ['Daytona Beach Pier','https://commons.wikimedia.org/wiki/File:Daytona_Beach_Pier_from_north.jpg','Dough4872','https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'],
 ['Daytona Beach Bandshell','https://commons.wikimedia.org/wiki/File:Daytona_Beach_Bandshell.jpg','Keiteay','https://creativecommons.org/licenses/by/4.0/','CC BY 4.0'],
 ['Hilton Daytona Beach','https://commons.wikimedia.org/wiki/File:Hilton_Daytona_Beach_Oceanfront_Resort.jpg','Keiteay','https://creativecommons.org/licenses/by/4.0/','CC BY 4.0'],
 ['Daytona International Speedway','https://commons.wikimedia.org/wiki/File:Daytona_Front.jpg','Knowingrazor7','https://creativecommons.org/publicdomain/zero/1.0/','CC0'],
 ['South Beach Street','https://commons.wikimedia.org/wiki/File:Sbeachst3.jpg','Recury','https://creativecommons.org/licenses/by/2.5/','CC BY 2.5']
];
const safe=(v)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const previewNavigation=(url,reviewOrigin)=>{
 if(typeof reviewOrigin==='string'&&/^https:\/\/[a-z0-9-]+\.beezio-coupon-review\.pages\.dev$/.test(reviewOrigin)&&
   url.protocol==='https:'&&['beezio.co','www.beezio.co'].includes(url.host)){
  const target=new URL(reviewOrigin);target.pathname=url.pathname;target.search=url.search;target.hash=url.hash;return target;
 }
 return url;
};
const here=(u,ref,reviewOrigin)=>{let url;try{if(typeof u!=='string')return '#';url=/^\/(?![\/\\])/.test(u)?new URL(u,'https://beezio.co'):new URL(u);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return '#';}catch{return '#';}if(url.host==='beezio.co'&&ref)for(const k of ['ref','ambassador','recruit','influencer','ic']){const v=ref.get(k);if(v&&/^[A-Za-z0-9_-]{1,64}$/.test(v))url.searchParams.set(k,v)}return safe(previewNavigation(url,reviewOrigin).toString());};
const townEventPhotos = {

 'boat-parade': {file:'events/granada-bridge',alt:'Granada Bridge over the Halifax River',credit:'Ebyabe · parade route photo · resized',source:'https://commons.wikimedia.org/wiki/File:Halifax_River_bridge_west_bank_Ormond_Beach_over01.jpg',license:'https://creativecommons.org/licenses/by-sa/3.0/',licenseLabel:'CC BY-SA 3.0'},
 'nyes-main-street': {file:'events/main-street-pier',alt:'Main Street Pier, Daytona Beach',credit:'Gamweb · archival Main Street area photo (2007) · resized',source:'https://commons.wikimedia.org/wiki/File:DaytonaBeach-Pier.jpg',license:'https://creativecommons.org/publicdomain/mark/1.0/',licenseLabel:'Public domain'},
 'rolex-24': {file:'events/rolex-24-2023',alt:'Porsche 963 during the 2023 Rolex 24',credit:'350z33 · archival race photo (2023) · resized',source:'https://commons.wikimedia.org/wiki/File:Porsche963night.jpg',license:'https://creativecommons.org/licenses/by-sa/4.0/',licenseLabel:'CC BY-SA 4.0'},
};
const editorialEvent=([id,title,place,when,desc,url,until])=>({id,title,place,when,desc,url,until});
const ottumwaIceCream={logo:'https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/logo/1796091441798-nhnwss.jpg',id:'christians-ice-cream',name:'Christian’s Ice Cream',desc:'Visit the Ottumwa ice cream shop on Beezio.',url:'https://beezio.co/store/christiansicecream'};
const sameEventTitle=(a,b)=>a.title.toLowerCase().replace(/[^a-z0-9]/g,'')===b.title.toLowerCase().replace(/[^a-z0-9]/g,'');
export function mergePublishedTownEvents(reviewed, published, now=Date.now()) {
 const native=published.filter(row=>Date.parse(row.starts)>now && Date.parse(row.until)>Date.parse(row.starts));
 const extras=reviewed.filter(row=>!native.some(event=>sameEventTitle(row,event)&&Math.abs(Date.parse(row.until)-Date.parse(event.until))<86400000));
 return [...native,...extras].sort((a,b)=>Date.parse(a.starts||a.until)-Date.parse(b.starts||b.until));
}
const eventId=x=>x.id||x.title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

// Both town entry points use the same reviewed local content and expiration dates.
export function currentReviewedTown(city, state, now=Date.now()) {
 const key=city.trim().toLowerCase().replace(/\s+/g,'-');
 if(!Object.hasOwn(cityData,key)) return null;
 const cfg=cityData[key];
 if((cfg.state||'FL')!==state) return null;
 const isDaytona=key==='daytona-beach';
 const { cityDeals, localDeals } = currentEditorialDeals(key, state, now);
 const upcoming=[...(isDaytona?events:[]),...cfg.extra.events.map(editorialEvent)]
  .filter(e=>now<Date.parse(e.until)).sort((a,b)=>Date.parse(a.until)-Date.parse(b.until))
  .map(e=>({...e,id:eventId(e)}));
 const standing={
  'ottumwa':[['godfreys','Godfrey’s Ale House','Ottumwa restaurant with a game-day menu.','https://www.godfreysalehouse.com/'],['country-kitchen','Café by Country Kitchen','Breakfast and lunch on Quincy Avenue.','https://countrykitchenrestaurants.com/ottumwa-ia/']],
  'des-moines':[['court-avenue','Court Avenue Restaurant & Brewing Co.','Local brewpub serving lunch and dinner on Court Avenue.','https://www.courtavebrew.com/']],
  'orlando':[['sushi-saint','Sushi Saint Downtown','Downtown Orlando hand roll bar.','https://www.sushisaint.com/downtown'],['tutu-tango','Café Tu Tu Tango','Small plates and local art on International Drive.','https://cafetututango.com/']],
 }[key]||[];
 const offers=cityDeals.map(d=>({id:d.id,name:d.merchant,where:city,desc:d.offer,cats:['food'],tags:[d.kind],icon:'food',url:d.url,label:'See business offer'}));
 const always=standing.map(([id,name,desc,url])=>({id,name,where:city,desc,cats:['food'],tags:['Dining'],icon:'food',url}));
 const featured=key==='ottumwa'?[{...ottumwaIceCream,where:city,cats:['food'],tags:['Ice cream','Dessert'],icon:'food',label:'Visit storefront'}]:[];
 const townBusinesses=isDaytona?places:[...featured,...new Map([...offers,...always].map(p=>[p.name,p])).values()];
 return {key,path:'/directory/'+state.toLowerCase()+'/'+key,localDeals,upcoming,townBusinesses};
}

export function groupTownFeedMarkup(markup, photoClass = 'orlando-post-grid') {
 const photos=[], compact=[];
 for (const item of markup.filter(Boolean)) (item.startsWith('<article ') ? photos : compact).push(item);
 return `<div class="${photoClass}" data-town-photo-grid${photos.length?'':' hidden'}>${photos.join('')}</div><div class="town-compact-post-grid" data-town-compact-grid${compact.length?'':' hidden'}>${compact.join('')}</div>`;
}

// A single town renderer, with state-scoped content; no unrecognized town may inherit Daytona's identity or listings.
export function townHomeModel(town='daytona-beach', identity, now=Date.now()) {
 const key=town;
 const state=identity?.state || (cityData[key]?.state || 'FL');
 const configured=Object.hasOwn(cityData,key)&&(cityData[key].state||'FL')===state?cityData[key]:undefined;
 const name=identity?.city||configured?.name||key.split('-').map(word=>word.slice(0,1).toUpperCase()+word.slice(1)).join(' ');
 const cfg=configured||{name,state,photo:null,caption:name,credits:[],extra:{deals:[],events:[]}};
 const reviewed=currentReviewedTown(name,state,now);
 const scoped=townDirectDeals(state,key,now);
 const localDeals=Array.from(new Map([...(reviewed?.localDeals||[]).filter(d=>isCorporateCouponMerchant(d.merchant)),...(scoped?.deals||[])].map(deal=>[deal.id,deal])).values());
 const upcoming=Array.from(new Map([...(reviewed?.upcoming||[]),...(townReviewedEvents(state,key,now)?.events||[]).map(row=>({...row,desc:row.description,until:row.ends}))].map(event=>[event.id,event])).values());
 return {key,state,city:name,cfg,localDeals,upcoming,townBusinesses:reviewed?.townBusinesses||[],regionalAttractions:scoped?.regionalAttractions||[],visitor:visitorMarket({city:name,state})};
}
export function mountDaytona(host, {preview=false,assetBase='./',now=Date.now(),town='daytona-beach',identity,platformDeals=[],findTowns,onEventShare,onEditorialBusinessMounts,campaignMarkers=false,reviewOrigin}={}) {
 const model=townHomeModel(town,identity,now);
 const {key,cfg,city,state}=model;
 const isDaytona=key==='daytona-beach'&&state==='FL';const unifiedTown=true; const editorial=true; const isOrlando=key==='orlando'&&state==='FL';
 const publicTown='https://beezio.co/directory/'+state.toLowerCase()+'/'+key;
 const area=new URLSearchParams({city,state}).toString();
 const PATHS={...DAYTONA_PATHS,local:'https://beezio.co/marketplace?area=local&town_shop=1&'+area+'&utm_source=beezio_town&utm_medium=site&utm_campaign='+key,deal:'https://beezio.co/deals?'+area,homes:'https://beezio.co/real-estate?'+area,events:'https://beezio.co/events?'+area,town:publicTown+'?view=directory#businesses',list:'https://beezio.co/signup?intent=community&'+area,sell:'https://beezio.co/signup?intent=sell&'+area,earn:'https://beezio.co/earn?'+area,promotions:'https://beezio.co/business/promotions?'+area};
 const townDealsPath=publicTown+'/deals';
 const townSearch='https://beezio.co/home?changeLocation=1&'+area;
 const planning=(params={})=>'https://beezio.co/local-plan?'+new URLSearchParams({city,state,...params});
 const scopedSearchUrl=(target)=>{const url=new URL(target);const from=new URLSearchParams(location.search);
  for(const k of ['ref','ambassador','recruit','influencer','ic']) {const v=from.get(k);if(v&&/^[A-Za-z0-9_-]{1,64}$/.test(v))url.searchParams.set(k,v);}
  return previewNavigation(url,reviewOrigin).href;};
 const townIndex='https://beezio.co/site-index';
 const addItem='https://beezio.co/business/products/add?'+area;
 const root=host.shadowRoot||host.attachShadow({mode:'open'});
 const photoFor=d=>{if(isAttractionPhotoHeld(d.id))return null;const entry=d.native&&townCardPhoto(d.image)?{url:d.image,alt:d.offer}:chainDealVisual(d.merchant)||((d.photo?.identity||d.photo?.brandMark||d.photo?.brandSign)&&townCardPhoto(d.photo.url)?d.photo:reviewedDealPhoto(d));return entry&&townCardPhoto(entry.url)?entry:null;};
 const pic=(f)=>safe(assetBase+f+'.webp');
 const beeURL=safe(assetBase+'beezio-bee.png');
 const bee=(className='bee-mark')=>`<img class="${className}" src="${beeURL}" width="192" height="192" alt="" aria-hidden="true">`;
 const live=(u)=>here(u,new URLSearchParams(location.search),reviewOrigin);
 const shareButton=(title,url,id='',isEvent=false)=>`<button type="button" class="share-button ${isEvent?'town-giveaway-button event-giveaway-share':''}" data-share="${safe(url)}" data-share-title="${safe(title)}" ${id?`data-share-offer="${safe(id)}"`:''} aria-label="Share ${safe(title)}">${isEvent?'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5A2.5 2.5 0 1 1 10 5.5L12 8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5L12 8Z"/></svg> Share this so people can see it better':'Share this'}</button>`;
 const beezioShare=publicTown;
 const giveawayFreeEntry=live('https://beezio.co/giveaways?market='+encodeURIComponent(key+'-'+state.toLowerCase())+'#giveaway-entry');
 const offerLink=d=>d.native?d.url:d.sharePath?'https://beezio.co'+d.sharePath:preview?PATHS.deal:d.kind===nationalOfferKind?beezioShare+'?offer='+encodeURIComponent(d.id):publicTown+'/deals/'+encodeURIComponent(d.id);
 const eventLink=e=>e.native?e.url:preview?PATHS.events:(cfg.extra.events.some(row=>row[0]===eventId(e))||e.path)?publicTown+'/events/'+encodeURIComponent(eventId(e)):beezioShare+'?event='+encodeURIComponent(eventId(e));
 const offerPreview=(kind,id)=>'?city='+encodeURIComponent(key)+'&'+kind+'='+encodeURIComponent(id);
 const activeGoods=(isDaytona?goods:[]).filter(x=>!x.until||now<Date.parse(x.until));
 const ownerKey='beezio.town.saved.v1.'+key;
 let saved=new Set();
 try{const prior=JSON.parse(localStorage.getItem(ownerKey)||'[]');if(Array.isArray(prior))saved=new Set(prior.filter(id=>activeGoods.some(x=>x.id===id)));}catch{}
 const smallGoods=(p)=>activeGoods.filter(g=>g.shop===p.name).map(g=>`<a class="item-inline" href="${live(g.url)}"><span>${g.name}</span><span>${g.price||'See details'}</span></a>`).join('');
 const marketCard=(g)=>`<article class="market-item"><div class="item-art ${g.style}" aria-hidden="true">${g.pic?`<img src="${pic(g.pic)}" alt="" width="600" height="390" loading="lazy">`:`<span>${icon(g.art)}</span><i>${g.topic==='Shop'?'DAYTONA FIND':g.topic==='Eat'?'LOCAL MENU':g.topic==='Hire'?'LOCAL SERVICE':'GO EXPLORE'}</i>`}${g.caption?`<small class="shot-caption">${g.caption}</small>`:''}</div><div class="item-info"><p class="item-merchant">${g.shop}</p><h3>${g.name}</h3><p class="item-area">${g.area}</p><p>${g.note}</p><div class="item-price">${g.price||'See business for details'}</div><div class="item-actions"><a class="text-link" href="${live(g.url)}">${g.action}</a><button class="save-item" type="button" data-save="${g.id}" aria-pressed="${saved.has(g.id)}" aria-label="${saved.has(g.id)?'Remove':'Save'} ${g.name}">${icon('heart')} ${saved.has(g.id)?'Saved':'Save'}</button>${shareButton(g.name,g.url)}</div></div></article>`;
 const featured=(row, image, alt)=>`<article class="featured"><img src="${pic(image)}" alt="${safe(alt)}" loading="lazy" width="700" height="420"><div class="feature-body"><span class="flag">${row.id==='hilton'?'WEDDING VENUE':'THINGS TO DO'}</span><h3>${row.name}</h3><p>${row.desc}</p><a class="text-link" href="${live(row.url)}">${row.label}</a></div></article>`;
 const card=(p)=>`<article class="listing"><div class="symbol ${p.cats[0]}">${icon(p.icon)}</div><div><p class="location">${p.where}</p><h4>${p.name}</h4><p>${p.desc}</p> ${smallGoods(p)?`<div class="item-shelf"><strong>What you can get</strong>${smallGoods(p)}</div>`:''}<div class="tags">${p.tags.map(t=>`<span>${t}</span>`).join('')}</div><a class="text-link" href="${live(p.url)}">${p.label||'Visit official website'}</a> ${shareButton(p.name,p.url)}</div></article>`;
 let {localDeals}=model; const {upcoming:reviewedEvents,townBusinesses}=model;
 let activeEvents=reviewedEvents;
 let liveDeals=platformDeals.filter(d=>d&&/^\/deals\/[0-9a-f-]{36}$/i.test(d.href)&&Number.isFinite(d.ends)&&d.ends>now).map(d=>({id:'beezio-'+d.id,merchant:'Beezio local listing',offer:d.title,art:'Local deal',kind:'On Beezio',theme:'gold',merchArt:'tag',sub:city+' · On Beezio',terms:'See the Beezio listing for terms and availability.',url:'https://beezio.co'+d.href,image:d.image,endsAt:new Date(d.ends).toISOString(),native:true}));
 const officialPicks=(isOrlando?orlandoOfficialPicks(key,now):[]).filter(group=>!group.listing);
 const officialSections=officialPicks.map(group=>`<section class="orlando-official orlando-official-${group.color}" aria-label="${safe(group.label)}">
   <p class="kicker">${group.listing?'FROM THE SOURCE · CONTACT DIRECT':'PLAN AN EVENT'}</p><h2>${safe(group.label)}</h2>
   ${group.listing?'<p>See photos, current price and availability on the listing site. No Beezio checkout.</p>':''}
   ${group.color==='venues'?'<p>Find a venue or browse Orlando vendors by specialty. Contact each business directly for prices and availability.</p>':''}
   <ul class="orlando-directory-links">${group.items.map(item=>`<li><a class="text-link" rel="noopener" href="${safe(item.url)}">${safe(item.title)} ↗</a> <small>${safe(item.provider)} · ${safe(item.text)}</small></li>`).join('')}</ul>
   ${group.color==='venues'?`<nav class="orlando-post-grid" aria-label="Orlando wedding specialties">${[
     ['venue','More venues'],['catering','Catering'],['photos','Photography & video'],['music','DJs & entertainment'],['flowers','Florists'],['cakes','Cakes & bakeries'],
   ].map(([vendor,label])=>`<a class="button outline" href="${live(planning({plan:'wedding',vendor}))}">${label}</a>`).join('')}</nav>`:''}
 </section>`).join('');
 const townSearchMarkup=`<form class="town-search feed-search" role="search" data-town-search><label for="town-needle">Find it in ${safe(city)}</label><div><input type="search" id="town-needle" name="q" placeholder="Find products &amp; local stores" autocomplete="off" required><button type="submit">Search</button></div></form>`;
 const sourcedTownHero=townHeroPhotos[key+'-'+state.toLowerCase()]||null;
 const hero=cfg.photo?{url:pic(isOrlando?'orlando-day-cc':cfg.photo),alt:isOrlando?'Lake Eola Park and downtown Orlando in daylight':cfg.caption,caption:isOrlando?'Lake Eola Park · Orlando':cfg.caption}:sourcedTownHero||(model.visitor?{url:'/tourism/'+model.visitor.photo+'.webp',alt:model.visitor.alt,caption:model.visitor.alt,source:model.visitor.source,credit:model.visitor.credit,license:model.visitor.license}:null);
 const cityLink=live(PATHS.town);
 const heroMarkup=(photo)=>photo&&townCardPhoto(photo.url)?`<img src="${safe(photo.url)}" alt="${safe(photo.alt||city)}" width="1360" height="1020" fetchpriority="high"><a href="${cityLink}">Explore ${safe(city)} ↗</a><small>${safe(photo.caption||photo.alt||city)}${photo.source?` · <a href="${safe(photo.source)}">${safe(photo.credit||'Photo source')}</a> · <a href="${safe(photo.license)}">License</a>`:''}</small>`:`<div class="town-photo-links"><strong>Explore ${safe(city)}</strong><a href="${cityLink}">Browse local businesses ↗</a><a href="${live(townDealsPath)}">See daily deals ↗</a><a href="${live(planning({plan:'wedding'}))}">Plan an event ↗</a></div>`;
 const mainStreetIllustration={url:'/main-street/main-street.jpg',alt:'Illustrative Main Street with independent brick storefronts',caption:'Main Street illustration'};
 // Keep the town's actual, approved photo in the masthead. An illustration is
 // only the last resort when no local image is available or loads successfully.
 const failedTownHeroPhotos=new Set();
 const chooseTownHero=(photo)=>[photo,hero,sourcedTownHero,mainStreetIllustration].find(candidate=>candidate&&townCardPhoto(candidate.url)&&!failedTownHeroPhotos.has(candidate.url));
 const townMosaic=`<div class="editorial-sun-photo" data-town-brand-hero data-town-hero>${heroMarkup(chooseTownHero())}</div>`;
 let displayDeals=[...liveDeals,...localDeals];
 const marketDoor=`<section class="market-door" id="main-street-products" tabindex="-1" aria-labelledby="market-door-heading"><div class="market-door-head"><div><h2 id="market-door-heading">Shop Local</h2><p>Products from your hometown’s own stores.</p></div><a class="text-link" href="${live(PATHS.local)}">See all products →</a></div>${unifiedTown?'<div data-town-marketplace-picks></div>':''}</section>`;
 const discoveryMenus=`<details class="feed-category-menu"><summary>Browse by business category</summary><div>
 ${[['restaurants','Restaurants'],['retail','Shopping'],['services','Local services'],['automotive','Automotive'],['vehicles','Dealerships'],['things-to-do','Things to do']].map(([value,label])=>`<a class="button outline" href="${live(planning({category:value}))}">${label}</a>`).join('')}</div></details>
 <details class="feed-category-menu"><summary>Plan a wedding, prom or birthday</summary><div>
 ${[['wedding','Wedding'],['prom','Prom'],['birthday','Birthday'],['event','Other event']].map(([value,label])=>`<a class="button outline" href="${live(planning({plan:value}))}">${label} planner</a>`).join('')}</div></details>`;
 root.innerHTML=`<style>${townBaseStyles}\n${townTabletStyles}</style>
 ${`<style data-town-showcase>${townShowcaseStyles}
${townHomeBodyStyles}
${townSavingsStyles}
${giveawayDiscoveryStyles}
${mainStreetStyles}
${visitorStyles}
${editorial?orlandoEditorialStyles:''}
${approvedStyles}</style>`}
 <section class="market unified-town-layout town-standard-dark town-main-street${editorial?' town-editorial town-sunlight':''}" aria-label="Beezio ${safe(city)} market">
 ${preview?'<div class="preview-note">PRIVATE PREVIEW <span>Live Beezio is unchanged.</span></div>':''}
 ${preview?`<nav class="pilot-cities" aria-label="Preview towns"><span>PREVIEW TOWNS</span>${Object.entries(cityData).map(([id,o])=>`<a href="?city=${id}" ${id===key?'aria-current="page"':''}>${o.name}</a>`).join('')}</nav>`:''}
 <header class="bar"><a aria-label="Beezio home" class="logo" href="${live('https://beezio.co/')}"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2 22 8v10l-10 6L2 18V8Z" stroke="#d29b00" stroke-width="2"/></svg><span class="main-street-wordmark">beezio<span class="main-street-dot">.</span></span></a><div class="town-tools">${unifiedTown&&findTowns?`<details class="main-street-area-picker"><summary>${icon('pin')}<span>Shopping in<br><strong>${safe(city)}, ${safe(state)}</strong></span></summary><form class="orlando-town-chooser" data-town-chooser role="search" aria-label="Change town or ZIP"><label for="town-zip-entry">Change town or ZIP</label><div><input id="town-zip-entry" name="town" type="search" placeholder="City or ZIP" maxlength="80" required autocomplete="off"><button type="submit">Go</button></div><div class="orlando-town-result" data-town-result aria-live="polite" hidden></div></form></details>`:`<a class="locality" href="${live(townSearch)}">${icon('pin')} Change town or ZIP</a><a class="text-link town-index" href="${live(townIndex)}">All towns</a>`}</div><div class="main-street-header-search">${townSearchMarkup}</div><nav class="main-street-header-links" aria-label="Account and seller tools"><a href="${live(PATHS.sell)}">Sell free</a>${paymentsAvailable ? `<a class="main-street-cart" href="${live('https://beezio.co/cart')}">Cart (<span data-town-cart-count>0</span>)</a>` : ''}<a href="${live('https://beezio.co/auth/login')}">Sign in</a></nav></header>
 <nav class="main-street-topnav" aria-label="Shopping navigation">${[['Daily Deals','main-street-deals',townDealsPath],['Shop Local','main-street-products',PATHS.local],['Marketplace','',PATHS.nationwide],['Things to Do','','https://beezio.co/national-deals#travel-deals']].map(([label,id,url],i)=>`<a href="${live(url)}" ${id?`data-section="${id}"`:''} ${i===0?'aria-current="true"':''}>${label}</a>`).join('')}</nav>
 <header class="feed-mast"><div class="town-standard-hero"><div class="feed-welcome"><p class="kicker">${icon('pin')} ${safe(city)}, ${safe(state)}</p><h1>${MAIN_STREET_HEADLINE}</h1><p class="main-street-tagline">${MAIN_STREET_TAGLINE}</p><p>Find great deals. Discover local businesses. Shop independent sellers nationwide.</p><div class="feed-top-actions orlando-header-actions"><a class="button primary" data-section="main-street-deals" href="${live(townDealsPath)}">Explore Daily Deals</a><a class="button ghost" href="${live(PATHS.local)}">Shop Local</a></div><p class="main-street-merchant"><a href="#promote" data-section="promote">Own a business? List or claim your business →</a></p></div>${townMosaic}</div></header>
 <div class="main-street-promise"><span aria-hidden="true">♥</span><strong>${MAIN_STREET_TAGLINE} Keep more of your spending in your community.</strong></div>
 <div id="main-street-deals" tabindex="-1" class="daytona-first-deals town-home-board" data-daytona-first-deals hidden></div>
 <section id="main-street-featured" class="main-street-featured" tabindex="-1"><div data-town-featured-mount></div></section>
  ${unifiedTown?`<div data-town-marketplace-anchor></div><div data-town-marketplace-section>${marketDoor}</div>`:''}
 <section class="main-street-shops" id="main-street-shops" tabindex="-1"><div class="orlando-section-head"><h2>Local stores in ${safe(city)}</h2><a class="text-link" href="${live(publicTown+'?view=directory&category=retail#businesses')}">See all stores →</a></div>

 <p class="main-street-subtitle">Discover nearby shops and independent storefronts.</p><div data-town-local-storefronts></div><a class="main-street-list-link" href="${live(PATHS.list)}">Add your business free →</a></section>
 <section id="main-street-dining" tabindex="-1" class="main-street-dining"><div class="orlando-section-head"><h2>Restaurants in ${safe(city)}</h2><a class="text-link" href="${live(publicTown+'?view=directory&category=restaurants#businesses')}">Browse restaurants →</a></div><p class="main-street-subtitle">Find local favorites, menus and dining specials.</p><div data-town-local-restaurants></div></section>

 <section class="main-street-around" id="main-street-around" tabindex="-1"><h2>Local Guide</h2><p>Discover things to do and the people who make ${safe(city)} feel like home.</p><div class="main-street-around-grid">${[
 ['Events',"See what’s happening",4,PATHS.events],
 ['Things to do','Find nearby attractions',4,'https://beezio.co/things-to-do?'+area],
 ['Local services','Find nearby professionals',3,planning({category:'services'})]
 ].map(([title,desc,image,url])=>`<a href="${live(url)}"><img src="/main-street/town-${image}.jpg" loading="lazy" alt="" width="480" height="300"><span><strong>${title}</strong><small>${desc}</small></span></a>`).join('')}</div><small class="main-street-image-credit">Illustrative category images</small></section>
 <section class="main-street-national-links"><h2>National savings &amp; shopping</h2><p>More ways to save and shop from anywhere, even when local offers are limited.</p><div class="main-street-national-row"><a href="${live('https://beezio.co/national-deals')}">${icon('tag')}<span><strong>National offers</strong><small>Browse national savings</small></span></a><a href="${live(PATHS.nationwide)}">${icon('bag')}<span><strong>Nationwide marketplace</strong><small>Products that can ship to you</small></span></a></div></section>

 <div class="feed-sticky">${editorial?'':townSearchMarkup}
 <nav class="feed-tabs" aria-label="Feed filters"><a class="market-tab" href="${live(PATHS.local)}">${icon('bag')} Marketplace</a>${[['All','All'],['Deals','Daily Deals'],['Businesses','Local Businesses'],['Events','Events'],['Saved','Saved']].map(([key,label],i)=>`<button type="button" data-feed-tab="${key}" aria-pressed="${i===0}">${label}</button>`).join('')}</nav></div>
 <main class="wrap town-home-body">

 ${editorial?'':'<div class="town-home-featured"><div data-town-today-spotlight></div></div>'}


 ${unifiedTown?'':marketDoor}
 ${unifiedTown?`<details class="orlando-more-filters"><summary>Categories &amp; event planning</summary>${discoveryMenus}</details>`:discoveryMenus}
 <section class="section search-results" id="town-search-results" aria-label="Search results" tabindex="-1" hidden><div class="section-header"><div><p class="kicker">FIND IT IN ${safe(city.toUpperCase())}</p><h2 data-search-heading>Search results</h2></div><button type="button" class="button outline" data-close-search>Clear search</button></div><div data-search-results aria-live="polite"></div></section>
 <section id="daytona-feed" class="feed-section town-home-board" tabindex="-1" aria-label="${safe(city)} town feed">
 <div class="feed-topline town-home-feed-heading"><div>${unifiedTown?'':'<p class="kicker">LOCAL DEALS · BUSINESSES · EVENTS</p>'}<h2 data-feed-title>${safe(city)} Local</h2></div><a class="text-link" href="${live(PATHS.town)}">Browse local businesses</a></div>
 <div data-feed-content></div></section>
 ${editorial?'<div class="town-home-featured"><div data-town-today-spotlight></div></div>':''}

 ${editorial?'<div data-editorial-inventory-anchor></div><div class="editorial-inventory" data-editorial-inventory>':''}
 ${unifiedTown?'<details class="main-street-secondary"><summary>More official savings sources</summary><div data-town-savings data-local-count="0"></div></details>':''}
 <details class="main-street-secondary"><summary>More local listings &amp; places to stay</summary>
 <section class="daytona-lodging" id="daytona-places-to-stay" aria-labelledby="daytona-lodging-heading" tabindex="-1">
 <div class="orlando-section-head"><h2 id="daytona-lodging-heading">Lodging</h2>
 <a class="text-link" href="${live('https://beezio.co/stores?directoryCategory=things-to-do&q=hotel&scope=local&'+area)}">Places to stay</a></div>
 <div data-lodging-coupon-cards></div><div data-daytona-stays></div>
 </section>
 <section class="daytona-nearby-inventory" aria-label="${safe(city)} homes, land, cars, trucks and rentals">
 <div class="orlando-section-head"><h2>Homes, Land, Cars, Trucks &amp; Rentals</h2></div>
 <nav class="orlando-local-links town-home-realty" aria-label="Browse ${safe(city)} listings">
 <a href="${live(PATHS.homes)}">${icon('house')}<span><strong>Homes &amp; land</strong></span></a>
 <a href="${live('https://beezio.co/vehicles?'+area)}">${icon('car')}<span><strong>Cars &amp; trucks</strong></span></a>
 <a href="${live(PATHS.homes+'&category=rentals')}">${icon('pin')}<span><strong>Rentals</strong></span></a>
 </nav>
 <div data-town-classified-picks></div>
 <div data-town-sourced-listings></div>
 </section>

 </details>
 <section class="main-street-national" id="main-street-nationwide"><div data-town-national-products></div></section>
 <section class="orlando-local-section" data-attraction-coupon-section hidden><div class="orlando-section-head"><h2>Attractions · Deals &amp; savings</h2></div><div data-attraction-coupon-cards></div></section>${officialSections}<div data-town-visitor-guide></div><p class="orlando-other-businesses"><a class="text-link" href="${live(PATHS.town)}">Browse more ${safe(city)} businesses</a></p>
 ${editorial?'</div>':''}
<div class="town-home-footer-panels">
 <section id="sell-a-product" class="section" tabindex="-1"><div class="how-panel"><p class="kicker">FOR EVERYDAY SELLERS</p><h2>Sell an item on Beezio</h2><p>Start with one item. Add photos, a price and pickup or shipping options, then publish and share. No paid storefront needed.</p><div class="how-actions"><a class="button primary" href="${live(PATHS.sell)}">Start selling free</a><a class="button outline" href="${live(addItem)}">Add a product</a>${unifiedTown?`<a class="button ghost" href="${live(PATHS.earn)}">Earn with Beezio</a>`:''}</div></div></section>

 <section id="promote" class="section" tabindex="-1"><aside class="ad-example" id="featured-example" hidden><span class="ad-label">SPONSORED · SAMPLE</span><strong>Your business in the town feed</strong><p>A labeled spotlight can take a shopper to a product, menu, or quote.</p><button class="button outline" type="button" data-dismiss-example>Hide example</button></aside><aside class="ad-example" id="deal-example" hidden><span class="ad-label">PROMOTED · SAMPLE</span><strong>Your offer in the town feed</strong><p>Offer amount, dates, a link, and a shareable card. This sample is not redeemable.</p><button class="button outline" type="button" data-dismiss-example>Hide example</button></aside><div class="promote"><div><p class="kicker">FOR ${safe(city.toUpperCase())} BUSINESSES</p><h2>Beezio. It’s your store.</h2><p>Help shoppers in ${safe(city)} discover your business without having to sell online. Or open a free storefront, keep your own brand, set prices and sell locally or nationwide with pickup or shipping where offered. Optional local promotional upgrades are separate.</p><ol class="main-street-steps"><li>List or claim your business in your town.</li><li>Customize your free online store with your name, logo and photos.</li><li>Add products, prices, stock, pickup or shipping.</li><li>Save your listings and publish when ready.</li></ol><div class="how-actions"><a class="button primary" href="${live(PATHS.list)}">List your business free</a><a class="button outline" href="${live(PATHS.town)}">Find &amp; claim your business</a><a class="button ghost" href="${live(PATHS.sell)}">Open a free store</a><a class="button ghost" href="${live(PATHS.promotions)}">Local promotions</a></div></div><details class="placement-menu"><summary>Optional ways to stand out</summary><div><strong>Featured Business</strong><span>Show shoppers what you offer, with a link to your product, menu, or quote page.</span>${preview?'<button type="button" data-ad-example="featured-example">Preview featured spot</button>':''}</div><div><strong>Promoted Daily Deal</strong><span>Give local shoppers a reason to stop by with a special they can share.</span>${preview?'<button type="button" data-ad-example="deal-example">Preview promoted deal</button>':''}</div><p class="placement-note">Interested in featured placement? <a class="text-link" href="mailto:support@beezio.co?subject=Beezio%20advertising%20inquiry">Ask about advertising</a>. No payment required now. Chambers of Commerce: <a class="text-link" href="mailto:support@beezio.co?subject=Main%20Street%20Chamber%20Partnership">contact Beezio</a>.</p></details></div></section>
 <div data-town-publish-links></div>
</div>
 <dialog class="share-dialog" aria-labelledby="share-title"><div class="share-poster"><b>Beezio <span>SHOP LOCAL</span></b><div data-share-photo hidden></div><p data-poster-type></p><h2 id="share-title"></h2><strong data-poster-merchant></strong><p data-poster-terms></p><p data-beezio-signoff class="beezio-share-signoff" hidden>${shareSignoff}</p></div><div class="share-tools"><label for="share-url">Link to share</label><div class="share-link-row"><input id="share-url" readonly><button type="button" data-copy-share class="button primary">Copy link</button></div><p data-share-note></p><a data-exact-preview hidden class="text-link">Open this exact card privately</a><p data-share-status role="status"></p>${NATIONAL_GIVEAWAY_PUBLIC_ACTIVE?`<div class="share-giveaway-info"><a class="text-link" href="${giveawayFreeEntry}">🎁 Giveaway entry &amp; official rules</a></div>`:''}<details class="share-caption-preview" data-caption-preview hidden><summary>View share text</summary><textarea aria-label="Share text" data-caption-text readonly rows="4"></textarea></details><div class="share-controls"><button type="button" data-copy-caption class="button outline" hidden>Copy deal and link</button><button type="button" data-system-share class="button outline">Share…</button><button type="button" data-download-share class="button outline" hidden>Download deal card</button><button type="button" data-close-share class="button outline">Close</button></div></div></dialog>
 </main><footer><div><a class="logo" href="https://beezio.co/">${bee()} Beezio</a><p>Shop local, sell everywhere.</p><a class="text-link town-index-footer" href="${live(townIndex)}">Site Index</a></div><details><summary>Photo credits</summary><p>Photos resized for this page.</p><ul>${(isDaytona?photos:cfg.credits).concat(isOrlando?[['Lake Eola Park in daylight','https://commons.wikimedia.org/wiki/File:Lake-eola-park-orlando-florida.jpg','OrlandoThings.com','https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0'],['Harry P. Leu Gardens','https://commons.wikimedia.org/wiki/File:Harry_P_Leu_Gardens_(9059614612).jpg','KimonBerlin','https://creativecommons.org/licenses/by-sa/2.0/','CC BY-SA 2.0']]:[]).map(([n,u,a,l,txt])=>`<li><a href="${u}">${n}</a> by ${a} · <a href="${l}">${txt}</a></li>`).join('')}</ul></details></footer>
 </section>`;
 const townChooser=root.querySelector('[data-town-chooser]');
 if(townChooser){
  const townResult=townChooser.querySelector('[data-town-result]');
  const submit=townChooser.querySelector('button');
  townChooser.addEventListener('submit',async event=>{
   event.preventDefault();
   const value=townChooser.elements.town.value.trim();
   if(!value||submit.disabled)return;
   submit.disabled=true;townResult.hidden=false;townResult.textContent='Searching…';
   try{
    const options=await findTowns(value);
    const townLink=place=>scopedSearchUrl('https://beezio.co/home?'+new URLSearchParams({city:place.city,state:place.state,...(place.zip?{zip:place.zip}:{})}));
    if(options.length===1){location.assign(townLink(options[0]));return;}
    townResult.replaceChildren();
    if(!options.length){townResult.textContent='No match. Try a city and state or a ZIP code.';return;}
    for(const place of options.slice(0,8)){
     const link=document.createElement('a');link.href=townLink(place);link.textContent=[place.city,place.state,place.zip].filter(Boolean).join(', ');townResult.append(link);
    }
    townResult.querySelector('a')?.focus();
   }catch{townResult.textContent='Town search unavailable. Please try again.';}
   finally{submit.disabled=false;}
  });
 }
 const selectGroup=id=>{
  const g=root.getElementById(id);
  if(!g?.classList.contains('group'))return null;
  for(const panel of root.querySelectorAll('.group'))panel.hidden=panel!==g;
  for(const link of root.querySelectorAll('.business-menu a')){if(link.dataset.group===id)link.setAttribute('aria-current','true');else link.removeAttribute('aria-current');}
  return g;
 };
 const post=(type,record)=>({type,record});
 const byGood=id=>activeGoods.find(x=>x.id===id);
 const byDeal=id=>displayDeals.find(x=>x.id===id);
 const businesses=[byGood('sand-dollar'),byGood('car-detail'),byGood('copper-biscuit'),byGood('cake'),byGood('track-tour'),byGood('go-kart'),byGood('local-honey'),byGood('chocolate-bar')].filter(Boolean);
 const plusBusinesses=(isDaytona?townBusinesses.filter(x=>['joes','parasail','zip','kia','planner','dj'].includes(x.id)):townBusinesses).map(x=>({id:x.id,name:x.name,shop:x.where,note:x.desc,action:x.label||'Visit business',url:x.url,phone:x.phone,pic:x.pic,art:x.icon,topic:'Hire'}));
 const toRegionalDeals=rows=>rows.map(d=>({id:d.id,merchant:d.merchant,offer:d.title,terms:d.description,art:d.priceLabel,kind:'attraction',publicCoupon:true,sub:[d.destination.city+', '+d.destination.state,d.availabilityLabel,d.expiryKind==='review'&&d.merchantEndsAt?'Ends '+new Intl.DateTimeFormat('en-US',{timeZone:d.timezone,dateStyle:'medium'}).format(Date.parse(d.merchantEndsAt)-1):undefined,(d.expiryKind==='review'?'Recheck by ':'Ends ')+new Intl.DateTimeFormat('en-US',{timeZone:d.timezone,dateStyle:'medium'}).format(d.ends-1),d.audience==='resident-only'?'Resident eligibility required':''].filter(Boolean).join(' · '),endsAt:d.endsAt,url:d.sourceUrl,sharePath:'/directory/'+d.destination.state.toLowerCase()+'/'+d.destination.city.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'/deals/'+d.id,photo:reviewedDealPhoto({id:d.id,offer:d.title})}));
 let regionalDeals=toRegionalDeals(model.regionalAttractions||[]);
 let allDeals=displayDeals.map(x=>post('Deals',x));
 const allBusinesses=[...businesses,...plusBusinesses].map(x=>post('Businesses',x));
 const eventRows=()=>isOrlando&&activeEvents.length>2?[activeEvents[0],...activeEvents.slice(1).filter(x=>x.id==='dazzling-nights'),...activeEvents.slice(1).filter(x=>x.id!=='dazzling-nights')]:activeEvents;
 const allEvents=()=>{
  const seen=new Set();
  return eventRows().filter(x=>{
   const key=townCardPhoto(x.photo)||(isDaytona?townEventPhotos[x.id]?.file:undefined);
   if(!key||seen.has(key))return false;
   seen.add(key);return true;
  }).map(x=>post('Events',x));
 };
 const failedFeedPhotos=new Set();
 const canDrawCoupon = _d => false;
 const canShowDeal = d => canDrawCoupon(d) || Boolean(photoFor(d) && !failedFeedPhotos.has(d.id));
 const couponGraphic = d => `<figure class="post-media town-coupon-graphic" data-coupon-graphic><a href="${live(d.url)}" aria-label="${safe(dealTitle(d))}"><span class="coupon-illustration">${couponIllustration(d.kind)}</span><strong>${safe(d.art)}</strong><span class="coupon-merchant">${safe(d.merchant)}</span></a><figcaption>Public offer · Beezio graphic</figcaption></figure>`;

 let selectedMerchant='';
 let feedMode='All';
 function feedArt(src,alt,contain=false,context=''){return `<figure class="post-media ${contain?'product-photo':''}"><img src="${src}" alt="${safe(alt)}" width="640" height="430" loading="lazy">${context?`<figcaption>${safe(context)}</figcaption>`:''}</figure>`;}
 function renderPost({type,record:x}){
  const deals=type==='Deals',evt=type==='Events';
  const tag=deals?(x.publicCoupon?'PUBLIC COUPON':'BEEZIO DAILY DEAL'):evt?'LOCAL EVENT':'LOCAL BUSINESS';
  const name=deals?dealTitle(x):(x.name||x.title);
  const merchant=deals?x.merchant:evt?x.place:x.shop;
  const meta=evt?x.when:deals?x.sub:x.area||'';
  const desc=deals?x.terms:x.note||x.desc;
  const chain=deals?nationalCouponArt(x.id):null;
  const campaignId=deals&&!preview&&campaignMarkers?nativeDealCampaignMarker(x):undefined;
  const measuredAction=campaignId?' data-campaign-action':'';
  const restaurantPhoto=deals?photoFor(x):null;
  const localEventPhoto=evt && !x.native && isDaytona ? townEventPhotos[x.id] : undefined;
  const eventMedia=!evt?'':localEventPhoto
    ? `<figure class="post-media"><img src="${pic(localEventPhoto.file)}" alt="${safe(localEventPhoto.alt)}" width="640" height="430" loading="lazy"><figcaption><a href="${safe(localEventPhoto.source)}">Photo: ${safe(localEventPhoto.credit)}</a> · <a href="${safe(localEventPhoto.license)}">${localEventPhoto.licenseLabel}</a></figcaption></figure>`
    : (townCardPhoto(x.photo)?feedArt(safe(x.photo),x.title):'');
  const chosenHero=deals?(restaurantPhoto&&!failedFeedPhotos.has(x.id)?`<figure class="post-media restaurant-photo"><a class="post-photo-offer"${measuredAction} href="${live(x.url)}" aria-label="${safe(name)}"><img src="${safe(restaurantPhoto.url)}" alt="${safe(restaurantPhoto.alt)}" width="640" height="390" loading="lazy"></a>${restaurantPhoto.source?`<figcaption class="bz-image-credit"><details><summary>Image credit</summary><div class="bz-credit-full"><a href="${safe(restaurantPhoto.source)}" rel="noreferrer">${restaurantPhoto.brandMark?'Logo':restaurantPhoto.brandSign?'Brand sign photo':'Photo'}: ${safe(restaurantPhoto.credit||x.merchant)}</a>${restaurantPhoto.license?` · <a href="${safe(restaurantPhoto.license)}" rel="noreferrer">${safe(restaurantPhoto.licenseLabel||'Photo license')}</a>`: " "}</div></details></figcaption>`:''}</figure>`:canDrawCoupon(x)?couponGraphic(x):''):evt?eventMedia:x.pic&&!/neighborhood photo|area photo/i.test(x.caption||'')?feedArt(pic(x.pic),x.caption||x.shop,false,x.caption||''):'';
  if(!chosenHero || (failedFeedPhotos.has(x.id)&&!(deals&&canDrawCoupon(x))))return '';
  const hero=deals ? chosenHero : `<div class="town-media-frame">${chosenHero}</div>`;
  const price=x.price;
  const eventDate=evt&&!/^Through\b/i.test(meta)&&/\b([A-Z][a-z]{2})\.? (\d{1,2})\b/.exec(meta);
  const avatar=deals && !chain && restaurantPhoto?.identity && !restaurantPhoto.brandMark && !restaurantPhoto.brandSign && !failedFeedPhotos.has(x.id) ? `<span class="post-avatar"><img src="${safe(restaurantPhoto.url)}" alt="" width="28" height="28" loading="lazy"></span>` : deals && !chain ? '' : chain?' ':eventDate?'<span class="post-date" aria-hidden="true"><span>'+safe(eventDate[1])+'</span><b>'+safe(eventDate[2])+'</b></span>':'<span class="post-avatar">'+(deals?bee():icon(evt?'calendar':x.art||'pin'))+'</span>';
  const label=deals?(x.app?'Check official offers':'Get the deal'):evt?'Event details':x.action;
  const savedItem=!evt&&!deals&&activeGoods.some(i=>i.id===x.id);
  const identity=(!evt&&!deals&&!preview&&onEditorialBusinessMounts)?townEditorialBusinessPath(key+'-'+state.toLowerCase(),x.id):null;
  const mount=identity?'<div class="editorial-business-reactions" data-editorial-business-actions="'+safe(x.id)+'" data-business-name="'+safe(x.id==='go-kart'?'Daytona Lagoon':x.id==='copper-biscuit'?'Copperline Coffee':name)+'"></div>':'';
  if(deals) return `<article ${campaignId?'data-campaign-id="'+safe(campaignId)+'"':''} ${chain?'data-national-coupon':''} data-feed-photo-id="${safe(x.id)}" data-coupon-placement="${couponPlacement(x.kind)}" class="feed-post deal-post deal-flyer" id="deal-post-${safe(x.id)}" tabindex="-1">
    <div class="deal-flyer-main"><div class="post-copy"><p class="deal-flyer-merchant">${safe(merchant)}</p><h3>${safe(name)}</h3>${meta?`<p class="deal-flyer-date">${safe(meta)}</p>`:''}<p class="deal-flyer-summary">${safe(desc)}</p><details class="deal-flyer-phone-terms"><summary>Eligibility &amp; terms</summary><p>${safe(desc)}</p></details></div>${hero}</div>
    <div class="post-actions"><a class="button primary"${measuredAction} href="${live(x.url)}" aria-label="${safe('See official offer · '+name)}">Get the deal</a>${!preview&&!x.native&&x.sharePath?`<a class="text-link" href="${live(x.sharePath)}">Terms &amp; details</a>`:''}${shareButton(name,offerLink(x),x.id,supportedLocalShareUrl(offerLink(x)))}</div></article>`;
  return `<article ${chain?'data-national-coupon':''} data-feed-photo-id="${safe(x.id)}" class="feed-post ${deals?'deal-post':evt?'event-post':'business-post'}" id="${deals?'deal-':evt?'event-':''}post-${safe(evt?eventId(x):x.id)}" tabindex="-1"><div class="post-by">${avatar}<div><strong>${safe(merchant)}</strong><small>${tag}${meta?' · '+safe(meta):''}</small></div></div>${hero}<div class="post-copy"><h3>${safe(name)}</h3>${price?`<p class="post-price">${safe(price)}</p>`:''}<p>${safe(desc)}</p></div><div class="post-actions"><a class="button primary" href="${live(x.url)}" aria-label="${safe(label+' · '+name)}">${safe(label)}</a>${x.phone&&/^\+1\d{10}$/.test(x.phone)?`<a class="text-link" href="tel:${safe(x.phone)}">Call the restaurant</a>`:''}${!preview && !x.native && (deals && x.kind!==nationalOfferKind || evt && (cfg.extra.events.some(row=>row[0]===eventId(x))||x.path))?`<a class="text-link" href="${live(evt?eventLink(x):offerLink(x))}">On Beezio</a>`:''}${evt?`<span data-event-key="${eventId(x)}">${shareButton(name,eventLink(x),'',true)}</span>`:shareButton(name,deals?offerLink(x):x.url,deals?x.id:'',deals&&supportedLocalShareUrl(offerLink(x)))}${mount}${savedItem?`<button class="save-item" type="button" data-save="${x.id}" aria-pressed="${saved.has(x.id)}" aria-label="${saved.has(x.id)?'Remove':'Save'} ${safe(name)}">${icon('heart')} ${saved.has(x.id)?'Saved':'Save'}</button>`:''}</div></article>`;
 }
 const feedContent=root.querySelector('[data-feed-content]');
 const updateEditorialBusinessMounts=()=>onEditorialBusinessMounts?.([...feedContent.querySelectorAll('[data-editorial-business-actions]')].flatMap(element=>{
  const id=element.dataset.editorialBusinessActions;
  const path=townEditorialBusinessPath(key+'-'+state.toLowerCase(),id);
  return path?[{element,id,path,title:element.dataset.businessName}]:[];
 }));
 const firstDeals=root.querySelector('[data-daytona-first-deals]');
 const marketplaceAnchor=root.querySelector('[data-town-marketplace-anchor]');
 const marketplaceSection=root.querySelector('[data-town-marketplace-section]');
 const inventoryAnchor=root.querySelector('[data-editorial-inventory-anchor]');
 const inventorySection=root.querySelector('[data-editorial-inventory]');
 const feedTitle=root.querySelector('[data-feed-title]');
 if(editorial) root.addEventListener('error',event=>{
  if(event.target instanceof HTMLImageElement) {
   const frame=event.target.closest('figure.post-media');
   const national=event.target.closest('[data-national-coupon]');
   const card=frame?.closest('[data-feed-photo-id]');
   const avatar=event.target.closest('.post-avatar');
   if(!frame && avatar) avatar.remove();
   if(national || card) {
    const recordId=(national||card).dataset.feedPhotoId;
    if(recordId && !failedFeedPhotos.has(recordId)) {
     failedFeedPhotos.add(recordId);
     const entry=[...allDeals,...regionalDeals.map(d=>post('Deals',d)),...allBusinesses,...allEvents()].find(({record})=>record.id===recordId);
     const failedCard=national||card;
     const photoGrid=failedCard.closest('[data-town-photo-grid]');
     if(entry?.type==='Deals' || entry?.type==='Events') {
      selectedMerchant='';
      renderFeed();
     } else { failedCard.remove(); updateEditorialBusinessMounts(); }
     if(photoGrid&&!photoGrid.childElementCount) photoGrid.hidden=true;
    }
   } else if(frame) frame.hidden=true;
  }
 },true);
 const secondaryDealLinks=rows=>{const missing=rows.filter(({record})=>!isAttractionPhotoHeld(record.id)&&!canShowDeal(record));return missing.length?`<details class="deal-filter"><summary>More official offers (${missing.length})</summary><ul>${missing.map(({record:d})=>`<li><a class="text-link" href="${live(d.url)}">${safe(d.merchant)} · ${safe(dealTitle(d))}</a><small> ${safe([d.sub,d.terms].filter(Boolean).join(' · '))}</small> <a class="text-link" href="${live(offerLink(d))}">Terms &amp; details</a>${shareButton(dealTitle(d),offerLink(d),d.id,supportedLocalShareUrl(offerLink(d)))}</li>`).join('')}</ul></details>`:''};
 function renderFeed(){
  if(inventorySection&&inventoryAnchor) inventoryAnchor.after(inventorySection);
  if(marketplaceSection&&marketplaceAnchor) marketplaceAnchor.after(marketplaceSection);
  const events=allEvents();
  const mixed=[];for(let i=0;i<Math.max(allDeals.length,events.length,allBusinesses.length);i++)for(const item of [allDeals[i],events[i],allBusinesses[i]])if(item)mixed.push(item);
  const dailyDeals=allDeals.filter(({record})=>couponPlacement(record.kind)==='daily');
  const visibleDeals=dailyDeals.filter(({record})=>record.kind!==nationalOfferKind||!failedFeedPhotos.has(record.id));
  const attractionRows=[...allDeals.filter(({record})=>couponPlacement(record.kind)==='attractions'),...regionalDeals.map(d=>post('Deals',d))];
  const lodgingRows=allDeals.filter(({record})=>couponPlacement(record.kind)==='lodging');
  for(const [selector,rows] of [['[data-attraction-coupon-cards]',attractionRows],['[data-lodging-coupon-cards]',lodgingRows]]){
   const target=root.querySelector(selector);
   if(target){const markup=rows.map(renderPost).filter(Boolean);
    const held=selector.includes('attraction')?Array.from(new Map(rows.filter(({record})=>isAttractionPhotoHeld(record.id)).map(({record})=>[record.id,record])).values()):[];
    const links=held.length?`<details class="bz-source-list" data-attraction-source-list><summary>${moreAttractionOffersLabel} (${held.length})</summary><p>Current offers from their official sources. Venue photos are not yet approved.</p><ul>${held.map(x=>`<li data-attraction-source="${safe(x.id)}"><a href="${live(x.url)}">${safe(x.offer)} · ${safe(x.merchant)}</a>${x.sub?`<small>${safe(x.sub)}</small>`:''}</li>`).join('')}</ul></details>`:'';
    target.innerHTML=groupTownFeedMarkup(markup,'coupon-flyer-grid')+links;if(selector.includes('attraction'))target.closest('[data-attraction-coupon-section]').hidden=!markup.length&&!held.length;}
  }
  const dataset=feedMode==='Deals'?visibleDeals:feedMode==='Businesses'?allBusinesses:feedMode==='Events'?events:feedMode==='Saved'?allBusinesses.filter(x=>saved.has(x.record.id)):mixed;
  feedTitle.textContent=feedMode==='All'?(unifiedTown?'Around '+city:city+' Local'):feedMode==='Businesses'?'Local Businesses':feedMode==='Deals'?'Daily Deals':feedMode==='Saved'?'Saved in this browser':'Upcoming Events';
  for(const b of root.querySelectorAll('[data-feed-tab]'))b.setAttribute('aria-pressed',String(b.dataset.feedTab===feedMode));

  feedContent.toggleAttribute('data-home-all',unifiedTown&&feedMode==='All');
  if(firstDeals) { firstDeals.hidden=true; firstDeals.replaceChildren(); }
  const savings=root.querySelector('[data-town-savings]');
  if(savings){
   savings.hidden=feedMode!=='All';
   savings.dataset.localCount=String(new Set(dailyDeals.filter(({record})=>record.kind!==nationalOfferKind).map(({record})=>record.id)).size);
  }
  if(unifiedTown&&feedMode==='All'){
   const shopDeals=dailyDeals.map(({record})=>record);
   const merchants=[...new Set(shopDeals.filter(deal=>canShowDeal(deal)).map(deal=>deal.merchant))].slice(0,6);
   const featuredDeals=dailyDeals.filter(({record})=>record.kind!==nationalOfferKind&&(!selectedMerchant||record.merchant===selectedMerchant));
   const merchantChoices=merchants.length>1?`<details class="deal-filter"><summary>Filter by business</summary><div class="town-deal-choices" aria-label="Filter daily deals by business">
    <button type="button" data-town-merchant="" aria-pressed="${!selectedMerchant}">All deals</button>
    ${merchants.map(name=>`<button type="button" data-town-merchant="${safe(name)}" aria-pressed="${name===selectedMerchant}">${safe(name)}</button>`).join('')}</div></details>`:'';
   const dealsSection=['Daily Deals',featuredDeals,preview?PATHS.deal:scopedSearchUrl(townDealsPath),'See all daily deals','deals'];
   const businessSection=['Explore more local businesses',allBusinesses.filter(({record})=>record.id!==ottumwaIceCream.id),PATHS.town,'Browse local businesses','businesses'];
   const eventSection=['Upcoming Events',events,PATHS.events,'See all upcoming events','events'];
   const mainSections=[dealsSection,businessSection,eventSection];
   feedContent.innerHTML=mainSections.map(([label,posts,link,action,kind],index)=>`<section class="orlando-local-section" data-town-section="${kind}" aria-labelledby="orlando-section-${index}">
    <div class="orlando-section-head"><h3 id="orlando-section-${index}">${label}</h3><a class="text-link" href="${live(link)}">${action}</a></div>
    ${kind==='deals'?merchantChoices:''}
    ${kind==='deals'?'<a class="text-link town-national-coupons-link" href="'+live('https://beezio.co/national-deals')+'">National Daily Deals</a>':''}
    ${kind==='deals'&&!posts.some(post=>canShowDeal(post.record))?'<p class="editorial-empty-note">Browse the full deal list for current local offers.</p>':''}${kind==='businesses'?`<p class="town-main-street-note">Browse ${safe(city)} before you head out. Find a shop, a place to eat, or your next local favorite.</p>`:''}
    ${groupTownFeedMarkup(posts.map(renderPost),kind==='deals'?'coupon-flyer-grid':'orlando-post-grid')}${kind==='deals'?secondaryDealLinks(posts):''}${kind==='events'&&!posts.length?'<p class="editorial-empty-note">No upcoming events are listed yet. Check the events page for updates.</p>':''}${kind==='businesses'?'<div data-town-featured-businesses></div>':''}</section>`).join('');
   if(firstDeals){
    const daily=feedContent.querySelector('[data-town-section=deals]');
    if(daily){
     firstDeals.append(daily);
     firstDeals.hidden=false;
    }
   }

   updateEditorialBusinessMounts();
   return;
  }
  feedContent.innerHTML=(dataset.map(renderPost).join('')+(feedMode==='Deals'?secondaryDealLinks(dataset):''))||(feedMode==='Saved'?'<p>Tap Save on a local find to keep it here for later.</p>':`<p>There are no current cards in this section. <a href="${live(PATHS.nationwide)}">Browse the full marketplace</a>.</p>`);
  updateEditorialBusinessMounts();
 }
 renderFeed();
 const heroTarget=root.querySelector('[data-town-hero]');
 let preferredTownHero;
 const handleHero=(photo)=>{if(!heroTarget)return;const usable=chooseTownHero(photo);heroTarget.classList.toggle('town-photo-links-panel',!usable);heroTarget.innerHTML=heroMarkup(usable);};
 root.addEventListener('beezio:town-hero-photo',event=>{preferredTownHero=event.detail;handleHero(preferredTownHero);});
 const handleHeroError=(image)=>{const src=image.getAttribute('src');if(src)failedTownHeroPhotos.add(src);handleHero(preferredTownHero);};
 heroTarget?.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement)handleHeroError(event.target);},true);
 const initialHero=heroTarget?.querySelector('img');
 if(initialHero&&initialHero.complete&&!initialHero.naturalWidth)handleHeroError(initialHero);
 const originalLiveDeals=liveDeals;
 // Re-evaluate dates in an open town page without database/network reads.
 let couponClock=now;
 const activeNative=(rows,asOf)=>rows.filter(d=>!d.endsAt||Date.parse(d.endsAt)>asOf);
 root.addEventListener('beezio:coupon-clock',event=>{
  const asOf=Number(event.detail);
  if(!Number.isFinite(asOf)||asOf<couponClock)return;
  couponClock=asOf;
  const nextModel=townHomeModel(town,identity,asOf);
  const nextLocal=nextModel.localDeals,nextRegional=toRegionalDeals(nextModel.regionalAttractions||[]),nextNative=activeNative(liveDeals,asOf);
  if(JSON.stringify([nextLocal,nextRegional,nextNative])===JSON.stringify([localDeals,regionalDeals,liveDeals]))return;
  localDeals=nextLocal;regionalDeals=nextRegional;liveDeals=nextNative;displayDeals=[...liveDeals,...localDeals];allDeals=displayDeals.map(x=>post('Deals',x));renderFeed();
 });
 root.addEventListener('beezio:published-town-deals',event=>{
  const next=activeNative(Array.from(new Map([...originalLiveDeals,...event.detail].map(deal=>[deal.url,deal])).values()),couponClock);
  if(JSON.stringify(next)===JSON.stringify(liveDeals))return;
  liveDeals=next;displayDeals=[...liveDeals,...localDeals];allDeals=displayDeals.map(x=>post('Deals',x));renderFeed();
 });
 root.addEventListener('beezio:published-town-events',event=>{
  const next=mergePublishedTownEvents(reviewedEvents,event.detail);
  if(JSON.stringify(next)===JSON.stringify(activeEvents)) return;
  activeEvents=next;
  renderFeed();
 });
 const aliases={photographer:'photography',pictures:'photography',photo:'photography',djs:'dj',disc:'dj',discjockey:'dj',mechanic:'repair',auto:'car',houses:'homes',house:'homes',condo:'condos',realtor:'realty',cheap:'deal',coupon:'deal',coupons:'deal',deals:'deal',weddings:'wedding',resturants:'food',restaurant:'food',eating:'food',eat:'food',shops:'shop',racing:'speedway','go-kart':'karts'};
 const tokens=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().match(/[a-z0-9-]+/g)?.map(x=>aliases[x]||x).filter(x=>!['daytona','beach','in','near','me','the','for','a','i','want','to','find','and'].includes(x))||[];
 let nativeBusinesses=[];
 root.addEventListener('beezio:local-stores',event=>{nativeBusinesses=event.detail;});
 const searchIndex=()=>[
  ...nativeBusinesses,
  ...activeGoods.map(x=>({name:x.name,context:x.shop,desc:x.note,kind:'Local pick',url:x.url,terms:x.topic+' '+x.area,action:x.action})),
  ...townBusinesses.filter(x=>!nativeBusinesses.some(store=>store.url===x.url)).map(x=>({name:x.name,context:x.where,desc:x.desc,kind:'Business',url:x.url,terms:x.tags.join(' ')+' '+x.cats.join(' ')+' '+(x.cats.includes('weddings')?'wedding':'') ,action:x.label||'Visit business'})),
  ...displayDeals.map(x=>({name:x.offer,context:x.merchant,desc:x.terms,kind:'Daily deal',terms:x.kind+' deals coupons special',id:x.id,url:x.url,action:'See the deal'})),
  ...activeEvents.map(x=>({name:x.title,context:x.when,desc:x.desc,kind:'Event',terms:x.place+' events calendar weekend',url:x.url,action:'Event details'})),
 ];
 const searchSection=root.getElementById('town-search-results');
 const searchForm=root.querySelector('[data-town-search]');
 searchForm.addEventListener('submit',event=>{
  event.preventDefault();const query=searchForm.elements.q.value.trim().slice(0,100);if(!query)return;
  const inventory=listingSearch(query);
  if(!preview&&inventory){location.assign(scopedSearchUrl('https://beezio.co'+inventory+'?'+area));return;}
  const intent=inferPlanning(query);
  const namedBusiness=nativeBusinesses.some(item=>tokens(item.name).join(' ').includes(tokens(query).join(' ')) && tokens(query).length>0);
  if(!preview&&!namedBusiness&&(intent.plan||intent.primary)){location.assign(scopedSearchUrl(planning({q:query})));return;}
  const keys=[...new Set(tokens(query))];
  const results=(keys.length?searchIndex().map(item=>{
   const title=tokens(item.name+' '+item.context).join(' '), body=tokens(item.desc+' '+item.kind+' '+item.terms).join(' ');
   const score=keys.every(word=>title.includes(word)||body.includes(word))?keys.reduce((n,word)=>n+(title.includes(word)?4:1),0):0;
   return [item,score];
  }).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,10).map(a=>a[0]):[]);
  root.querySelector('[data-search-heading]').textContent='Results for “'+query+'”';
  root.querySelector('[data-search-results]').innerHTML=results.length?results.map(x=>`<article class="search-hit"><div><span class="mini-kicker">${safe(x.kind)} · ${safe(x.context)}</span><h3>${safe(x.name)}</h3><p>${safe(x.desc)}</p></div>${x.id?`<button class="button outline" type="button" data-jump-offer="${x.id}">See the deal</button>`:`<a class="button outline" href="${live(x.url)}">${safe(x.action)}</a>`}</article>`).join(''):`<p>No exact match in this town feed. Try a shorter search, <a href="${live(PATHS.town)}">browse the full town directory</a>, or <a href="${live(PATHS.local)}">search the marketplace</a>.</p>`;
  if(!preview) root.querySelector('[data-search-results]').insertAdjacentHTML('beforeend', `<p><a class="text-link" href="${live(planning({q:query}))}">Search more local businesses or start a plan</a> · <a class="text-link" href="${live(PATHS.local+'&q='+encodeURIComponent(query))}">Search local products</a> · <a class="text-link" href="${live(PATHS.nationwide+'&q='+encodeURIComponent(query))}">Search nationwide products</a></p>`);
  searchSection.hidden=false;searchSection.scrollIntoView({block:'start'});searchSection.focus({preventScroll:true});
 });
 const shareDialog=root.querySelector('.share-dialog');
 const shareUrl=shareDialog.querySelector('#share-url');
 const shareStatus=shareDialog.querySelector('[data-share-status]');
 let shareData=null,lastShare=null;
 const posterPhoto=shareDialog.querySelector('[data-share-photo]');
 function updateSharePhoto(share){
  // Reuse only the displayed card photo, including its existing caption/credit.
  const media=share.closest('.feed-post')?.querySelector('figure.post-media');
  const source=media?.querySelector('img');
  posterPhoto.replaceChildren();
  posterPhoto.hidden=true;
  if(!source?.getAttribute('src') || (source.complete && !source.naturalWidth))return;
  const figure=media.cloneNode(true);
  const photo=figure.querySelector('img');
  photo.loading='eager';
  photo.addEventListener('error',()=>{if(posterPhoto.contains(figure)){posterPhoto.replaceChildren();posterPhoto.hidden=true;}},{once:true});
  posterPhoto.append(figure);
  posterPhoto.hidden=false;
 }
 shareDialog.querySelector('[data-system-share]').hidden=typeof navigator.share!=='function';
 shareDialog.addEventListener('close',()=>lastShare?.focus({preventScroll:true}));
 const cardSvg=(d)=>{
  const xml=v=>safe(v);
  const wrap=(v,max)=>{const lines=[];let line='';for(const word of v.split(' ')){if(line&&line.length+word.length+1>max){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);return lines;};
  const headline=wrap(dealTitle(d),24).slice(0,3);
  const body=wrap(d.terms,70).slice(0,4);
  const textLines=(lines,start,dy,sz,fill,weight)=>lines.map((x,i)=>`<text x="76" y="${start+i*dy}" font-size="${sz}" font-weight="${weight}" fill="${fill}">${xml(x)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080"><rect width="1080" height="1080" fill="#142842"/><rect x="0" y="0" width="1080" height="195" fill="#ffc94b"/><g font-family="Arial,sans-serif"><text x="76" y="96" font-size="73" font-weight="900" fill="#142842">Beezio</text><text x="76" y="151" font-size="35" font-weight="700" fill="#142842">SHOP LOCAL · ${xml(city.toUpperCase())}</text><text x="76" y="280" font-size="35" font-weight="700" fill="#ffc94b">BEEZIO DAILY DEALS</text>${textLines(headline,385,76,68,'#fff',900)}${textLines([d.merchant],625,0,48,'#ffc94b',800)}${textLines(body,707,39,27,'#fff',400)}<text x="76" y="960" fill="#ffc94b" font-size="39" font-weight="800">Come to Beezio · beezio.co</text><text x="76" y="1014" fill="#fff" font-size="34" font-weight="700">Shop Local, Sell Everywhere.</text></g></svg>`;
 };
 async function downloadDeal(d){
  const vector=URL.createObjectURL(new Blob([cardSvg(d)],{type:'image/svg+xml;charset=utf-8'}));
  try{const img=new Image();img.src=vector;await img.decode();const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
   const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download='beezio-'+key+'-'+d.id+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),25000);
   shareStatus.textContent='Beezio deal card downloaded.';
  }catch{shareStatus.textContent='Could not download the image. You can still copy the link.';}finally{URL.revokeObjectURL(vector);}
 }
 function showEvent(id){feedMode='Events';renderFeed();const dst=root.getElementById('event-post-'+id);if(dst){dst.scrollIntoView({block:'center'});dst.focus({preventScroll:true});return;}
  if(!preview){const event=activeEvents.find(x=>eventId(x)===id); if(event)window.location.assign(scopedSearchUrl(event.native?event.url:cfg.extra.events.some(row=>row[0]===id)?eventLink(event):event.url));}}
 function showDeal(id){
  feedMode=couponPlacement(byDeal(id)?.kind)==='daily'?'Deals':'All';renderFeed();
  const exact=root.getElementById('deal-post-'+id);
  if(!exact&&!preview){
   const deal=byDeal(id);
   if(deal){ window.location.assign(scopedSearchUrl(offerLink(deal)));return; }
  }
  const dst=exact||root.getElementById('daytona-feed');dst.scrollIntoView({block:'center'});dst.focus({preventScroll:true});
 }
 root.addEventListener('click',event=>{
  const merchantButton=event.target.closest?.('[data-town-merchant]');
  if(merchantButton){selectedMerchant=merchantButton.dataset.townMerchant;renderFeed();
   [...root.querySelectorAll('[data-town-merchant]')].find(button=>button.dataset.townMerchant===selectedMerchant)?.focus();return;}

  const t=event.target instanceof Element?event.target:null;
  if(t?.closest('[data-close-search]')){searchSection.hidden=true;searchForm.reset();searchForm.elements.q.focus();return;}
  const jumpOffer=t?.closest('[data-jump-offer]');if(jumpOffer){showDeal(jumpOffer.dataset.jumpOffer);return;}
  const share=t?.closest('button[data-share]');
  if(share){lastShare=share;updateSharePhoto(share);const d=displayDeals.find(x=>x.id===share.dataset.shareOffer);const ev=activeEvents.find(x=>eventId(x)===share.closest('[data-event-key]')?.dataset.eventKey);
   if((ev||d&&supportedLocalShareUrl(share.dataset.share))&&onEventShare&&!preview){
    const figure=share.closest('.feed-post')?.querySelector('figure.post-media');
    onEventShare({title:ev?ev.title:dealTitle(d)+' at '+d.merchant,url:share.dataset.share,market:key+'-'+state.toLowerCase(),event:ev?eventId(ev):undefined,deal:!!d,details:ev?[ev.place,ev.when].filter(Boolean).join(' · '):[d.merchant,d.sub,d.terms].filter(Boolean).join(' · '),photo:figure?.querySelector('img')?.src,photoCredit:(figure?.querySelector('figcaption .bz-credit-full')||figure?.querySelector('figcaption'))?.textContent,photoCreditLinks:[...(figure?.querySelectorAll('figcaption a')||[])].filter(a=>a.href.startsWith('https://')).map(a=>({href:a.href,label:a.textContent}))});
    return;
   }
   const business=!d&&!ev&&(share.closest('.listing,.business-post')||isBeezioBusinessShareUrl(share.dataset.share));
   const intro=d?[dealTitle(d)+' at '+d.merchant,d.sub,d.terms].join(' · '):ev?ev.title+' · '+ev.when:share.dataset.shareTitle;
   const packet=nextBusinessSharePackage(business?share.dataset.shareTitle:city,share.dataset.share,businessShareStorage());
   const caption=(business?'':intro+'\n\n')+packet.caption+'\nLocal guide: '+publicTown;
   shareData={url:packet.url,title:'Beezio '+city+': '+share.dataset.shareTitle,deal:d,event:ev,caption};
   shareDialog.querySelector('[data-copy-share]').textContent=caption?'Copy caption and link':'Copy link';
   shareDialog.querySelector('[data-beezio-signoff]').hidden=!d;shareDialog.querySelector('[data-copy-caption]').hidden=!d;
   const captionPreview=shareDialog.querySelector('[data-caption-preview]');
   captionPreview.open=false;captionPreview.hidden=!caption;
   shareDialog.querySelector('[data-caption-text]').value=caption?[shareData.url,caption].join('\n'):'';

   shareUrl.value=shareData.url;shareDialog.querySelector('#share-title').textContent=share.dataset.shareTitle;
   shareDialog.querySelector('[data-poster-type]').textContent=city.toUpperCase()+(d?' DAILY DEAL':ev?' · LOCAL EVENT':' · SHOP LOCAL');
   shareDialog.querySelector('[data-poster-merchant]').textContent=d?.merchant||ev?.place||'';
   shareDialog.querySelector('[data-poster-terms]').textContent=d?.terms||ev?.when||'';
   shareDialog.querySelector('[data-share-note]').textContent=(d||ev)&&preview?'The public link opens Beezio’s '+(d?'deals':'events')+' page. The exact card link works here privately until this layout is live.':'';const exact=shareDialog.querySelector('[data-exact-preview]');exact.hidden=!(preview&&(d||ev));exact.href=d?offerPreview('offer',d.id):ev?offerPreview('event',eventId(ev)):'#';
   shareDialog.querySelector('[data-download-share]').hidden=!d;shareStatus.textContent='';shareDialog.showModal();return;}
  if(t?.closest('[data-close-share]')){shareDialog.close();return;}
  if(t?.closest('[data-copy-share]')){
   const text=shareData.caption?shareData.url+'\n'+shareData.caption:shareData.url;
   const fallback=()=>{const field=shareData.caption?shareDialog.querySelector('[data-caption-text]'):shareUrl;if(shareData.caption)shareDialog.querySelector('[data-caption-preview]').open=true;field.focus();field.select();shareStatus.textContent='Share text selected. Copy it from the field.';};
   if(navigator.clipboard)navigator.clipboard.writeText(text).then(()=>{shareStatus.textContent=shareData.caption?'Caption and link copied.':'Link copied.';}).catch(fallback);
   else fallback();return;}
  if(t?.closest('[data-copy-caption]')){
   if(!shareData.deal)return;const field=shareDialog.querySelector('[data-caption-text]');
   const fallback=()=>{shareDialog.querySelector('[data-caption-preview]').open=true;field.focus();field.select();shareStatus.textContent='Deal text selected. Copy it from the field.';};
   if(navigator.clipboard){navigator.clipboard.writeText(field.value).then(()=>{shareStatus.textContent='Deal and link copied.';}).catch(fallback);}
   else fallback();return;}
  if(t?.closest('[data-system-share]')){navigator.share({title:shareData.title,text:shareData.caption||shareData.title,url:shareData.url}).catch(e=>{if(e.name!=='AbortError')shareStatus.textContent='Use Copy link to share instead.';});return;}
  if(t?.closest('[data-download-share]')){if(shareData.deal)void downloadDeal(shareData.deal);return;}
  const feedTab=t?.closest('button[data-feed-tab]');
  if(feedTab){feedMode=feedTab.dataset.feedTab;renderFeed();root.getElementById('daytona-feed').scrollIntoView({block:'start'});return;}
  const bookmark=t?.closest('button[data-save]');
  if(bookmark){const id=bookmark.dataset.save;if(saved.has(id))saved.delete(id);else saved.add(id);
   try{localStorage.setItem(ownerKey,JSON.stringify([...saved]));}catch{}
   bookmark.setAttribute('aria-pressed',String(saved.has(id)));const item=activeGoods.find(x=>x.id===id);
   bookmark.setAttribute('aria-label',(saved.has(id)?'Remove ':'Save ')+item.name);bookmark.innerHTML=icon('heart')+(saved.has(id)?' Saved':' Save');if(feedMode==='Saved')renderFeed();return;}
  const ad=t?.closest('button[data-ad-example]');
  if(ad){const sample=root.getElementById(ad.dataset.adExample);sample.hidden=false;sample.scrollIntoView({block:'center'});sample.querySelector('button').focus({preventScroll:true});return;}
  const dismiss=t?.closest('button[data-dismiss-example]');
  if(dismiss){const sample=dismiss.closest('.ad-example');sample.hidden=true;root.querySelector('button[data-ad-example="'+sample.id+'"]')?.focus({preventScroll:true});return;}
  const jump=t?.closest('a[data-section]');if(!jump)return;
  const g=null;
  const target=root.getElementById(jump.dataset.section);
  if(!target||target.hidden||target.getClientRects().length===0)return;
  for(const link of root.querySelectorAll('.main-street-topnav a,.town-home-shelf-grid a')) { if(link.dataset.section===jump.dataset.section) link.setAttribute('aria-current','true'); else link.removeAttribute('aria-current'); }
  event.preventDefault();
  if(!jump.closest('.business-menu')){target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
  if(preview)history.replaceState(null,'','#'+(g?.id||jump.dataset.section));
 });
 const requestedFeed=new URLSearchParams(location.search).get('feed');
 if(requestedFeed==='deals'||requestedFeed==='events'){
  feedMode=requestedFeed==='deals'?'Deals':'Events';renderFeed();
  requestAnimationFrame(()=>{const target=root.getElementById('daytona-feed');target.scrollIntoView({block:'start'});target.focus({preventScroll:true});});
 }
 const directEvent=new URLSearchParams(location.search).get('event');if(directEvent&&activeEvents.some(x=>eventId(x)===directEvent))requestAnimationFrame(()=>showEvent(directEvent));
 const initial=location.hash.slice(1);
 // Older campaign links point to a fragment, but town cards render inside a shadow root.
 const legacyOffer=initial.startsWith('local-offer-')?initial.slice('local-offer-'.length):null;
 const directOffer=new URLSearchParams(location.search).get('offer')||legacyOffer;
 if(directOffer && !preview && nationalCouponArt(directOffer)) {
  requestAnimationFrame(()=>window.location.replace(scopedSearchUrl('https://beezio.co/national-deals?'+new URLSearchParams({coupon:directOffer}))));
 }
 else if(directOffer&&displayDeals.some(x=>x.id===directOffer))requestAnimationFrame(()=>showDeal(directOffer));
 else if(root.getElementById(initial))requestAnimationFrame(()=>root.getElementById(initial)?.scrollIntoView());
 return root;
}
