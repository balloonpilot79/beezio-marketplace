import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bell, ClipboardList, Plus } from 'lucide-react';
import { isBusiness, kindLabels, listing, money, type Kind, type Listing, type Section } from './catalog';
import { CopyLink } from './CopyLink';
import { dashboard, detail, home, type View } from './routes';
import { initialState, publishDemoListing, transitions, type Activity, type DemoState, type Status } from './simulation';

type Props = {
  view: View;
  selection: string | null;
  state: DemoState;
  setState: Dispatch<SetStateAction<DemoState>>;
  announce: (text: string) => void;
};
const descriptions = {
  order: 'Order', booking: 'Booking', tour: 'Property tour', drive: 'Test drive', rsvp: 'Event reservation', job: 'Job request',
};

function Metrics({ entries }: { entries: [string, number | string][] }) {
  return <dl className="dt-metrics">{entries.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function downloadSample(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function receipt(record: Activity) {
  const contents = [
    'MAPLE JUNCTION / BEEZIO DEMO', 'Sample order ' + record.id, record.title, record.business,
    'Qty ' + record.quantity, 'Item subtotal ' + money(record.amount), 'Status ' + record.status,
    record.pickupCode && 'Sample pickup code ' + record.pickupCode, 'No real payment was collected.',
  ].filter(Boolean).join('\n');
  downloadSample('maple-receipt-' + record.id.toLowerCase() + '.txt', contents);
}

function ActivityList({ records, role, setState, announce }: {
  records: Activity[]; role: 'shopper' | 'business' | 'admin'; setState: Props['setState']; announce: Props['announce'];
}) {
  const [code, setCode] = useState('');
  function update(id: string, status: Status) {
    setState(previous => {
      const item = previous.activity.find(record => record.id === id);
      if (!item || !transitions(item).some(action => action.to === status && action.role === role)) return previous;
      return {
        ...previous,
        activity: previous.activity.map(record => record.id === id ? { ...record, status } : record),
        listings: item.kind === 'rsvp' && status === 'Canceled'
          ? previous.listings.map(value => value.id === item.listingId ? { ...value, stock: value.stock + 1 } : value)
          : previous.listings,
      };
    });
    announce('Demo activity updated.');
  }

  return <>
    {role === 'business' && records.some(record => record.pickupCode && record.status === 'Paid') && <form className="dt-inlineform" onSubmit={event => {
      event.preventDefault();
      const order = records.find(record => record.pickupCode === code.trim().toUpperCase() && record.status === 'Paid');
      if (!order) return announce('That code is unavailable or has already been redeemed.');
      update(order.id, 'Redeemed');
      setCode('');
    }}><label>Pickup code<input value={code} onChange={event => setCode(event.target.value)} required placeholder="Example: MAPLE-1002" /></label>
      <button type="submit" className="dt-btn dt-outline">Verify and redeem</button></form>}
    <ul className="dt-rows">{records.length ? records.map(record => <li key={record.id} className="dt-activity">
      <div><p className="dt-card-meta">{descriptions[record.kind]} · {record.id}</p>
        <h3>{record.listingId ? <Link to={detail(record.listingId)}>{record.title}</Link> : record.title}</h3>
        <p>{record.business}{record.amount > 0 ? ' · ' + money(record.amount) : ''}</p>
        {record.details && <p>{record.details}</p>}
        {record.pickupCode && <p><strong>Pickup code</strong> <code>{record.pickupCode}</code></p>}
        {record.kind === 'job' && ['Proof added', 'Completed', 'Payout eligible', 'Paid out'].includes(record.status) &&
          <p>Before and after sample photos attached.</p>}
      </div>
      <div className="dt-row-actions">
        <span className="dt-status">{record.status}</span>
        {transitions(record).filter(action => action.role === role && action.to !== 'Redeemed')
          .map(action => <button className="dt-btn dt-outline" key={action.to} onClick={() => update(record.id, action.to)}>{action.label}</button>)}
        {role === 'shopper' && record.kind === 'order' && <>
          <button className="dt-btn dt-outline" onClick={() => receipt(record)}>Download sample receipt</button>
          {record.digital && <button className="dt-btn dt-outline" onClick={() => downloadSample(
            'maple-junction-sample-download.txt',
            record.title + '\n\nSample download from the Maple Junction demo.\nVisit the Saturday Market at Depot Square and browse the shops on Main Street.',
          )}>Download sample product</button>}
        </>}
      </div>
    </li>) : <li>No demo activity in this view.</li>}</ul>
  </>;
}

const kinds: Partial<Record<Kind, Section>> = {
  product: 'products', digital: 'products', menu: 'restaurants', deal: 'deals', special: 'deals',
  event: 'events', service: 'services', vehicle: 'vehicles', property: 'homes', update: 'events',
};

function ListingEditor({ business, item, close, setState, announce }: {
  business: string; item?: Listing; close: () => void; setState: Props['setState']; announce: Props['announce'];
}) {
  const [kind, setKind] = useState<Kind>(item?.kind || 'deal');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title')).trim();
    if (!title) return;
    const newItem = {
      ...listing(item?.id || 'local-' + crypto.randomUUID(), kind, kinds[kind] || item?.art || 'stores', title, String(fields.get('summary')).trim(), {
        business, price: Number(fields.get('price')), stock: Number(fields.get('stock')),
        description: String(fields.get('description')).trim(),
      }),
      visible: item?.visible ?? true,
    };
    setState(previous => item
      ? { ...previous, listings: previous.listings.map(current => current.id === item.id ? newItem : current) }
      : publishDemoListing(previous, newItem),
    );
    announce(item ? 'Sample listing updated.' : 'Published in Maple Junction. Followers with alerts enabled received a demo notice.');
    close();
  }
  return <form className="dt-form dt-editor" onSubmit={submit}>
    <h3>{item ? 'Edit sample listing' : 'Publish a sample listing'}</h3>
    {kinds[kind] && <label>Listing type<select value={kind} onChange={event => setKind(event.target.value as Kind)}>
      {Object.keys(kinds).map(type => <option key={type} value={type}>{kindLabels[type as Kind]}</option>)}
    </select></label>}
    <label>Title<input name="title" required maxLength={90} defaultValue={item?.title} /></label>
    <label>Summary<input name="summary" required maxLength={95} defaultValue={item?.descriptionLine} /></label>
    <label>Description<textarea name="description" required maxLength={450} defaultValue={item?.description} /></label>
    {kinds[kind] && <div className="dt-split"><label>Sample price<input name="price" type="number" min="0" max="10000000" step="0.01" defaultValue={item?.price ?? 0} /></label>
      <label>Quantity<input name="stock" type="number" min="0" max="5000" defaultValue={item?.stock ?? 1} /></label></div>}
    <div className="dt-actions"><button className="dt-btn dt-primary">{item ? 'Save listing' : 'Publish sample'}</button>
      <button type="button" className="dt-btn dt-outline" onClick={close}>Cancel</button></div>
  </form>;
}

function Business({ state, setState, selection, announce }: Omit<Props, 'view'>) {
  const names = [...new Set(state.listings.map(item => item.business))].sort();
  const [business, setBusiness] = useState(selection && names.includes(selection) ? selection : 'Mill & Maple Goods');
  const [tab, setTab] = useState('Activity');
  const [editor, setEditor] = useState<'new' | Listing | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const items = state.listings.filter(item => item.business === business);
  const recordList = state.activity.filter(record => record.business === business);
  const orders = recordList.filter(record => record.kind === 'order');
  return <>
    <div className="dt-dash-title"><div><p className="dt-location">Sample Business Center</p><h1>Business dashboard</h1></div>
      <label>Sample business<select value={business} onChange={event => { setBusiness(event.target.value); setEditor(null); }}>
        {names.map(name => <option key={name}>{name}</option>)}</select></label></div>
    <button className="dt-btn dt-outline" aria-expanded={onboarding} onClick={() => setOnboarding(!onboarding)}>
      <Plus size={17} /> Start a sample business
    </button>
    {onboarding && <form className="dt-form dt-panel dt-narrow" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = String(fields.get('name')).trim();
      if (!name || names.some(value => value.toLowerCase() === name.toLowerCase())) {
        return announce('Choose a new name for your sample business.');
      }
      const type = String(fields.get('type')) as 'restaurant' | 'store' | 'dealer' | 'brokerage';
      const art: Record<typeof type, Section> = { restaurant: 'restaurants', store: 'stores', dealer: 'vehicles', brokerage: 'homes' };
      const item = listing('local-' + crypto.randomUUID(), type, art[type], name, 'Sample business in Maple Junction', {
        description: String(fields.get('description')).trim(),
      });
      setState(previous => publishDemoListing(previous, item));
      setBusiness(name);
      setTab('Public page');
      setEditor(null);
      setOnboarding(false);
      announce('Your sample business page is published in Maple Junction.');
    }}>
      <label>Business name<input name="name" required maxLength={75} /></label>
      <label>Business type<select name="type"><option value="restaurant">Restaurant</option><option value="store">Retail or service business</option>
        <option value="dealer">Dealership</option><option value="brokerage">Real estate office</option></select></label>
      <label>Business description<textarea name="description" required maxLength={450} /></label>
      <button className="dt-btn dt-primary">Publish sample business page</button>
    </form>}
    <Metrics entries={[
      ['Orders', orders.length], ['New requests', recordList.filter(record => record.status === 'New').length],
      ['Visible listings', items.filter(item => item.visible).length], ['Sample order sales', money(orders.reduce((sum, order) => sum + order.amount, 0))],
    ]} />
    <nav className="dt-tabs" aria-label="Business dashboard sections">{['Activity', 'Listings', 'Public page'].map(value =>
      <button key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setEditor(null); }}>{value}</button>)}</nav>
    {tab === 'Activity' && <section className="dt-panel"><h2>Orders and requests</h2><ActivityList records={recordList} role="business" setState={setState} announce={announce} /></section>}
    {tab === 'Listings' && <section className="dt-panel">
      <div className="dt-section-title"><h2>Manage listings</h2><button className="dt-btn dt-primary" onClick={() => setEditor('new')}><Plus size={17} /> New listing</button></div>
      {editor && <ListingEditor key={editor === 'new' ? 'new' : editor.id} business={business} item={editor === 'new' ? undefined : editor} close={() => setEditor(null)} setState={setState} announce={announce} />}
      <ul className="dt-rows">{items.filter(item => !isBusiness(item)).map(item => <li key={item.id}>
        <div><h3>{item.visible ? <Link to={detail(item.id)}>{item.title}</Link> : item.title}</h3><p>{kindLabels[item.kind]} · {item.visible ? 'Published' : 'Hidden'} · {item.stock} available</p></div>
        <div className="dt-actions"><button className="dt-btn dt-outline" onClick={() => setEditor(item)}>Edit</button>
          <button className="dt-btn dt-outline" onClick={() => setState(previous => ({
            ...previous, listings: previous.listings.map(current => current.id === item.id ? { ...current, visible: !current.visible } : current),
          }))}>{item.visible ? 'Hide' : 'Show'}</button></div>
      </li>)}</ul>
    </section>}
    {tab === 'Public page' && <section className="dt-panel">
      <h2>{business}</h2>
      {items.find(isBusiness) ? <div className="dt-actions">
        <Link className="dt-btn dt-primary" to={detail(items.find(isBusiness)!.id)}>View public demo page</Link>
        <button className="dt-btn dt-outline" onClick={() => setEditor(items.find(isBusiness)!)}>Edit page details</button>
      </div> : <p>Customers find this provider through its service listings.</p>}
      {editor && editor !== 'new' && <ListingEditor key={editor.id} business={business} item={editor} close={() => setEditor(null)} setState={setState} announce={announce} />}
    </section>}
  </>;
}

