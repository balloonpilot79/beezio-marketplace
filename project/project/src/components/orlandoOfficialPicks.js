// Independently checked editorial links, not listings uploaded by these businesses.
const inventoryUntil = Date.parse('2026-12-19T00:00:00-05:00');
export function orlandoOfficialPicks(town, now) {
 if (town !== 'orlando') return [];
 const inventory = now < inventoryUntil ? [
  { label:'Homes for sale', color:'homes', action:'View the home & contact', listing:true, items:[
    { title:'10570 Glowing Beacon Street', provider:'Pulte Homes · EverBe, Orlando', text:'Caden single-family home · 5 beds · 3 baths · 2,231 sq. ft.', url:'https://www.pulte.com/homes/florida/orlando/orlando/everbe-210984/caden-696254/1157902' },
    { title:'7217 Grace Road', provider:'Listing on Compass · Dr. Phillips, Orlando', text:'3 bedrooms · 2 bathrooms', url:'https://www.compass.com/homedetails/7217-Grace-Rd-Orlando-FL-32819/NHQ99_pid/' },
  ]},
  { label:'Cars from Orlando dealers', color:'cars', action:'View the car & contact dealer', listing:true, items:[
    { title:'2026 Honda Accord Sedan SE', provider:'Holler Honda · Orlando', text:'Sedan · Meteorite Gray Metallic · Stock #TA104245', url:'https://www.hollerhonda.com/new-Orlando-2026-Honda-Accord%2BSedan-SE-1HGCY1F43TA104245' },
  ]},
 ] : [];
 return [...inventory, {label:'Wedding venues',color:'venues',action:'See venues & contact',items:[
    {title:'Harry P. Leu Gardens',provider:'City of Orlando · Audubon Park',text:'Garden ceremony and reception spaces',url:'https://www.leugardens.org/Events/Weddings'},
 ]}];
}
