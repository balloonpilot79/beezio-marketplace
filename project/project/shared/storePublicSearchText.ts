import { readBusinessDirectoryListing } from './businessDirectoryListing';
import { isStateCode, stateLabel } from './usStateNames';
import { plainText } from './searchMetadata';

// Only merchant-published directory location, never a profile address or a
// guess from the requested town. Keep a normal CollectionPage/canonical.
export function storePublicSearchText(name: string,bio: unknown,directory: unknown) {
  const titleName=plainText(name)||'Store';
  const description=plainText(bio)||'Explore '+titleName+' on Beezio.';
  const listing=readBusinessDirectoryListing(directory);
  const city=plainText(listing?.city);
  const locality=listing&&city&&isStateCode(listing.state)?city+', '+stateLabel(listing.state):'';
  return {
    title:titleName+(locality?' in '+locality:'')+' | Beezio',
    description:((locality?'Listed in '+locality+'. ':'')+description).slice(0,300),
    locality, bio:description,
  };
}