function Shopper({ state, setState, announce }: Omit<Props, 'view' | 'selection'>) {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'alerts' ? 'Alerts' : 'Activity');
  const current = params.get('tab') === 'alerts' ? 'Alerts' : tab;
  const saved = state.listings.filter(item => item.visible && state.saved.includes(item.id));
  return <>
    <p className="dt-location">Sample shopper account</p><h1>Shopper dashboard</h1>
    <Metrics entries={[
      ['Orders', state.activity.filter(record => record.kind === 'order').length], ['Saved listings', saved.length],
      ['Following', state.follows.length], ['Alerts', state.notifications ? state.notices.filter(notice => !notice.read).length : 0],
    ]} />
    <nav className="dt-tabs" aria-label="Shopper dashboard sections">
      {['Activity', 'Saved & following', 'Alerts'].map(value => <Link key={value} to={dashboard('shopper') + (value === 'Alerts' ? '&tab=alerts' : '')}
        aria-current={current === value ? 'page' : undefined} onClick={() => setTab(value)}>{value}</Link>)}
    </nav>
    <section className="dt-panel">
      <h2>{current === 'Activity' ? 'Orders, bookings and inquiries' : current}</h2>
      {current === 'Activity' && <ActivityList records={state.activity} role="shopper" setState={setState} announce={announce} />}
      {current === 'Saved & following' && <div className="dt-split"><div><h3>Saved listings</h3>
        <ul className="dt-simple">{saved.map(item => <li key={item.id}><Link to={detail(item.id)}>{item.title}</Link></li>)}</ul>
        {!saved.length && <p>Save a listing to find it here.</p>}</div><div><h3>Followed businesses</h3>
        <ul className="dt-rows">{state.follows.map(name => <li key={name}>{name}<button className="dt-btn dt-outline" onClick={() => setState(previous => ({
          ...previous, follows: previous.follows.filter(value => value !== name),
        }))}>Unfollow</button></li>)}</ul>{!state.follows.length && <p>Follow a business to see its demo updates.</p>}</div></div>}
      {current === 'Alerts' && <>
        <label className="dt-checkbox"><input type="checkbox" checked={state.notifications} onChange={event => {
          const enabled = event.target.checked;
          setState(previous => ({ ...previous, notifications: enabled }));
        }} /> Website notifications</label>
        <ul className="dt-rows">{state.notifications && state.notices.map(notice => <li key={notice.id}>
          <Link to={detail(notice.listingId)}>{notice.title}</Link>
          {notice.read ? <span>Read</span> : <button className="dt-btn dt-outline" onClick={() => setState(previous => ({
            ...previous, notices: previous.notices.map(value => value.id === notice.id ? { ...value, read: true } : value),
          }))}><Bell size={16} /> Mark read</button>}</li>)}</ul>
        <p>{!state.notifications ? 'Website notifications are off.' : !state.notices.length ? 'Follow a business, then publish a sample from its dashboard to try alerts.' : ''}</p>
      </>}
    </section>
  </>;
}

