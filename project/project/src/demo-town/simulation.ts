import { canBuy, featuredIds, initialCatalog, listing, type Listing } from './catalog';

export type ActivityKind = 'order' | 'booking' | 'tour' | 'drive' | 'rsvp' | 'job';
export type Status = 'New' | 'Paid' | 'Confirmed' | 'Accepted' | 'Proof added' | 'Completed' |
  'Redeemed' | 'Fulfilled' | 'In review' | 'Payout eligible' | 'Paid out' | 'Canceled';
export type Activity = {
  id: string;
  listingId: string;
  title: string;
  business: string;
  kind: ActivityKind;
  status: Status;
  amount: number;
  quantity: number;
  details?: string;
  pickupCode?: string;
  referral?: boolean;
  digital?: boolean;
};
export type Notice = { id: string; title: string; listingId: string; read: boolean };
export type DemoState = {
  catalogRevision?: number;
  listings: Listing[];
  featured: string[];
  cart: Record<string, number>;
  activity: Activity[];
  follows: string[];
  saved: string[];
  notices: Notice[];
  notifications: boolean;
  referral: boolean;
};
export const demoStorageKey = 'beezio:maple-junction-demo:v1';
export const initialState: DemoState = {
  catalogRevision: 2,
  listings: initialCatalog,
  featured: featuredIds,
  cart: {},
  follows: [],
  saved: [],
  notifications: true,
  notices: [],
  referral: false,
  activity: [
    { id: 'MJ-1001', listingId: 'product-0', title: 'Amber candle', business: 'Mill & Maple Goods', kind: 'order', status: 'Paid', amount: 14, quantity: 1 },
    { id: 'MJ-1002', listingId: 'deal-0', title: 'Two lunches for $18', business: 'The Juniper Table', kind: 'order', status: 'Paid', amount: 18, quantity: 1, pickupCode: 'MAPLE-1002' },
    { id: 'MJ-1003', listingId: 'vehicle-0', title: '2024 Honda CR-V EX', business: 'Maple Junction Motors', kind: 'drive', status: 'New', amount: 0, quantity: 1, details: 'Saturday morning works for a sample test drive.' },
    { id: 'MJ-1004', listingId: 'property-0', title: '104 Maple Lane', business: 'Maple Junction Realty', kind: 'tour', status: 'New', amount: 0, quantity: 1, details: 'Interested in an afternoon viewing.' },
    { id: 'MJ-1005', listingId: 'service-0', title: 'Weekly mowing', business: 'Fresh Cut Lawn Co.', kind: 'booking', status: 'New', amount: 45, quantity: 1, details: 'Example booking for Friday afternoon.' },
  ],
};

export function readDemo(): DemoState {
  try {
    const value = JSON.parse(localStorage.getItem(demoStorageKey) || 'null') as DemoState | null;
    if (value && Array.isArray(value.listings) && Array.isArray(value.activity) && Array.isArray(value.notices)) {
      const saved = { ...initialState, ...value };
      if (value.catalogRevision === initialState.catalogRevision) return saved;
      const byId = new Map(value.listings.map(item => [item.id, item]));
      const refreshed = initialCatalog.map(seed => {
        const prior = byId.get(seed.id);
        if (!prior) return seed;
        byId.delete(seed.id);
        const defaultDescription = /^(Explore (this sample listing|a fictional independent shop)|Stop by for local favorites|Sample vehicle with a fictional|Fictional residential listing|Pick a date and send a sample|Pick up two lunch plates\. Test checkout|Browse the fictional market)/;
        const defaultMenuTitle = /^(House lunch plate|Seasonal bakery box|Weekend brunch special)$/;
        return {
          ...prior,
          title: prior.kind === 'menu' && defaultMenuTitle.test(prior.title) ? seed.title : prior.title,
          description: defaultDescription.test(prior.description) ? seed.description : prior.description,
          descriptionLine: prior.descriptionLine.startsWith('Sample ') ? seed.descriptionLine : prior.descriptionLine,
          image: prior.image || seed.image,
          photos: prior.photos?.length ? prior.photos : seed.photos,
        };
      });
      return { ...saved, catalogRevision: initialState.catalogRevision, listings: [...byId.values(), ...refreshed] };
    }
  } catch { /* Demo can run in memory if storage is unavailable. */ }
  return initialState;
}

export function cartLines(state: DemoState) {
  return state.listings.filter(item => item.visible && canBuy(item) && state.cart[item.id] > 0)
    .map(item => ({ item, quantity: Math.min(item.stock, state.cart[item.id]) }))
    .filter(line => line.quantity > 0);
}

