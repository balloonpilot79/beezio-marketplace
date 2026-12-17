const deals=[
 {merchArt:'plate',art:'$25',kind:'Local food',id:'pier-dinner',merchant:'Crabby Joe’s',offer:'Three-course pier dinner',sub:'Daytona Beach Shores · Sunglow Pier',terms:'Choose a starter, main, and dessert from the special menu. Daily from 11 a.m. to close through Jan. 31, 2027. Cannot combine with other offers.',url:'https://www.crabbyjoesdaytona.com/happenings/the-belly-buster-special-is-back',until:'2027-02-01T00:00:00-05:00',theme:'ocean'},
 {merchArt:'plate',id:'apex-hour',art:'$7',kind:'Local food',merchant:'Blue Flame',offer:'Apex Hour small bites',sub:'ONE DAYTONA · Mon–Fri, 3–6 p.m.',terms:'The restaurant lists $7 selections, including hot honey pretzel bites and mozzarella sticks. Check the current menu before going.',url:'https://www.blueflamedaytona.com/event/happy-hour/',reviewBy:'2027-01-11T00:00:00-05:00',theme:'rust'},
 {merchArt:'gift',id:'blue-flame-gift',art:'$25',kind:'Gift cards',merchant:'Blue Flame',offer:'$25 bonus card',sub:'With $100 in digital gift cards',terms:'Purchase by Dec. 31, 2026. Allow up to 48 hours for the bonus.',url:'https://www.blueflamedaytona.com/event/extra-cheer-with-every-gift/',until:'2027-01-01T00:00:00-05:00',theme:'gold'},
 {merchArt:'gift',art:'$10',kind:'Gift cards',id:'mai-tai-gift',merchant:'Mai Tai Bar',offer:'$10 reward card',sub:'With every $50 in gift cards',terms:'Buy by Dec. 31, 2026. Reward valid Jan. 1–Mar. 31, 2027, excluding Feb. 14. See terms.',url:'https://www.maitaibar.com/event/holiday-reward-cards-q4/',until:'2027-01-01T00:00:00-05:00',theme:'teal'}
];
const daytonaExtras={
deals:[
 ['hard-deck-half-price-pizza','The Hard Deck Tiki Bar','Half-price pizzas','50% off','2900 Bellevue Ave · Mon–Fri, 3–6 p.m. ET','Order at The Hard Deck during happy hour. Closed Christmas Day; check the restaurant for holiday hours.','https://harddecktiki.com/','2027-01-04T00:00:00-05:00'],
 ['mcks-burger','McK’s Tavern','$6 half-pound burgers and $1 sides','$6','218 S Beach St · Thursdays, 5–10 p.m. ET','Order at McK’s Tavern during Burger Night. Check the official specials page before visiting.','https://www.mckstavernandbrewery.com/daily-specials/','2027-01-11T00:00:00-05:00'],
 ['caribbean-jacks-apps','Caribbean Jack’s','$10 select appetizers','$10','Daytona Beach · Daily 3–6 p.m.','Select happy-hour appetizers at 721 Ballough Rd. Check the current menu.','https://www.caribbeanjacks.com/'],
 ['shores-taco-tuesday','The Shores Resort & Spa','Tacos from $4 each','$4','Daytona Beach Shores · Tuesdays from 5 p.m.','Beef, carnitas, or chicken $4 each; shrimp $6. At Azure, Oceanview Lounge or Tiki Hut.','https://www.shoresresort.com/events/taco-tuesdays/'],
 ['skys-pies-pizza-combo','Sky’s Pies Pizza','Two 14-inch cheese pizzas and 12 knots','$21.99','Daytona Beach · Combo #3','Order direct at 1112 Derbyshire Rd. Check hours and availability.','https://www.skyspiespizza.com/'],
 ['crabby-holiday-voucher','Crabby Joe’s','Buy $100 in gift cards, get a $20 voucher','$20 bonus','Daytona Beach Shores · Through Dec. 25','Buy online or in-store. Voucher redeemable Jan. 1–Feb. 28, 2027.','https://www.crabbyjoesdaytona.com/happenings/holiday-gift-card-deal','2026-12-26T00:00:00-05:00','Gift cards'],
 ['aquarium-fl-resident','Daytona Aquarium & Rainforest Adventure','Florida residents save $5','$5 off','Daytona Beach · Day passes','Buy at the admissions counter and show a valid Florida driver’s license. Closed Christmas Day.','https://www.daytonaaquariumandrainforest.com/faqs/',null,'Things to do'],
 ['lagoon-arcade-double','Daytona Lagoon','$200 arcade credit for $100','2× credit','Daytona Beach · Through Dec. 31','Applies to arcade games, not waterpark admission. Confirm purchase terms on the promotion page.','https://daytonalagoon.com/promotions/200-for-100/','2027-01-01T00:00:00-05:00','Things to do']
],
events:[
 ['one-daytona-mixtape','The Mixtape Kids at ONE DAYTONA','Victory Circle · ONE DAYTONA','Sat, Dec. 19 · 5:30–8 p.m. ET','Free live music. Check the venue page before heading out.','https://www.onedaytona.com/events-calendar/a-not-so-silent-night-featuring-the-mixtape-kids/','2026-12-19T20:00:00-05:00'],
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
 ['baldwin-park-merry-movie','Baldwin Park Community Market: Merry Movie Night','Mayor Glenda Hood Park · 4980 New Broad St','Sat, Dec. 19 · 5:30–9:30 p.m. ET','Free admission. Shop local makers and stay for the outdoor holiday movie.','https://www.orlando.gov/Events/Baldwin-Park-Community-Market-Merry-Movie-Night','2026-12-19T21:30:00-05:00'],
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
const editorialDeal=([id,merchant,offer,art,sub,terms,url,until,kind='Local food'],index)=>({id,merchant,offer,art,sub,terms,url,until:until||'2026-12-20T00:00:00-05:00',kind,merchArt:kind==='Gift cards'?'gift':'plate',theme:['ocean','rust','gold','teal','violet'][index%5]});

export { cityData, editorialDeal };
export function currentEditorialDeals(key, state, now = Date.now()) {
 if (!Object.hasOwn(cityData, key) || (cityData[key].state || 'FL') !== state) return { cityDeals: [], localDeals: [] };
 const cityDeals=cityData[key].extra.deals.map(editorialDeal).filter(d=>now<Date.parse(d.until));
 const existing=(key==='daytona-beach'?deals:[]).filter(d=>now<Date.parse(d.until||d.reviewBy));
 return {cityDeals, localDeals: key==='daytona-beach'?[...existing.slice(0,1),...cityDeals,...existing.slice(1)]:cityDeals};
}