function Affiliate({ state, setState, announce }: Omit<Props, 'view' | 'selection'>) {
  const credited = state.activity.filter(record => record.referral && record.kind === 'order');
  const products = state.listings.filter(item => item.visible && (item.kind === 'product' || item.kind === 'digital'));
  const sample = credited.reduce((sum, order) => sum + order.quantity * 2, 0);
  return <>
    <p className="dt-location">Sample affiliate and ambassador account</p><h1>Affiliate & referrals dashboard</h1>
    <Metrics entries={[['Attributed orders', credited.length], ['Sample commission', money(sample)], ['Shareable products', products.length]]} />
    <section className="dt-panel">
      <h2>Try referral attribution</h2>
      <p>Open or copy a demo referral link, then place a test product order. The demo ledger credits $2 per item.</p>
      <div className="dt-actions">
        <CopyLink path={home + '?ref=maple-affiliate'} label="Copy town referral link" />
        {state.referral && <button className="dt-btn dt-outline" onClick={() => {
          setState(previous => ({ ...previous, referral: false })); announce('Referral cleared for future demo orders.');
        }}>Clear active referral</button>}
      </div>
      <ul className="dt-rows">{products.slice(0, 8).map(item => <li key={item.id}>
        <Link to={detail(item.id) + '&ref=maple-affiliate'}>{item.title}</Link>
        <CopyLink path={detail(item.id) + '&ref=maple-affiliate'} label="Copy affiliate link" />
      </li>)}</ul>
    </section>
    <section className="dt-panel"><h2>Commission ledger</h2>
      {credited.length ? <ul className="dt-rows">{credited.map(order => <li key={order.id}><span>{order.title} · {order.id}</span><strong>{money(order.quantity * 2)}</strong></li>)}</ul> : <p>No sample commissions yet.</p>}
    </section>
  </>;
}