export function cartTotals(state: DemoState) {
  const lines = cartLines(state);
  const subtotal = lines.reduce((sum, line) => sum + Math.round(line.item.price * 100) * line.quantity, 0);
  const shipping = lines.some(line => line.item.kind === 'product') ? 495 : 0;
  const tax = Math.round(subtotal * 0.07);
  return { lines, subtotal: subtotal / 100, shipping: shipping / 100, tax: tax / 100, total: (subtotal + shipping + tax) / 100 };
}

export function placeDemoOrder(state: DemoState, id: string) {
  const { lines } = cartTotals(state);
  if (!lines.length) return state;
  const stock = new Map(lines.map(({ item, quantity }) => [item.id, quantity]));
  return {
    ...state,
    cart: {},
    listings: state.listings.map(item => ({ ...item, stock: item.stock - (stock.get(item.id) || 0) })),
    activity: [...lines.map(({ item, quantity }, i): Activity => ({
      id: id + '-' + (i + 1), listingId: item.id, title: item.title, business: item.business,
      kind: 'order', status: 'Paid', amount: Math.round(item.price * quantity * 100) / 100,
      quantity, digital: item.kind === 'digital', referral: state.referral && (item.kind === 'product' || item.kind === 'digital'),
      pickupCode: ['menu', 'deal', 'special'].includes(item.kind) ? id + '-' + (i + 1) : undefined,
    })), ...state.activity],
  };
}

type Transition = { label: string; to: Status; role: 'business' | 'shopper' | 'admin' };
export function transitions(record: Activity): Transition[] {
  if (record.kind === 'job') {
    if (record.status === 'New') return [{ label: 'Accept and simulate payment', to: 'Accepted', role: 'business' }, { label: 'Cancel request', to: 'Canceled', role: 'shopper' }];
    if (record.status === 'Accepted') return [{ label: 'Attach sample photo proof', to: 'Proof added', role: 'business' }];
    if (record.status === 'Proof added') return [{ label: 'Confirm completion', to: 'Completed', role: 'shopper' }, { label: 'Report a problem', to: 'In review', role: 'shopper' }];
    if (record.status === 'In review') return [{ label: 'Approve completed job', to: 'Completed', role: 'admin' }, { label: 'Cancel job', to: 'Canceled', role: 'admin' }];
    if (record.status === 'Completed') return [{ label: 'Simulate next-day eligibility', to: 'Payout eligible', role: 'admin' }];
  }
  if (record.kind === 'order' && record.status === 'Paid') {
    return [record.pickupCode
      ? { label: 'Redeem code', to: 'Redeemed', role: 'business' }
      : { label: 'Mark fulfilled', to: 'Fulfilled', role: 'business' }];
  }
  if (record.kind === 'order' && (record.status === 'Fulfilled' || record.status === 'Redeemed')) {
    return [{ label: record.status === 'Fulfilled' ? 'Simulate payout hold ending' : 'Simulate payout eligibility', to: 'Payout eligible', role: 'admin' }];
  }
  if (record.status === 'Payout eligible') return [{ label: 'Simulate payout', to: 'Paid out', role: 'admin' }];
  if (record.status === 'New') return [{ label: 'Confirm', to: 'Confirmed', role: 'business' }, { label: 'Cancel', to: 'Canceled', role: 'shopper' }];
  if (record.kind === 'booking' && record.status === 'Confirmed') return [{ label: 'Mark completed', to: 'Completed', role: 'business' }];
  return [];
}

export function publishDemoListing(state: DemoState, item: Listing) {
  const notice = item.visible && state.notifications && state.follows.includes(item.business)
    ? [{ id: 'notice-' + item.id, title: item.business + ' posted ' + item.title, listingId: item.id, read: false }]
    : [];
  return { ...state, listings: [item, ...state.listings], notices: [...notice, ...state.notices] };
}

export function demoJob(id: string, kind: string, offer: number, place: string): Activity {
  const provider = kind === 'Mowing' ? 'Fresh Cut Lawn Co.' : 'Northside Snow & Mow';
  return { id, listingId: '', title: kind + ' request', business: provider, kind: 'job', status: 'New', amount: offer, quantity: 1,
    details: place + ' · provider ' + moneyForJob(offer - 5) + ' · demo fee $5.00 · tax ' + moneyForJob(Math.round(offer * 7) / 100) };
}
const moneyForJob = (amount: number) => '$' + amount.toFixed(2);

export const initialBusinessUpdate = listing('town-update', 'update', 'events', 'Welcome to Maple Junction', 'Business update', {
  business: 'Mill & Maple Goods',
  description: 'Take a look around. Explore businesses, place a pretend order, or switch to a sample dashboard to see what happens next.',
});
