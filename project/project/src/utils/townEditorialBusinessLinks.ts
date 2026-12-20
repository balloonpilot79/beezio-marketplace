// Confirmed links to existing Beezio records. Match by reviewed city + card ID,
// never by a merchant's name alone, so branches and unrelated attractions do not merge.
const links: Readonly<Record<string,string>> = {
  'daytona-beach-fl:joes': '/directory/fl/daytona-beach/way-333300756?category=restaurants&page=3',
  'daytona-beach-fl:go-kart': '/directory/fl/daytona-beach/way-333342823?category=things-to-do&page=1',
  'daytona-beach-fl:lagoon': '/directory/fl/daytona-beach/way-333342823?category=things-to-do&page=1',
  'daytona-beach-fl:copper-biscuit': '/directory/fl/daytona-beach/node-8641480145?category=restaurants&page=2',
  'ottumwa-ia:christians-ice-cream': '/store/christiansicecream',
};
export function townEditorialBusinessPath(market:string,cardId:string){
  const key=market+':'+cardId;
  return Object.hasOwn(links,key)?links[key]:undefined;
}