function Admin({ state, setState, announce }: Omit<Props, 'view' | 'selection'>) {
  const [reset, setReset] = useState(false);
  const [tab, setTab] = useState('Payouts');
  const businesses = state.listings.filter(isBusiness);
  return <>
    <p className="dt-location">Sample town operations</p><h1>Town admin dashboard</h1>
    <Metrics entries={[
      ['Business pages', businesses.length], ['Published listings', state.listings.filter(item => item.visible).length],
      ['Activity records', state.activity.length], ['Demo payouts', state.activity.filter(record => record.status === 'Paid out').length],
    ]} />
    <nav className="dt-tabs" aria-label="Town admin sections">{['Payouts', 'Featured businesses', 'Reset demo'].map(value =>
      <button key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setReset(false); }}>{value}</button>)}</nav>
    {tab === 'Payouts' && <section className="dt-panel"><h2>Simulated payouts and disputes</h2>
      <p>Complete an order or service in the business dashboard first. This view lets you advance only the sample payout status.</p>
      <ActivityList records={state.activity.filter(record => ['order', 'job'].includes(record.kind))} role="admin" setState={setState} announce={announce} /></section>}
    {tab === 'Featured businesses' && <section className="dt-panel"><h2>Featured businesses</h2><p>Choose up to four businesses to display on the demo homepage.</p>
      <ul className="dt-rows">{businesses.map(item => <li key={item.id}><Link to={detail(item.id)}>{item.title}</Link><label className="dt-checkbox">
        <input type="checkbox" checked={state.featured.includes(item.id)} disabled={!state.featured.includes(item.id) && state.featured.length >= 4}
          onChange={event => {
            const enabled = event.target.checked;
            setState(previous => ({ ...previous, featured: enabled ? [...previous.featured, item.id] : previous.featured.filter(id => id !== item.id) }));
          }} /> Featured</label></li>)}</ul>
    </section>}
    {tab === 'Reset demo' && <section className="dt-panel"><h2>Reset Maple Junction</h2>
      <p>Restore the original sample listings and clear activity you added in this browser.</p>
      <button className="dt-btn dt-outline" onClick={() => setReset(true)}>Reset demo</button>
      {reset && <div className="dt-actions"><button className="dt-btn dt-primary" onClick={() => {
        setState(initialState); setReset(false); announce('Maple Junction restored to its original sample data.');
      }}>Confirm reset</button><button className="dt-btn dt-outline" onClick={() => setReset(false)}>Cancel</button></div>}
    </section>}
  </>;
}

export function Dashboard({ view, ...props }: Props) {
  return <div className="dt-dashboard">
    <p className="dt-back"><Link to={home}>‹ Back to town</Link></p>
    {view === 'business' ? <Business {...props} /> : view === 'shopper' ? <Shopper {...props} /> :
      view === 'affiliate' ? <Affiliate {...props} /> : <Admin {...props} />}
    <Link className="dt-link dt-bottom" to={home}><ClipboardList size={16} /> Continue exploring the demo town <ArrowRight size={15} /></Link>
  </div>;
}
