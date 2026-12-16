import { townCardPhoto } from '../utils/townCardPhoto';
import { orlandoOfficialPicks } from './orlandoOfficialPicks.js';
import townBaseStyles from '../../public/daytona-market/style.css?raw';
import townTabletStyles from './orlandoTablet.css?inline';
import townHomeBodyStyles from './townHomeBody.css?inline';
import orlandoEditorialStyles from './orlandoEditorialHome.css?inline';
import townShowcaseStyles from './townShowcase.css?inline';
import { nationalCouponArt, reviewedDealPhoto } from '../utils/reviewedDealPhoto';
import { inferPlanning, listingSearch } from '../utils/localPlanning';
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
 {id:'joes',name:'Joe’s Crab Shack',where:'Main Street Pier · Daytona Beach',desc:'Seafood at the end of Main Street Pier. See menus and pickup options.',cats:['food'],tags:['Restaurants'],icon:'food',pic:'joes-pier',url:'https://www.joescrabshack.com/location/joes-crab-shack-daytona-beach/'},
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
const deals=[
 {merchArt:'plate',art:'$25',kind:'Local food',id:'pier-dinner',merchant:'Crabby Joe’s',offer:'Three-course pier dinner',sub:'Daytona Beach Shores · Sunglow Pier',terms:'Choose a starter, main, and dessert from the special menu. Daily from 11 a.m. to close through Jan. 31, 2027. Cannot combine with other offers.',url:'https://www.crabbyjoesdaytona.com/happenings/the-belly-buster-special-is-back',until:'2027-02-01T00:00:00-05:00',theme:'ocean'},
 {merchArt:'plate',id:'apex-hour',art:'$7',kind:'Local food',merchant:'Blue Flame',offer:'Apex Hour small bites',sub:'ONE DAYTONA · Mon–Fri, 3–6 p.m.',terms:'The restaurant lists $7 selections, including hot honey pretzel bites and mozzarella sticks. Check the current menu before going.',url:'https://www.blueflamedaytona.com/event/happy-hour/',reviewBy:'2027-01-11T00:00:00-05:00',theme:'rust'},
 {merchArt:'gift',id:'blue-flame-gift',art:'$25',kind:'Gift cards',merchant:'Blue Flame',offer:'$25 bonus card',sub:'With $100 in digital gift cards',terms:'Purchase by Dec. 31, 2026. Allow up to 48 hours for the bonus.',url:'https://www.blueflamedaytona.com/event/extra-cheer-with-every-gift/',until:'2027-01-01T00:00:00-05:00',theme:'gold'},
 {merchArt:'gift',art:'$10',kind:'Gift cards',id:'mai-tai-gift',merchant:'Mai Tai Bar',offer:'$10 reward card',sub:'With every $50 in gift cards',terms:'Buy by Dec. 31, 2026. Reward valid Jan. 1–Mar. 31, 2027, excluding Feb. 14. See terms.',url:'https://www.maitaibar.com/event/holiday-reward-cards-q4/',until:'2027-01-01T00:00:00-05:00',theme:'teal'}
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
const here=(u,ref)=>{const url=new URL(u);if(url.host==='beezio.co'&&ref)for(const k of ['ref','ambassador','recruit','influencer','ic']){const v=ref.get(k);if(v&&/^[A-Za-z0-9_-]{1,64}$/.test(v))url.searchParams.set(k,v)}return safe(url.toString());};
const daytonaExtras={
deals:[
 ['mcks-burger','McK’s Tavern','$6 half-pound burgers and $1 sides','$6','218 S Beach St · Thursdays, 5–10 p.m. ET','Order at McK’s Tavern during Burger Night. Check the official specials page before visiting.','https://www.mckstavernandbrewery.com/daily-specials/','2027-01-11T00:00:00-05:00'],
 ['caribbean-jacks-apps','Caribbean Jack’s','$10 select appetizers','$10','Daytona Beach · Daily 3–6 p.m.','Select happy-hour appetizers at 721 Ballough Rd. Check the current menu.','https://www.caribbeanjacks.com/'],
 ['shores-taco-tuesday','The Shores Resort & Spa','Tacos from $4 each','$4','Daytona Beach Shores · Tuesdays from 5 p.m.','Beef, carnitas, or chicken $4 each; shrimp $6. At Azure, Oceanview Lounge or Tiki Hut.','https://www.shoresresort.com/events/taco-tuesdays/'],
 ['skys-pies-pizza-combo','Sky’s Pies Pizza','Two 14-inch cheese pizzas and 12 knots','$21.99','Daytona Beach · Combo #3','Order direct at 1112 Derbyshire Rd. Check hours and availability.','https://www.skyspiespizza.com/'],
 ['crabby-holiday-voucher','Crabby Joe’s','Buy $100 in gift cards, get a $20 voucher','$20 bonus','Daytona Beach Shores · Through Dec. 25','Buy online or in-store. Voucher redeemable Jan. 1–Feb. 28, 2027.','https://www.crabbyjoesdaytona.com/happenings/holiday-gift-card-deal','2026-12-26T00:00:00-05:00','Gift cards'],
 ['aquarium-fl-resident','Daytona Aquarium & Rainforest Adventure','Florida residents save $5','$5 off','Daytona Beach · Day passes','Buy at the admissions counter and show a valid Florida driver’s license. Closed Christmas Day.','https://www.daytonaaquariumandrainforest.com/faqs/',null,'Things to do'],
 ['lagoon-arcade-double','Daytona Lagoon','$200 arcade credit for $100','2× credit','Daytona Beach · Through Dec. 31','Applies to arcade games, not waterpark admission. Confirm purchase terms on the promotion page.','https://daytonalagoon.com/promotions/200-for-100/','2027-01-01T00:00:00-05:00','Things to do']
],
events:[
 ['boat-parade','Christmas Boat Parade','Halifax River','Sat, Dec. 19 · 6 p.m. ET','Decorated boats head south from Granada Bridge toward Halifax Harbor Marina. Check official viewing details.','https://riverfrontshopsofdaytona.com/event/2026-christmas-boat-parade/','2026-12-20T00:00:00-05:00'],
 ['howliday-pet-parade','Howliday Pet Parade','Riverfront Esplanade','Wed, Dec. 16 · 6–7:30 p.m. ET','Watch costumed dogs and enjoy the riverfront holiday lights.','https://www.riverfrontesplanade.com/events-calendar/howliday-pet-parade-presented-by-woof-gang-bakery-grooming','2026-12-16T19:30:00-05:00'],
 ['nyes-main-street','New Year’s Eve on Main Street','Main Street, Daytona Beach','Dec. 31 · 6 p.m.–2 a.m. ET','Free beachside block party with live entertainment, a midnight ball drop, and fireworks.','https://www.daytonabeach.com/event/new-years-eve-on-main-street/54313/','2027-01-01T02:00:00-05:00'],
 ['rolex-24','Rolex 24 at Daytona','Daytona International Speedway','Jan. 28–31, 2027','The main endurance race is Jan. 30–31. See the official schedule and ticket options.','https://www.daytonainternationalspeedway.com/events/rolex24-at-daytona/','2027-02-01T00:00:00-05:00']
]};
const cityData={
 'daytona-beach':{name:'Daytona Beach',photo:'beachview',caption:'Daytona Beach shoreline',body:'bandshell',bodyCaption:'Daytona Beach oceanfront · area photo',extra:daytonaExtras},
 'orlando':{name:'Orlando',photo:'orlando',caption:'Lake Eola, Orlando',body:'orlando',bodyCaption:'Lake Eola, Orlando · area photo',credits:[['Lake Eola','https://commons.wikimedia.org/wiki/File:Lake_Eola_Lake,_Orlando_Florida.jpg','DoctorDotDJ','https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0']],extra:{
 deals:[
 ['sushi-saint-bites','Sushi Saint Downtown','$5 select happy-hour bites','$5','Downtown Orlando · Mon noon–10; Tue–Fri 3–6','Select bites only. The merchant lists an 18% service charge and a 2% benefits fee; not combinable.','https://www.sushisaint.com/downtown#happy-hour'],
 ['ocean-prime-gift','Ocean Prime Orlando','$25 bonus per $100 in gift cards','$25 bonus','Orlando · Through Dec. 30','Bonus valid Jan. 3–Feb. 28, Sun–Thu, excluding Feb. 14. See purchase exclusions.','https://ocean-prime.com/locations-menus/orlando/holiday-buzz/','2026-12-31T00:00:00-05:00','Gift cards'],
 ['cafe-tango-bites','Café Tu Tu Tango','$4.22 select small plates','$4.22','International Drive · Mon–Fri, 3–6 p.m.','Happy-hour menu at the bar, lounge, and patio. Check current terms.','https://cafetututango.com/'],
 ['cuba-libre-gift','Cuba Libre Orlando','$10 bonus per $50 in gift cards','$10 bonus','International Drive · Through Dec. 31','Bonus redeemable in restaurant Jan. 1–May 31, 2027. No stacking or cash back.','https://www.cubalibrerestaurant.com/en/orlando/post/2026/11/09/give-a-night-in-havana-cuba-libres-holiday-gift-card-bonus-is-back/','2027-01-01T00:00:00-05:00','Gift cards'],
 ['history-free-day','Orange County Regional History Center','Free general admission','Free','Downtown Orlando · Sat, Dec. 12, 10 a.m.–5 p.m.','The museum’s official Free Access Day. Check event details before going.','https://www.thehistorycenter.org/event/free-access-day-2/','2026-12-12T17:00:00-05:00','Things to do']
 ],
 events:[
 ['farmers-market','Orlando Farmers Market','Lake Eola Park','Sun, Dec. 13 · 10 a.m.–3 p.m. ET','Browse local produce, food, and vendors in the City’s weekly market.','https://www.orlando.gov/Events/Orlando-Farmers-Market','2026-12-13T15:00:00-05:00'],
 ['polar-express','Free Polar Express screening','Luminary Green Park','Wed, Dec. 16 · 5:30–9 p.m. ET','Downtown market and free outdoor film at 7 p.m.','https://www.orlando.gov/Events/Kaleidoscope-360-The-Polar-Express-2026','2026-12-16T21:00:00-05:00'],
 ['lake-eola-holiday-train','Free Lake Eola Holiday Train','Lake Eola Park','Dec. 19–20 · 5:30–9 p.m. ET','Ride the holiday train at Lake Eola Park. See the city event page for the boarding location.','https://www.orlando.gov/Events/Holiday-Train-2026','2026-12-20T21:00:00-05:00'],
 ['snowfall-downtown','Snowfall in Downtown','Lake Eola Park','Dec. 18–19 · 6–9 p.m. ET','Free, recurring snowfall displays. See the city page for times and location.','https://www.orlando.gov/Events/Snowfall-2026','2026-12-19T21:00:00-05:00'],
 ['holiday-milk-mart','Holiday Milk Mart','The Milk District','Sun, Dec. 20 · noon–6 p.m. ET','Free admission to the neighborhood market. See the city page for the map.','https://www.orlando.gov/Events/Holiday-Milk-Mart','2026-12-20T18:00:00-05:00'],
 ['dazzling-nights','Dazzling Nights at Leu Gardens','Harry P. Leu Gardens','Through Jan. 3, 2027 · Timed entry','Walk through the garden light displays. Separate ticket required; check dates and availability with the organizer.','https://www.dazzlingorlando.com/','2027-01-04T00:00:00-05:00'],
 ['merry-market','Merry Market','Lake Eola Park','Dec. 11–13 and 17–22 · 5:30–9:30 p.m. ET','Free holiday market with local artisan goods on the east side of the park.','https://www.orlando.gov/Events/Merry-Market-2026','2026-12-22T21:30:00-05:00']
 ]}},
 'tampa':{name:'Tampa',photo:'tampa',caption:'Garrison Channel, downtown Tampa',body:'tampa',bodyCaption:'Tampa waterfront · area photo',credits:[['Garrison Channel in Downtown Tampa','https://commons.wikimedia.org/wiki/File:Garrison_Channel_in_Downtown_Tampa_-_Eric_Statzer.jpg','Eric Statzer','https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0']],extra:{
 deals:[
 ['stones-tacos','Stones Throw','$4 Taco Tuesday tacos','$4','Armature Works · Tuesdays','The merchant lists $4 taco specials all day Tuesday.','https://www.stonesthrowtampa.com/event/taco-tuesday-at-stones-throw/'],
 ['melting-kids','The Melting Pot Tampa','Kids eat free on Sundays','Kids eat free','Tampa · Sundays','One kids’ entrée free for each adult entrée purchased; kids under 12. Excludes holidays and special events; not combinable.','https://www.meltingpot.com/tampa-fl/melting-pot-events.aspx'],
 ['liangs-bonus','Liang’s Bistro Tampa','$10 bonus voucher with $50 in gift cards','$10 bonus','Tampa · Through Dec. 31','Bonus is redeemable Jan. 1–Feb. 28, 2027. See restaurant terms.','https://www.liangsbistro.com/','2027-01-01T00:00:00-05:00','Gift cards'],
 ['sunda-bonus','Sunda New Asian Tampa','$25 bonus per $100 in gift cards','$25 bonus','Tampa · Through Dec. 31','Dine-in bonus Jan. 1–Mar. 31; excludes Feb. 12–14; one per check.','https://www.sundanewasian.com/tampa/happenings/holiday-gift-cards','2027-01-01T00:00:00-05:00','Gift cards'],
 ['bulla-churros','Bulla Gastrobar Tampa','Free family churros on $100+ catering','Free churros','Tampa · Through Dec. 31','Use BULLAHOLIDAY on a qualifying catering order.','https://bullagastrobar.com/locations/tampa/','2027-01-01T00:00:00-05:00'],
 ['melting-happy','The Melting Pot Tampa','$20 cheese and chocolate','$20','Tampa · Mon–Fri, 5–7 p.m. ET','Happy-hour offer in the bar area. Check restaurant terms.','https://www.meltingpot.com/tampa-fl/melting-pot-events.aspx']
 ],
 events:[
 ['davis-market','Davis Islands Holiday Market','Davis Islands Village','Sat, Dec. 12 · 10 a.m.–2 p.m. ET','Local vendors at 223 E. Davis Blvd.','https://www.tampa.gov/events/davis-islands-holiday-market/198396','2026-12-12T14:00:00-05:00'],
 ['ybor-bazaar','Jingle Bell Bazaar at Ybor','Centennial Park','Sun, Dec. 13 · noon–6 p.m. ET','Free shopping, live entertainment, and family activities.','https://www.tampa.gov/events/jingle-bell-bazaar-ybor/198806','2026-12-13T18:00:00-05:00'],
 ['boat-parade','Holiday Lighted Boat Parade','Downtown Tampa · Hillsborough River','Sat, Dec. 19 · 6–9 p.m. ET','See the Tampa Riverwalk organizer’s viewing and route information.','https://thetampariverwalk.com/events/holiday-lighted-boat-parade.html','2026-12-19T21:00:00-05:00'],
 ['winter-village','Winter Village','Curtis Hixon Waterfront Park','Select dates through Jan. 3, 2027','See the organizer for hours, skating tickets, and holiday schedule.','https://wintervillagetampa.com/','2027-01-04T00:00:00-05:00']
 ]}}
};
Object.assign(cityData, {
 'ottumwa': extraTown('Ottumwa','IA','ottumwa','Downtown Ottumwa','Ottumwa Downtown.png','Gcardinal101','CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/',[
 ['godfreys-game-day','Godfrey’s Ale House','$9 loaded tots on game days','$9','Ottumwa · Game days','Half-price nachos and pretzel bites are also on the game-day menu. Check the schedule.','https://www.godfreysalehouse.com/events/game-day-specials','2027-01-26T00:00:00-06:00'],
 ['pizza-ranch-bonus','Pizza Ranch','$10 bonus coupon with $50 in gift cards','$10 bonus','Through Dec. 31 · Participating restaurants','Buy in restaurant. Coupon redeemable through Jan. 31, 2027; one per visit. See official terms.','https://pizzaranch.com/2026-holiday-gift-card','2027-01-01T00:00:00-06:00','Gift cards']
 ],[
 ['winterfest','Ottumwa WinterFest','103 Church St.','Dec. 11–13 · Central time','Ice skating and a weekend vendor market. Check the organizer for daily hours.','https://www.gopip.org/events/ottumwa-winterfest','2026-12-13T21:00:00-06:00'],
 ['hometown-market','Hometown Christmas Craft & Vendor Event','Bridge View Center','Sat, Dec. 19 · 9 a.m.–3 p.m. CT','Free entry to the craft and vendor market.','https://www.bridgeviewcenter.com/events/hometown_christmas_craft_vendor_event_2026_12_19/','2026-12-19T15:00:00-06:00']
 ]),
 'pella': extraTown('Pella','IA','pella','Franklin Street, Pella','Franklin_Street,_Pella,_Iowa.jpg','Paul VanDerWerf','CC BY 2.0','https://creativecommons.org/licenses/by/2.0/',[
 ['pella-flatbreads','West Side Social','Half-price flatbreads','Half price','Pella · Tuesdays','Every Tuesday; dine in or use FLATBREADTUESDAY for carryout.','https://www.westsidesocialpella.com/menu','2026-12-28T00:00:00-06:00'],
 ['pella-dollar-wings','West Side Social','$1 wings on Sundays','$1 each','Pella · Sundays','Dine-in only. Wings are sold in orders of five; see the menu for options.','https://www.westsidesocialpella.com/menu','2026-12-28T00:00:00-06:00']
 ],[
 ['pajamas-pancakes','Pajamas & Pancakes','Pella Opera House','Sat, Dec. 19 · 8:30–10:30 a.m. CT','Tickets: $12 for children under 12 and $6 for accompanying adults.','https://pellaoperahouse.org/event/pajamas-and-pancakes-2026/','2026-12-19T10:30:00-06:00']
 ]),
 'des-moines': extraTown('Des Moines','IA','des-moines','Des Moines skyline','DesMoinesIowaSkyline.jpg','JoshWest.com','CC BY 3.0','https://creativecommons.org/licenses/by/3.0/',[
 ['court-avenue-pizza','Court Avenue Restaurant & Brewing Co.','Half-price pizza','Half price','Downtown Des Moines · Mon–Fri, 3–6 p.m. CT','Available during happy hour at 309 Court Ave. Check with the restaurant for holiday hours.','https://www.courtavebrew.com/','2026-12-20T00:00:00-06:00'],
 ['dam-pub-sangria','The Dam Pub','Half-price sangria on Sundays','Half price','Des Moines · Sundays, 10 a.m.–10 p.m.','Sunday brunch is 10 a.m.–2 p.m. See the venue’s specials.','https://dampubdsm.com/des-moines-the-dam-pub-happy-hours-specials','2026-12-20T00:00:00-06:00'],
 ['lift-martinis','The Lift','$6 martinis at happy hour','$6','Des Moines · Sun–Thu, 5–7 p.m.','The bar also lists $1 off draft beer during happy hour.','https://www.dmlift.com/','2026-12-20T00:00:00-06:00']
 ],[
 ['christkindlmarket','Christkindlmarket Des Moines','Principal Park','Dec. 11–13 · Central time','Free admission. Friday and Saturday 11 a.m.–9 p.m.; Sunday 11 a.m.–5 p.m.','https://christkindlmarketdsm.com/about/2026-dates-and-times/','2026-12-13T17:00:00-06:00'],
 ['dome-holidays','Dome for the Holidays','Greater Des Moines Botanical Garden','Sat, Dec. 12 · 5–9 p.m. CT','Evening lights inside the conservatory. Check ticket prices and availability with the garden.','https://dmbotanicalgarden.com/event/dome-for-the-holidays-12-12-26/','2026-12-12T21:00:00-06:00']
 ]),
 'oskaloosa': extraTown('Oskaloosa','IA','oskaloosa','Oskaloosa City Park bandstand','The_Oskaloosa_City_Park_Band_Stand.jpeg','Boscophotos','CC BY-SA 3.0','https://creativecommons.org/licenses/by-sa/3.0/',[
 ['oskaloosa-monday-pizza','Breadeaux Pizza','$9.99 large one-topping pizza','$9.99','Oskaloosa · Mondays','The Oskaloosa shop lists this price on its Monday ordering menu. Confirm fees and availability when ordering.','https://slicelife.com/restaurants/ia/oskaloosa/52577/breadeaux-pizza-oskaloosa/menu','2026-12-29T00:00:00-06:00']
 ],[
 ['painting-with-lights','Painting with Lights','City Square Park','Nightly · 4:45–11 p.m. CT','Walk through downtown’s holiday lights. Check the Chamber’s page for updates.','https://www.mahaskachamber.org/blog/painting_with_lights/','2026-12-31T23:00:00-06:00'],
 ['collector-show','Collector and Vendor Show','Penn Central Mall','Sat, Dec. 19 · 10 a.m.–3 p.m. CT','Browse local vendors and collectibles.','https://www.mahaskachamber.org/calendar/view/mo/2026-12/','2026-12-19T15:00:00-06:00'],
 ['holiday-train','Holiday Train Rides','Oskaloosa','Tue, Dec. 22 · 5–7 p.m. CT','See the Chamber calendar for details.','https://www.mahaskachamber.org/calendar/view/mo/2026-12/','2026-12-22T19:00:00-06:00']
 ]),
 'knoxville': extraTown('Knoxville','IA','knoxville','Marion County Courthouse, Knoxville','Marion_county_courthouse.jpg','EvilAleccat','CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/',[
 ['knoxville-specialty-pizza','Domino’s Knoxville','$9.99 each for select medium specialty pizzas','$9.99 each','Knoxville · 711 W. Pleasant St.','Choose the Mix & Match specialty pizza offer. Check the Knoxville store for availability and final price; delivery fees may apply.','https://pizza.dominos.com/iowa/knoxville/711-w-pleasant-st','2026-12-28T00:00:00-06:00']
 ],[
 ['teen-ornaments','Teen DIY Giveaway Ornaments','Knoxville Public Library','Sat, Dec. 12 · 12:30 p.m. CT','Check the library’s December calendar for the craft activity.','https://www.knoxville.lib.ia.us/application/files/5917/9511/9380/2026_CALENDAR_2.pdf#page=1','2026-12-13T00:00:00-06:00'],
 ['wreaths-across-america','Wreaths Across America','Graceland Cemetery','Sat, Dec. 19 · noon CT','See the organizer for venue details and volunteer information.','https://www.wreathsacrossamerica.org/pages/16064/Overview/?relatedId=42832','2026-12-20T00:00:00-06:00']
 ]),
 'minneapolis': extraTown('Minneapolis','MN','minneapolis','Stone Arch Bridge, Minneapolis','Stone_Arch_Bridge,_Minneapolis_(17183544635).jpg','Tony Webster','CC BY 2.0','https://creativecommons.org/licenses/by/2.0/',[
 ['binas-five-dollar-sides','Bina’s','$5 fries, pickle fries or chips and dip','$5','Northeast Minneapolis · Sun–Fri, 3–6 p.m.','Select happy-hour sides at 1404 Quincy St. NE. Check the current menu.','https://binasbar.com/','2026-12-20T00:00:00-06:00'],
 ['mayslacks-sunday-apps','Mayslack’s','Half-price appetizers on Sundays','Half price','Northeast Minneapolis · Sundays','Check the weekly specials for the current menu and terms.','https://mayslacksbar.com/specials/','2026-12-20T00:00:00-06:00']
 ],[
 ['christkindl-market','Minneapolis Christkindl Market','Minneapolis','Dec. 11–13 and 18–20 · Central time','German-style outdoor market with local vendors. Friday 4–9 p.m.; Saturday 11 a.m.–9 p.m.; Sunday 11 a.m.–7 p.m.','https://www.minneapolis.org/show-up/holiday/','2026-12-20T19:00:00-06:00'],
 ['sounds-daytons','Free music at Dayton’s Holiday Market','700 Nicollet Mall','Sat, Dec. 19 · 11 a.m.–1 p.m. CT','Hear Daniel the Violinist, part of the city’s Sounds of the Season series.','https://www.minneapolismn.gov/things-to-do/events/2026-events/dec/sounds-of-the-season/','2026-12-19T13:00:00-06:00']
 ])
});
function extraTown(name,state,photo,caption,file,author,license,licenseUrl,deals,events){
 return {name,state,photo,caption,body:photo,bodyCaption:caption+' · area photo',credits:[[caption,'https://commons.wikimedia.org/wiki/File:'+file,author,licenseUrl,license]],extra:{deals,events}};
}
const nationalOfferKind='Fast food';
const nationalCoupons=[
 ['mcd-medium-fries','McDonald’s','Free medium fries with a $1+ purchase','Free fries','National offer · Participating locations','Weekly in the app with Rewards opt-in; $1 minimum before tax. Not valid for McDelivery.','https://www.mcdonalds.com/us/en-us/deals.html','2027-01-01T05:00:00Z',nationalOfferKind],
 ['wendys-friday-fries','Wendy’s','Free fries with a $5 qualifying order','Free fries','National offer · Fridays at participating locations','Pick any size. Check the app for eligibility and restrictions before ordering.','https://www.wendys.com/offers-coupons','2026-12-25T05:00:00Z',nationalOfferKind],
 ['tacobell-happier-hour','Taco Bell','$1 medium fountain drink or regular Freeze','$1','National offer · Daily 2–5 p.m. at participating locations','Select drinks during Happier Hour. Check your local restaurant.','https://help.tacobell.com/s/faq/when-is-taco-bell-happier-hour','2026-12-25T05:00:00Z',nationalOfferKind],
 ['dunkin-six-meal','Dunkin’','$6 breakfast meal deal','$6','National offer · Through Dec. 31 at participating locations','Bacon, egg and cheese sandwich, hash browns and a medium hot or iced coffee. No substitutions or stacking.','https://news.dunkindonuts.com/news/dunkin-new-holiday-menu-and-play-doh-collection-december-2026','2027-01-01T05:00:00Z',nationalOfferKind],
 ['dominos-mix-match','Domino’s','$6.99 each when you order two or more','$6.99','National offer · Participating locations','Eligible Mix & Match items only. Confirm price and availability at your store.','https://www.dominos.com/deals','2026-12-25T05:00:00Z',nationalOfferKind]
];
const editorialDeal=([id,merchant,offer,art,sub,terms,url,until,kind='Local food'],index)=>({id,merchant,offer,art,sub,terms,url,until:until||'2026-12-20T00:00:00-05:00',kind,merchArt:kind==='Gift cards'?'gift':'plate',theme:['ocean','rust','gold','teal','violet'][index%5]});
const editorialEvent=([id,title,place,when,desc,url,until])=>({id,title,place,when,desc,url,until});
export const currentNationalCoupons=(now=Date.now())=>nationalCoupons.map(editorialDeal).filter(d=>now<Date.parse(d.until));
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
 const cityDeals=cfg.extra.deals.map(editorialDeal).filter(d=>now<Date.parse(d.until));
 const existing=(isDaytona?deals:[]).filter(d=>now<Date.parse(d.until||d.reviewBy));
 const localDeals=isDaytona?[...existing.slice(0,1),...cityDeals,...existing.slice(1)]:cityDeals;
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
 for (const item of markup) (item.startsWith('<article ') ? photos : compact).push(item);
 return `<div class="${photoClass}" data-town-photo-grid${photos.length?'':' hidden'}>${photos.join('')}</div><div class="town-compact-post-grid" data-town-compact-grid${compact.length?'':' hidden'}>${compact.join('')}</div>`;
}

