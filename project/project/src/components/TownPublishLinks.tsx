import { Link } from 'react-router-dom';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

export default function TownPublishLinks({ area }: { area: DirectoryLocation }) {
  return <details className="town-publish-more"><summary>More ways to post on Beezio</summary><nav className="unified-town-links how-actions" aria-label="Publish on Beezio">
    <Link to={withDirectoryLocation('/signup?intent=community', area)}>Add a local business or service</Link>
    <Link to={withDirectoryLocation('/business/promotions', area)}>Post a deal or discount</Link>
    <Link to={withDirectoryLocation('/business/events', area)}>Post an event</Link>
    <Link to={withDirectoryLocation('/business/listings?kind=property', area)}>List a property</Link>
    <Link to={withDirectoryLocation('/business/listings?kind=vehicle', area)}>List a vehicle</Link>
    <Link to={withDirectoryLocation('/business/products/add', area)}>Add a retail product</Link>
  </nav></details>;
}
