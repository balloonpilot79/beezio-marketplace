import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export default function TownDiscoveryHeading({ place, changePath, actions }: {
  place: string; changePath: string; actions?: ReactNode;
}) {
  return <header className="discovery-hero discovery-town-title">
    <h1>{place}</h1>
    <div className="discovery-town-actions">
      <Link to={changePath}>Change location</Link>
      {actions}
    </div>
  </header>;
}
