import { directoryMarkets, isDirectoryCategory } from '../shared/directoryPilot';

const params = new URLSearchParams(location.search);
const market = params.get('market') || '';
const category = params.get('category') || '';
if (Object.prototype.hasOwnProperty.call(directoryMarkets, market)) {
  const { city, state } = directoryMarkets[market as keyof typeof directoryMarkets];
  const query = new URLSearchParams({ city, state, scope: 'local' });
  if (category === 'services' || category === 'automotive') query.set('group', category);
  else if (category === 'restaurants') query.set('q', 'restaurant');
  else if (isDirectoryCategory(category)) query.set('directoryCategory', category);
  location.replace('/stores?' + query);
} else {
  location.replace('/stores');
}
