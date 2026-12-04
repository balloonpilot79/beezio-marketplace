import {
  directoryCategories, directoryMarkets, directorySnapshotRoot, isDirectoryManifest, isDirectoryMarket,
  type DirectoryCategory,
} from '../shared/directoryPilot';

type Business = {
  name: string;
  address?: { line1?: string | null; postal_code?: string | null };
  website?: string | null;
  phone?: string | null;
};
const status = document.querySelector<HTMLParagraphElement>('#directory-status')!;
const list = document.querySelector<HTMLUListElement>('#businesses')!;
const select = document.querySelector<HTMLSelectElement>('#category')!;
const more = document.querySelector<HTMLButtonElement>('#more')!;
const root = import.meta.env.VITE_SUPABASE_URL;
const params = new URLSearchParams(location.search);
const market = params.get('market') || '';
let loadId = 0;

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Directory snapshot unavailable');
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

function link(label: string, href: string) {
  const anchor = document.createElement('a');
  anchor.textContent = label;
  anchor.href = href;
  return anchor;
}

function businessCard(business: Business, place: string) {
  const row = document.createElement('li');
  const name = document.createElement('h2');
  name.textContent = business.name;
  const address = document.createElement('p');
  address.textContent = [business.address?.line1, place, business.address?.postal_code].filter(Boolean).join(' · ');
  row.append(name, address);
  const contact = document.createElement('div');
  if (business.website) {
    try {
      const website = new URL(business.website);
      if (website.protocol === 'https:' || website.protocol === 'http:') {
        contact.append(link('Website', website.href));
      }
    } catch {
      // A malformed source URL should not hide the listing.
    }
  }
  if (business.phone && /^[+0-9(). xX-]{7,40}$/.test(business.phone)) {
    contact.append(link(business.phone, 'tel:' + business.phone.replace(/[^+0-9]/g, '')));
  }
  if (contact.childElementCount) row.append(contact);
  return row;
}

async function start() {
  if (!isDirectoryMarket(market)) {
    status.textContent = 'This city is outside the pilot. Browse Beezio businesses to choose another location.';
    return;
  }
  const { city, state } = directoryMarkets[market];
  const place = `${city}, ${state}`;
  document.querySelector('#market-heading')!.textContent = 'Local businesses in ' + place;
  document.title = `${place} Local Business Directory | Beezio`;
  const homeLink = document.querySelector<HTMLAnchorElement>('#home-link')!;
  homeLink.href = '/?' + new URLSearchParams({ city, state });
  homeLink.textContent = 'Back to ' + city;
  if (!root) {
    status.textContent = 'The local business listings are unavailable right now.';
    return;
  }
  const marketUrl = directorySnapshotRoot(root, market);
  const manifest = await fetchJson<unknown>(marketUrl + 'manifest.json');
  if (!isDirectoryManifest(manifest, market)) {
    throw new Error('Unexpected directory snapshot');
  }
  for (const [key, label] of Object.entries(directoryCategories)) {
    if (manifest.categories[key as DirectoryCategory]?.count) select.add(new Option(label, key));
  }
  if (!select.options.length) {
    status.textContent = 'There are no businesses listed in this directory yet.';
    return;
  }

  const requestedCategory = params.get('category');
  if (requestedCategory && Array.from(select.options).some(option => option.value === requestedCategory)) {
    select.value = requestedCategory;
  }
  const townLink = document.querySelector<HTMLAnchorElement>('#town-link')!;
  function updateNativeDirectoryLink() {
    const filters = new URLSearchParams({ city, state, scope: 'local' });
    if (select.value === 'restaurants') filters.set('q', 'restaurant');
    if (select.value === 'services' || select.value === 'automotive') filters.set('group', select.value);
    townLink.href = '/stores?' + filters;
  }
  updateNativeDirectoryLink();

  let nextPage = 0;
  async function loadPage() {
    const id = ++loadId;
    const category = select.value as DirectoryCategory;
    const pack = manifest.categories[category];
    const path = pack?.pages[nextPage];
    if (!pack || path !== `${manifest.version}/${category}/${nextPage + 1}.json`) {
      status.textContent = 'This category is unavailable.';
      return;
    }
    more.disabled = true;
    status.textContent = 'Loading local businesses…';
    try {
      const businesses = await fetchJson<Business[]>(marketUrl + path);
      if (id !== loadId) return;
      list.append(...businesses.map(business => businessCard(business, place)));
      nextPage += 1;
      status.textContent = `Showing ${list.childElementCount} of ${pack.count} businesses.`;
      more.hidden = nextPage >= pack.pages.length;
      more.textContent = 'Show more businesses';
    } catch {
      if (id !== loadId) return;
      status.textContent = 'These listings couldn’t load. Try again or browse Beezio businesses.';
      more.hidden = false;
      more.textContent = 'Try again';
    } finally {
      if (id === loadId) more.disabled = false;
    }
  }

  document.querySelector<HTMLElement>('#category-controls')!.hidden = false;
  select.addEventListener('change', () => {
    updateNativeDirectoryLink();
    list.replaceChildren();
    more.hidden = true;
    nextPage = 0;
    void loadPage();
  });
  more.addEventListener('click', () => void loadPage());
  await loadPage();
}

void start().catch(() => {
  status.textContent = 'The local directory is unavailable right now. You can still browse Beezio businesses.';
});