export function mountDaytona(host, {preview=false,assetBase='./',now=Date.now(),town='daytona-beach',platformDeals=[],findTowns}={}) {
 const key=Object.hasOwn(cityData,town)?town:'daytona-beach';
 const cfg=cityData[key];const city=cfg.name;const isDaytona=key==='daytona-beach';const unifiedTown=true; const editorial=true; const isOrlando=key==='orlando';
 const state=cfg.state||'FL';
 const publicTown='https://beezio.co/directory/'+state.toLowerCase()+'/'+key;
 const area=new URLSearchParams({city,state}).toString();
 const PATHS={...DAYTONA_PATHS,local:'https://beezio.co/marketplace?area=local&town_shop=1&'+area+'&utm_source=beezio_town&utm_medium=site&utm_campaign='+key,deal:'https://beezio.co/deals?'+area,homes:'https://beezio.co/real-estate?'+area,events:'https://beezio.co/events?'+area,town:publicTown+'?view=directory#businesses',list:'https://beezio.co/signup?intent=community&'+area,sell:'https://beezio.co/signup?intent=sell&'+area,earn:'https://beezio.co/earn?'+area,promotions:'https://beezio.co/business/promotions?'+area};
 const townSearch='https://beezio.co/home?changeLocation=1&'+area;
 const planning=(params={})=>'https://beezio.co/local-plan?'+new URLSearchParams({city,state,...params});
 const scopedSearchUrl=(target)=>{const url=new URL(target);const from=new URLSearchParams(location.search);
  for(const k of ['ref','ambassador','recruit','influencer','ic']) {const v=from.get(k);if(v&&/^[A-Za-z0-9_-]{1,64}$/.test(v))url.searchParams.set(k,v);}
  return url.href;};
 const townIndex='https://beezio.co/site-index';
 const addItem='https://beezio.co/business/products/add?'+area;
 const root=host.shadowRoot||host.attachShadow({mode:'open'});
 const photoFor=d=>{const entry=reviewedDealPhoto(d);return entry&&townCardPhoto(entry.url)?entry:(preview&&restaurantReviewPhotos[d.merchant]?{url:assetBase+'restaurant-review/'+restaurantReviewPhotos[d.merchant][0]+'.webp',alt:restaurantReviewPhotos[d.merchant][1],source:restaurantReviewPhotos[d.merchant][2]}:null);};
 const pic=(f)=>safe(assetBase+f+'.webp');
 const beeURL=safe(assetBase+'beezio-bee.png');
 const bee=(className='bee-mark')=>`<img class="${className}" src="${beeURL}" width="192" height="192" alt="" aria-hidden="true">`;
 const live=(u)=>here(u,new URLSearchParams(location.search));
 const shareButton=(title,url,id='')=>`<button type="button" class="share-button" data-share="${safe(url)}" data-share-title="${safe(title)}" ${id?`data-share-offer="${safe(id)}"`:''} aria-label="Share ${safe(title)}">${icon('share')} Share</button>`;
 const beezioShare=publicTown;
 const offerLink=d=>d.native?d.url:preview?PATHS.deal:beezioShare+'?offer='+encodeURIComponent(d.id);
 const eventLink=e=>e.native?e.url:preview?PATHS.events:beezioShare+'?event='+encodeURIComponent(eventId(e));
 const offerPreview=(kind,id)=>'?city='+encodeURIComponent(key)+'&'+kind+'='+encodeURIComponent(id);
 const activeGoods=(isDaytona?goods:[]).filter(x=>!x.until||now<Date.parse(x.until));
 const ownerKey='beezio.town.saved.v1.'+key;
 let saved=new Set();
 try{const prior=JSON.parse(localStorage.getItem(ownerKey)||'[]');if(Array.isArray(prior))saved=new Set(prior.filter(id=>activeGoods.some(x=>x.id===id)));}catch{}
 const smallGoods=(p)=>activeGoods.filter(g=>g.shop===p.name).map(g=>`<a class="item-inline" href="${live(g.url)}"><span>${g.name}</span><span>${g.price||'See details'}</span></a>`).join('');
 const marketCard=(g)=>`<article class="market-item"><div class="item-art ${g.style}" aria-hidden="true">${g.pic?`<img src="${pic(g.pic)}" alt="" width="600" height="390" loading="lazy">`:`<span>${icon(g.art)}</span><i>${g.topic==='Shop'?'DAYTONA FIND':g.topic==='Eat'?'LOCAL MENU':g.topic==='Hire'?'LOCAL SERVICE':'GO EXPLORE'}</i>`}${g.caption?`<small class="shot-caption">${g.caption}</small>`:''}</div><div class="item-info"><p class="item-merchant">${g.shop}</p><h3>${g.name}</h3><p class="item-area">${g.area}</p><p>${g.note}</p><div class="item-price">${g.price||'See business for details'}</div><div class="item-actions"><a class="text-link" href="${live(g.url)}">${g.action}</a><button class="save-item" type="button" data-save="${g.id}" aria-pressed="${saved.has(g.id)}" aria-label="${saved.has(g.id)?'Remove':'Save'} ${g.name}">${icon('heart')} ${saved.has(g.id)?'Saved':'Save'}</button>${shareButton(g.name,g.url)}</div></div></article>`;
 const featured=(row, image, alt)=>`<article class="featured"><img src="${pic(image)}" alt="${safe(alt)}" loading="lazy" width="700" height="420"><div class="feature-body"><span class="flag">${row.id==='hilton'?'WEDDING VENUE':'THINGS TO DO'}</span><h3>${row.name}</h3><p>${row.desc}</p><a class="text-link" href="${live(row.url)}">${row.label}</a></div></article>`;
 const card=(p)=>`<article class="listing"><div class="symbol ${p.cats[0]}">${icon(p.icon)}</div><div><p class="location">${p.where}</p><h4>${p.name}</h4><p>${p.desc}</p> ${smallGoods(p)?`<div class="item-shelf"><strong>What you can get</strong>${smallGoods(p)}</div>`:''}<div class="tags">${p.tags.map(t=>`<span>${t}</span>`).join('')}</div><a class="text-link" href="${live(p.url)}">${p.label||'Visit official website'}</a> ${shareButton(p.name,p.url)}</div></article>`;
 const {localDeals,upcoming:reviewedEvents,townBusinesses}=currentReviewedTown(city,state,now);
 let activeEvents=reviewedEvents;
 const liveDeals=platformDeals.filter(d=>d&&/^\/deals\/[0-9a-f-]{36}$/i.test(d.href)&&Number.isFinite(d.ends)&&d.ends>now).map(d=>({id:'beezio-'+d.id,merchant:'Beezio local listing',offer:d.title,art:'Local deal',kind:'On Beezio',theme:'gold',merchArt:'tag',sub:city+' · On Beezio',terms:'See the Beezio listing for terms and availability.',url:'https://beezio.co'+d.href,image:d.image,native:true}));
 const officialPicks=orlandoOfficialPicks(key,now).filter(group=>!group.listing);
 const officialSections=officialPicks.map(group=>`<section class="orlando-official orlando-official-${group.color}" aria-label="${safe(group.label)}">
   <p class="kicker">${group.listing?'FROM THE SOURCE · CONTACT DIRECT':'PLAN AN EVENT'}</p><h2>${safe(group.label)}</h2>
   ${group.listing?'<p>See photos, current price and availability on the listing site. No Beezio checkout.</p>':''}
   ${group.color==='venues'?'<p>Find a venue or browse Orlando vendors by specialty. Contact each business directly for prices and availability.</p>':''}
   <ul class="orlando-directory-links">${group.items.map(item=>`<li><a class="text-link" rel="noopener" href="${safe(item.url)}">${safe(item.title)} ↗</a> <small>${safe(item.provider)} · ${safe(item.text)}</small></li>`).join('')}</ul>
   ${group.color==='venues'?`<nav class="orlando-post-grid" aria-label="Orlando wedding specialties">${[
     ['venue','More venues'],['catering','Catering'],['photos','Photography & video'],['music','DJs & entertainment'],['flowers','Florists'],['cakes','Cakes & bakeries'],
   ].map(([vendor,label])=>`<a class="button outline" href="${live(planning({plan:'wedding',vendor}))}">${label}</a>`).join('')}</nav>`:''}
 </section>`).join('');
 const nationalDeals=currentNationalCoupons(now);
 const townSearchMarkup=`<form class="town-search feed-search" role="search" data-town-search><label for="town-needle">Find it in ${safe(city)}</label><div><input type="search" id="town-needle" name="q" placeholder="Try wedding DJ, car detailing, or deals" autocomplete="off" required><button type="submit">Search local</button></div></form>`;
 const sunPhotoAlt=isOrlando?'Lake Eola Park and downtown Orlando in daylight':cfg.caption;
 const townMosaic=`<div class="editorial-sun-photo"><img src="${pic(isOrlando?'orlando-day-cc':cfg.photo)}" alt="${safe(sunPhotoAlt)}" width="1360" height="1020" fetchpriority="high"><a href="${live(PATHS.town)}">Explore ${safe(city)} ↗</a><small>${safe(isOrlando?'Lake Eola Park · Orlando':cfg.caption)}</small></div>`;
 const displayDeals=[...liveDeals,...localDeals.slice(0,2),...nationalDeals.slice(0,1),...localDeals.slice(2),...nationalDeals.slice(1)];
 const marketDoor=`<section class="market-door" aria-labelledby="market-door-heading"><div class="market-door-head"><div><p class="kicker">SHOP ON BEEZIO</p><h2 id="market-door-heading">Beezio Marketplace</h2><p>Shop items near ${safe(city)} or browse products that ship nationwide.</p></div><a class="button primary" href="${live(PATHS.local)}">Shop Marketplace</a></div>
 <a class="text-link" href="${live(PATHS.nationwide)}">Browse the nationwide marketplace</a>${unifiedTown?'<div data-town-marketplace-picks></div>':''}</section>`;
 const discoveryMenus=`<details class="feed-category-menu"><summary>Browse by business category</summary><div>
 ${[['restaurants','Restaurants'],['retail','Shopping'],['services','Local services'],['automotive','Automotive'],['vehicles','Dealerships'],['things-to-do','Things to do']].map(([value,label])=>`<a class="button outline" href="${live(planning({category:value}))}">${label}</a>`).join('')}</div></details>
 <details class="feed-category-menu"><summary>Plan a wedding, prom or birthday</summary><div>
 ${[['wedding','Wedding'],['prom','Prom'],['birthday','Birthday'],['event','Other event']].map(([value,label])=>`<a class="button outline" href="${live(planning({plan:value}))}">${label} planner</a>`).join('')}</div></details>`;
 root.innerHTML=`<style>${townBaseStyles}\n${townTabletStyles}</style>
 ${`<style data-town-showcase>${townShowcaseStyles}
${townHomeBodyStyles}
${editorial?orlandoEditorialStyles:''}</style>`}
 <section class="market unified-town-layout town-standard-dark${editorial?' town-editorial town-sunlight':''}" aria-label="Beezio ${safe(city)} market">
 ${preview?'<div class="preview-note">PRIVATE PREVIEW <span>Live Beezio is unchanged.</span></div>':''}
 ${preview?`<nav class="pilot-cities" aria-label="Preview towns"><span>PREVIEW TOWNS</span>${Object.entries(cityData).map(([id,o])=>`<a href="?city=${id}" ${id===key?'aria-current="page"':''}>${o.name}</a>`).join('')}</nav>`:''}
 <header class="bar"><a aria-label="Beezio home" class="logo" href="https://beezio.co/">${bee()} Beezio<span class="brand-label">LOCAL</span></a><div class="town-tools">${unifiedTown&&findTowns?`<form class="orlando-town-chooser" data-town-chooser role="search" aria-label="Change town or ZIP"><label for="town-zip-entry">Change town or ZIP</label><div><input id="town-zip-entry" name="town" type="search" placeholder="City or ZIP" maxlength="80" required autocomplete="off"><button type="submit">Go</button></div><div class="orlando-town-result" data-town-result aria-live="polite" hidden></div></form>`:`<a class="locality" href="${live(townSearch)}">${icon('pin')} Change town or ZIP</a><a class="text-link town-index" href="${live(townIndex)}">All towns</a>`}</div></header>
 <header class="feed-mast"><div class="town-standard-hero"><div class="feed-welcome"><p class="kicker">BEEZIO · SHOP LOCAL</p><h1>${editorial?'Discover <span>'+safe(city)+' Local</span>':'<span>'+safe(city)+',</span><br>all in one place.'}</h1><p>${editorial?'This week’s events, local deals, and independent businesses. Find what’s happening near you.':'Shop local. Sell everywhere.'}</p>${editorial?townSearchMarkup:''}<div class="feed-top-actions${unifiedTown?' orlando-header-actions':''}"><a class="button primary" href="${live(PATHS.local)}">Shop Marketplace</a><a class="button ghost" href="#sell-a-product" data-section="sell-a-product">Sell an item</a><a class="button ghost" href="${live(PATHS.earn)}">Earn with Beezio</a><a class="button ghost" href="#promote" data-section="promote">Advertise locally</a></div></div>
 ${editorial?townMosaic:`<div class="town-standard-mosaic"><a class="town-mosaic-primary" href="${live(PATHS.town)}"><img src="${pic(cfg.photo)}" alt="${safe(cfg.caption)}" width="700" height="460" fetchpriority="high"><strong>Explore ${safe(city)} <span aria-hidden="true">↗</span></strong></a><a href="${live(PATHS.deal)}"><strong>Daily Deals <span aria-hidden="true">↗</span></strong></a><a href="${live(planning({plan:'wedding'}))}"><strong>Plan a Wedding <span aria-hidden="true">↗</span></strong></a></div>`}</div></header>
 <div class="feed-sticky">${editorial?'':townSearchMarkup}
 <nav class="feed-tabs" aria-label="Feed filters"><a class="market-tab" href="${live(PATHS.local)}">${icon('bag')} Marketplace</a><a class="market-tab" href="${live(PATHS.homes)}">Homes</a><a class="market-tab" href="${live('https://beezio.co/vehicles?'+area)}">Cars</a>${[['All','All'],['Deals','Daily Deals'],['Businesses','Local Businesses'],['Events','Events'],['Saved','Saved']].map(([key,label],i)=>`<button type="button" data-feed-tab="${key}" aria-pressed="${i===0}">${label}</button>`).join('')}</nav></div>
 <main class="wrap town-home-body">
 ${key==='ottumwa'?`<section class="orlando-local-section" aria-label="Ottumwa business spotlight"><div class="orlando-section-head"><h2>Local Business Spotlight</h2><a class="text-link" href="${live(PATHS.town)}">Browse Ottumwa businesses</a></div><div class="orlando-directory-links"><a class="button outline" href="${live(ottumwaIceCream.url)}" aria-label="Visit Christian’s Ice Cream"><img src="${safe(ottumwaIceCream.logo)}" alt="" width="72" height="48" style="object-fit:contain;flex-shrink:0"> <strong>${safe(ottumwaIceCream.name)}</strong> ↗</a></div></section>`:''}
 ${editorial?'<div data-town-home-shelf></div>':''}
 ${editorial?'':'<div class="town-home-featured"><div data-town-today-spotlight></div></div>'}
 ${editorial?'':'<div data-town-home-shelf></div>'}
 ${unifiedTown?'':marketDoor}
 ${unifiedTown?`<details class="orlando-more-filters"><summary>Categories &amp; event planning</summary>${discoveryMenus}</details>`:discoveryMenus}
 <section class="section search-results" id="town-search-results" aria-label="Search results" tabindex="-1" hidden><div class="section-header"><div><p class="kicker">FIND IT IN ${safe(city.toUpperCase())}</p><h2 data-search-heading>Search results</h2></div><button type="button" class="button outline" data-close-search>Clear search</button></div><div data-search-results aria-live="polite"></div></section>
 <section id="daytona-feed" class="feed-section town-home-board" tabindex="-1" aria-label="${safe(city)} town feed">
 <div class="feed-topline town-home-feed-heading"><div>${unifiedTown?'':'<p class="kicker">LOCAL DEALS · BUSINESSES · EVENTS</p>'}<h2 data-feed-title>${safe(city)} Local</h2></div><a class="text-link" href="${live(PATHS.town)}">Browse local businesses</a></div>
 <div data-feed-content></div></section>
 ${editorial?'<div class="town-home-featured"><div data-town-today-spotlight></div></div>':''}
 <div data-town-marketplace-anchor></div>${unifiedTown?`<div data-town-marketplace-section>${marketDoor}</div>`: ''}

 ${editorial?'<div data-editorial-inventory-anchor></div><div class="editorial-inventory" data-editorial-inventory>':''}
 ${unifiedTown?`<nav class="orlando-local-links town-home-realty" aria-label="Local homes and cars">
 <a href="${live(PATHS.homes)}">${icon('house')}<span><strong>Homes &amp; land</strong><small>Browse ${safe(city)} properties</small></span></a>
 <a href="${live('https://beezio.co/vehicles?'+area)}">${icon('car')}<span><strong>Cars &amp; trucks</strong><small>Browse ${safe(city)} vehicles</small></span></a>
 </nav><div data-town-classified-picks></div>${officialSections}<p class="orlando-other-businesses"><a class="text-link" href="${live(PATHS.town)}">Browse more ${safe(city)} businesses</a></p>`:''}
 ${editorial?'</div>':''}
<div class="town-home-footer-panels"><div data-town-publish-links></div>
 <section id="sell-a-product" class="section" tabindex="-1"><div class="how-panel"><p class="kicker">FOR EVERYDAY SELLERS</p><h2>Sell an item on Beezio</h2><p>You can start with one item. You don’t need a paid storefront.</p><ol class="steps"><li><strong>Create a free seller account.</strong> If you already sell, go straight to Add a product.</li><li><strong>Make your listing.</strong> Add photos, a price, and pickup or shipping options.</li><li><strong>Publish and share.</strong> Send people to the item’s Beezio page. They buy through Marketplace.</li></ol><div class="how-actions"><a class="button primary" href="${live(PATHS.sell)}">Create seller account</a><a class="button outline" href="${live(addItem)}">Already a seller? Add a product</a>${unifiedTown?`<a class="button ghost" href="${live(PATHS.earn)}">Earn with Beezio</a>`:''}</div></div></section>

 <section id="promote" class="section" tabindex="-1"><aside class="ad-example" id="featured-example" hidden><span class="ad-label">SPONSORED · SAMPLE</span><strong>Your business in the town feed</strong><p>A labeled spotlight can take a shopper to a product, menu, or quote.</p><button class="button outline" type="button" data-dismiss-example>Hide example</button></aside><aside class="ad-example" id="deal-example" hidden><span class="ad-label">PROMOTED · SAMPLE</span><strong>Your offer in the town feed</strong><p>Offer amount, dates, a link, and a shareable card. This sample is not redeemable.</p><button class="button outline" type="button" data-dismiss-example>Hide example</button></aside><div class="promote"><div><p class="kicker">FOR ${safe(city.toUpperCase())} BUSINESSES</p><h2>Get your business in front of local shoppers.</h2><p>Help people in ${safe(city)} find your business, shop your products, or discover your next special.</p><div class="how-actions"><a class="button primary" href="${live(PATHS.list)}">List your business free</a><a class="button ghost" href="${live(PATHS.sell)}">Open a free store</a><a class="button ghost" href="${live(PATHS.promotions)}">Explore local promotions</a></div></div><div class="placement-menu"><p class="kicker">OPTIONAL WAYS TO STAND OUT</p><div><strong>Featured Business</strong><span>Show shoppers what you offer, with a link to your product, menu, or quote page.</span>${preview?'<button type="button" data-ad-example="featured-example">Preview featured spot</button>':''}</div><div><strong>Promoted Daily Deal</strong><span>Give local shoppers a reason to stop by with a special they can share.</span>${preview?'<button type="button" data-ad-example="deal-example">Preview promoted deal</button>':''}</div><p class="placement-note">See what’s available in Business Promotions.</p></div></div></section>
</div>
 <dialog class="share-dialog" aria-labelledby="share-title"><div class="share-poster"><b>Beezio <span>SHOP LOCAL</span></b><div data-share-photo hidden></div><p data-poster-type></p><h2 id="share-title"></h2><strong data-poster-merchant></strong><p data-poster-terms></p><p data-beezio-signoff class="beezio-share-signoff" hidden>${shareSignoff}</p></div><div class="share-tools"><label for="share-url">Link to share</label><div class="share-link-row"><input id="share-url" readonly><button type="button" data-copy-share class="button primary">Copy link</button></div><p data-share-note></p><a data-exact-preview hidden class="text-link">Open this exact card privately</a><p data-share-status role="status"></p><details class="share-caption-preview" data-caption-preview hidden><summary>View share text</summary><textarea aria-label="Deal share text" data-caption-text readonly rows="4"></textarea></details><div class="share-controls"><button type="button" data-copy-caption class="button outline" hidden>Copy deal and link</button><button type="button" data-system-share class="button outline">Share…</button><button type="button" data-download-share class="button outline" hidden>Download deal card</button><button type="button" data-close-share class="button outline">Close</button></div></div></dialog>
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
 const plusBusinesses=(isDaytona?townBusinesses.filter(x=>['hilton','joes','parasail','zip','kia','planner','dj'].includes(x.id)):townBusinesses).map(x=>({id:x.id,name:x.name,shop:x.where,note:x.desc,action:x.label||'Visit business',url:x.url,pic:x.pic,art:x.icon,topic:'Hire'}));
 const allDeals=displayDeals.map(x=>post('Deals',x));
 const allBusinesses=[...businesses,...plusBusinesses].map(x=>post('Businesses',x));
 const eventRows=()=>isOrlando&&activeEvents.length>2?[activeEvents[0],...activeEvents.slice(1).filter(x=>x.id==='dazzling-nights'),...activeEvents.slice(1).filter(x=>x.id!=='dazzling-nights')]:activeEvents;
 const allEvents=()=>eventRows().map(x=>post('Events',x));
 const failedFeedPhotos=new Set();
 let selectedMerchant='';
 let feedMode='All';
 function feedArt(src,alt,contain=false,context=''){return `<figure class="post-media ${contain?'product-photo':''}"><img src="${src}" alt="${safe(alt)}" width="640" height="430" loading="lazy">${context?`<figcaption>${safe(context)}</figcaption>`:''}</figure>`;}
 function renderPost({type,record:x}){
  const deals=type==='Deals',evt=type==='Events';
  const tag=deals?'BEEZIO DAILY DEAL':evt?'LOCAL EVENT':'LOCAL BUSINESS';
  const name=deals?dealTitle(x):(x.name||x.title);
  const merchant=deals?x.merchant:evt?x.place:x.shop;
  const meta=evt?x.when:deals?x.sub:x.area||'';
  const desc=deals?x.terms:x.note||x.desc;
  const chain=deals?nationalCouponArt(x.id):null;
  const restaurantPhoto=deals?photoFor(x):null;
  const eventMedia=!evt?'':x.native?(townCardPhoto(x.photo)?feedArt(safe(x.photo),x.title):''):isOrlando
    ? x.id==='dazzling-nights'||String(x.place||'').includes('Leu Gardens')
      ? feedArt(pic('leu-gardens-cc'),'Harry P. Leu Gardens',false,'Leu Gardens · venue photo')
      : String(x.place||'').includes('Lake Eola')
        ? feedArt(pic('orlando-day-cc'),'Lake Eola Park, Orlando',false,'Lake Eola Park · venue photo')
        : feedArt(pic(cfg.body),cfg.bodyCaption,false,'Orlando · area photo')
    : (x.id==='dazzling-nights'?'':feedArt(pic(cfg.body),cfg.bodyCaption,false,cfg.bodyCaption));
  const chosenHero=deals?(restaurantPhoto?`<figure class="post-media restaurant-photo"><a class="post-photo-offer" href="${live(x.url)}" aria-label="${safe(name)}"><img src="${safe(restaurantPhoto.url)}" alt="${safe(restaurantPhoto.alt)}" width="640" height="390" loading="lazy"></a>${restaurantPhoto.source?`<figcaption><a href="${safe(restaurantPhoto.source)}" rel="noreferrer">Photo: ${safe(restaurantPhoto.credit||x.merchant)}</a>${restaurantPhoto.license?` · <a href="${safe(restaurantPhoto.license)}" rel="noreferrer">${safe(restaurantPhoto.licenseLabel||'Photo license')}</a>`: " "}</figcaption>`:''}</figure>`:''):evt?eventMedia:x.pic?feedArt(pic(x.pic),x.caption||x.shop,false,x.caption||''):'';
  const offerArt = deals && (!chosenHero || failedFeedPhotos.has(x.id))
    ? `<a class="town-deal-ticket" href="${live(x.url)}" aria-label="${safe(name)}">${icon(x.kind==='Gift cards'?'gift':'tag')}<strong>${safe(x.art||'Local deal')}</strong><small>Beezio offer graphic</small></a>` : '';
  const hero=offerArt || chosenHero;
  const price=x.price;
  const eventDate=evt&&!/^Through\b/i.test(meta)&&/\b([A-Z][a-z]{2})\.? (\d{1,2})\b/.exec(meta);
  const avatar=chain?`<span class="post-avatar"><img src="${safe(chain.logo)}" alt="" width="28" height="28" style="object-fit:contain"></span>`:eventDate?'<span class="post-date" aria-hidden="true"><span>'+safe(eventDate[1])+'</span><b>'+safe(eventDate[2])+'</b></span>':'<span class="post-avatar">'+(deals?bee():icon(evt?'calendar':x.art||'pin'))+'</span>';
  const label=deals?(x.app?'Check official offers':'Get the deal'):evt?'Event details':x.action;
  const savedItem=!evt&&!deals&&activeGoods.some(i=>i.id===x.id);
  const shareMarkup=evt?`<span data-event-key="${safe(eventId(x))}">${shareButton(name,eventLink(x))}</span>`:shareButton(name,deals?offerLink(x):x.url,deals?x.id:'');
  if(!hero || (!deals && failedFeedPhotos.has(x.id))) return `<div class="orlando-directory-links" id="${deals?'deal-':evt?'event-':''}post-${safe(evt?eventId(x):x.id)}" tabindex="-1"><a class="button outline" href="${live(x.url)}">${safe(name)} ${evt?'· '+safe(meta):''} ↗</a> ${shareMarkup}</div>`;
  return `<article ${chain?'data-national-coupon':''} data-feed-photo-id="${safe(x.id)}" class="feed-post ${deals?'deal-post':evt?'event-post':'business-post'}" id="${deals?'deal-':evt?'event-':''}post-${safe(evt?eventId(x):x.id)}" tabindex="-1"><div class="post-by">${avatar}<div><strong>${safe(merchant)}</strong><small>${tag}${meta?' · '+safe(meta):''}</small></div></div>${hero}<div class="post-copy"><h3>${safe(name)}</h3>${price?`<p class="post-price">${safe(price)}</p>`:''}<p>${safe(desc)}</p></div><div class="post-actions"><a class="button primary" href="${live(x.url)}" aria-label="${safe(label+' · '+name)}">${safe(label)}</a>${evt?`<span data-event-key="${eventId(x)}">${shareButton(name,eventLink(x))}</span>`:shareButton(name,deals?offerLink(x):x.url,deals?x.id:'')}${savedItem?`<button class="save-item" type="button" data-save="${x.id}" aria-pressed="${saved.has(x.id)}" aria-label="${saved.has(x.id)?'Remove':'Save'} ${safe(name)}">${icon('heart')} ${saved.has(x.id)?'Saved':'Save'}</button>`:''}</div></article>`;
 }
 const feedContent=root.querySelector('[data-feed-content]');
 const featuredTownMount=document.createElement('div');
 featuredTownMount.setAttribute('data-town-featured-mount','');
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
   if(national || card) {
    const recordId=(national||card).dataset.feedPhotoId;
    if(recordId && !failedFeedPhotos.has(recordId)) {
     failedFeedPhotos.add(recordId);
     const entry=[...allDeals,...allBusinesses,...allEvents()].find(({record})=>record.id===recordId);
     const failedCard=national||card;
     const photoGrid=failedCard.closest('[data-town-photo-grid]');
     const compactGrid=photoGrid?.nextElementSibling;
     if(national) failedCard.remove();
     else if(entry&&entry.type!=='Deals'&&compactGrid?.matches('[data-town-compact-grid]')) {
      compactGrid.insertAdjacentHTML('beforeend',renderPost(entry));
      compactGrid.hidden=false;
      failedCard.remove();
     } else if(entry) failedCard.outerHTML=renderPost(entry);
     if(photoGrid&&!photoGrid.childElementCount) photoGrid.hidden=true;
    }
   } else if(frame) frame.hidden=true;
  }
 },true);
 function renderFeed(){
  if(inventorySection&&inventoryAnchor) inventoryAnchor.after(inventorySection);
  if(marketplaceSection&&marketplaceAnchor) marketplaceAnchor.after(marketplaceSection);
  const events=allEvents();
  const mixed=[];for(let i=0;i<Math.max(allDeals.length,events.length,allBusinesses.length);i++)for(const item of [allDeals[i],events[i],allBusinesses[i]])if(item)mixed.push(item);
  const visibleDeals=allDeals.filter(({record})=>record.kind!==nationalOfferKind||!failedFeedPhotos.has(record.id));
  const dataset=feedMode==='Deals'?visibleDeals:feedMode==='Businesses'?allBusinesses:feedMode==='Events'?events:feedMode==='Saved'?allBusinesses.filter(x=>saved.has(x.record.id)):mixed;
  feedTitle.textContent=feedMode==='All'?(unifiedTown?'Around '+city:city+' Local'):feedMode==='Businesses'?'Local Businesses':feedMode==='Deals'?'Daily Deals':feedMode==='Saved'?'Saved in this browser':'Upcoming Events';
  for(const b of root.querySelectorAll('[data-feed-tab]'))b.setAttribute('aria-pressed',String(b.dataset.feedTab===feedMode));

  feedContent.toggleAttribute('data-home-all',unifiedTown&&feedMode==='All');
  if(unifiedTown&&feedMode==='All'){
   const shopDeals=[...liveDeals,...localDeals];
   const merchants=[...new Set(shopDeals.map(deal=>deal.merchant))].slice(0,6);
   const featuredDeals=allDeals.filter(({record})=>record.kind!==nationalOfferKind&&(!selectedMerchant||record.merchant===selectedMerchant));
   const merchantChoices=merchants.length>1?`<div class="town-deal-choices" aria-label="Filter daily deals by business">
    <button type="button" data-town-merchant="" aria-pressed="${!selectedMerchant}">All deals</button>
    ${merchants.map(name=>`<button type="button" data-town-merchant="${safe(name)}" aria-pressed="${name===selectedMerchant}">${safe(name)}</button>`).join('')}</div>`:'';
   const dealsSection=['Daily Deals',featuredDeals,PATHS.deal,'See all daily deals','deals'];
   const couponSection=['Discounts &amp; Coupons',allDeals.filter(({record})=>record.kind===nationalOfferKind&&!failedFeedPhotos.has(record.id)&&photoFor(record)),PATHS.deal+'#national-coupons','See all coupons','discounts'];
   const businessSection=['Local Businesses',allBusinesses.filter(({record})=>record.id!==ottumwaIceCream.id),PATHS.town,'Browse local businesses','businesses'];
   const eventSection=['Upcoming Events',events,PATHS.events,'See all upcoming events','events'];
   const mainSections=editorial?[dealsSection,couponSection,eventSection,businessSection]:[dealsSection,businessSection,couponSection,eventSection];
   feedContent.innerHTML=mainSections.map(([label,posts,link,action,kind],index)=>`<section class="orlando-local-section" data-town-section="${kind}" aria-labelledby="orlando-section-${index}">
    <div class="orlando-section-head"><h3 id="orlando-section-${index}">${label}</h3><a class="text-link" href="${live(link)}">${action}</a></div>
    ${kind==='deals'?merchantChoices:''}
    ${groupTownFeedMarkup(posts.map(renderPost))}${kind==='events'&&!posts.length?'<p class="editorial-empty-note">No upcoming events are listed yet. Check the events page for updates.</p>':''}${kind==='businesses'?'<div data-town-featured-businesses></div>':''}</section>`).join('');
   if(marketplaceSection) feedContent.querySelector('[data-town-section=deals]')?.after(marketplaceSection);
   if(inventorySection&&marketplaceSection) marketplaceSection.after(inventorySection);
   feedContent.querySelector('[data-town-featured-businesses]')?.append(featuredTownMount);
   return;
  }
  feedContent.innerHTML=dataset.map(renderPost).join('')||(feedMode==='Saved'?'<p>Tap Save on a local find to keep it here for later.</p>':`<p>There are no current cards in this section. <a href="${live(PATHS.nationwide)}">Browse the full marketplace</a>.</p>`);
 }
 renderFeed();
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
  if(!preview) root.querySelector('[data-search-results]').insertAdjacentHTML('beforeend', `<p><a class="text-link" href="${live(planning({q:query}))}">Search more local businesses or start a plan</a></p>`);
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
 function showEvent(id){feedMode='Events';renderFeed();const dst=root.getElementById('event-post-'+id);if(dst){dst.scrollIntoView({block:'center'});dst.focus({preventScroll:true});}}
 function showDeal(id){
  feedMode='Deals';renderFeed();
  const dst=root.getElementById('deal-post-'+id)||root.getElementById('daytona-feed');dst.scrollIntoView({block:'center'});dst.focus({preventScroll:true});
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
   shareData={url:share.dataset.share,title:'Beezio '+city+': '+share.dataset.shareTitle,deal:d,event:ev};
   shareDialog.querySelector('[data-beezio-signoff]').hidden=!d;shareDialog.querySelector('[data-copy-caption]').hidden=!d;
   const captionPreview=shareDialog.querySelector('[data-caption-preview]');
   captionPreview.open=false;captionPreview.hidden=!d;
   shareDialog.querySelector('[data-caption-text]').value=d?[dealTitle(d)+' at '+d.merchant,d.sub,d.terms,'',shareSignoff,shareData.url].join('\n'):'';

   shareUrl.value=shareData.url;shareDialog.querySelector('#share-title').textContent=share.dataset.shareTitle;
   shareDialog.querySelector('[data-poster-type]').textContent=city.toUpperCase()+(d?' DAILY DEAL':ev?' · LOCAL EVENT':' · SHOP LOCAL');
   shareDialog.querySelector('[data-poster-merchant]').textContent=d?.merchant||ev?.place||'';
   shareDialog.querySelector('[data-poster-terms]').textContent=d?.terms||ev?.when||'';
   shareDialog.querySelector('[data-share-note]').textContent=(d||ev)&&preview?'The public link opens Beezio’s '+(d?'deals':'events')+' page. The exact card link works here privately until this layout is live.':'';const exact=shareDialog.querySelector('[data-exact-preview]');exact.hidden=!(preview&&(d||ev));exact.href=d?offerPreview('offer',d.id):ev?offerPreview('event',eventId(ev)):'#';
   shareDialog.querySelector('[data-download-share]').hidden=!d;shareStatus.textContent='';shareDialog.showModal();return;}
  if(t?.closest('[data-close-share]')){shareDialog.close();return;}
  if(t?.closest('[data-copy-share]')){navigator.clipboard?.writeText(shareData.url).then(()=>{shareStatus.textContent='Link copied.';}).catch(()=>{shareUrl.focus();shareUrl.select();shareStatus.textContent='Link selected. Copy it from the field.';});if(!navigator.clipboard){shareUrl.focus();shareUrl.select();shareStatus.textContent='Link selected. Copy it from the field.';}return;}
  if(t?.closest('[data-copy-caption]')){
   if(!shareData.deal)return;const field=shareDialog.querySelector('[data-caption-text]');
   const fallback=()=>{shareDialog.querySelector('[data-caption-preview]').open=true;field.focus();field.select();shareStatus.textContent='Deal text selected. Copy it from the field.';};
   if(navigator.clipboard){navigator.clipboard.writeText(field.value).then(()=>{shareStatus.textContent='Deal and link copied.';}).catch(fallback);}
   else fallback();return;}
  if(t?.closest('[data-system-share]')){navigator.share({title:shareData.title,text:shareData.deal?[dealTitle(shareData.deal)+' at '+shareData.deal.merchant,shareData.deal.sub,shareData.deal.terms,shareSignoff].join('\n\n'):shareData.event?shareData.event.title+' · '+shareData.event.when:shareData.title,url:shareData.url}).catch(e=>{if(e.name!=='AbortError')shareStatus.textContent='Use Copy link to share instead.';});return;}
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
  if(!target)return;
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
 if(directOffer&&displayDeals.some(x=>x.id===directOffer))requestAnimationFrame(()=>showDeal(directOffer));
 else if(root.getElementById(initial))requestAnimationFrame(()=>root.getElementById(initial)?.scrollIntoView());
 return root;
}
