import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export default function TownDiscoveryHeading({ place, changePath, locationControl }: {
  place: string; changePath: string; locationControl?: ReactNode;
}) {
  return <header className="discovery-hero discovery-town-title">
    <h1>{place}</h1>
    <div className="discovery-town-actions">
      {locationControl || <Link to={changePath}>Change location</Link>}
    </div>
  </header>;
}
