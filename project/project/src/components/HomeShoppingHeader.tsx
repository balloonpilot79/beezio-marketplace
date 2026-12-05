import type { ReactNode } from 'react';
import { Search } from 'lucide-react';

export default function HomeShoppingHeader({ title = 'Beezio Marketplace and Directory', locationControl, areaEditor, scopes, onSearch, locationNote }: {
  title?: string | null; locationControl: ReactNode; locationNote?: ReactNode; areaEditor?: ReactNode; scopes: ReactNode;
  onSearch: (query: string) => void;
}) {
  return <section className="hm-local-header" aria-label="Shop Beezio">
    {title && <h1 className="sr-only">{title}</h1>}
    <div className="hm-location-row">{locationControl}{locationNote}</div>
    {areaEditor}
    <form aria-label="Search Beezio" className="hm-local-search" onSubmit={event => {
      event.preventDefault();
      onSearch(String(new FormData(event.currentTarget).get('q') || '').trim());
    }}>
      <Search aria-hidden="true" size={20} />
      <input name="q" aria-label="Search products" type="search" placeholder="Search products" maxLength={100} />
      <button type="submit">Search</button>
    </form>
    <nav className="hm-local-scopes" aria-label="Shopping area">{scopes}</nav>
  </section>;
}
