import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { StoreClassifiedListings } from './ClassifiedListings';
import BusinessActivityCards from './BusinessActivityCards';

export default function StoreLocalActivity({ ownerId }: { ownerId: string }) {
  const deals = useBusinessActivity('daily_deal', undefined, ownerId);
  const events = useBusinessActivity('events', undefined, ownerId);

  return <>
    <StoreClassifiedListings ownerId={ownerId} />
    {deals.rows.length > 0 && <section id="store-deals" className="my-8 space-y-4">
      <h2 className="text-2xl font-bold">Current specials</h2>
      <BusinessActivityCards rows={deals.rows} onStore />
    </section>}
    {events.rows.length > 0 && <section id="store-events" className="my-8 space-y-4">
      <h2 className="text-2xl font-bold">Upcoming events</h2>
      <BusinessActivityCards rows={events.rows} onStore events />
    </section>}
  </>;
}
