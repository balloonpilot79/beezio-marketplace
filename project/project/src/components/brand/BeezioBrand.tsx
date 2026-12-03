import {
  ArrowRight,
  Check,
  Globe,
  Palette,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

export const websiteBenefits = [
  "Free custom websites for sellers and affiliates",
  "Your design, your branding, your product collection",
  "No monthly fees. No listing fees. No seller fees.",
];

export const pricingExplanation =
  "Beezio is free to join. Sellers set what they receive and choose which products affiliates can promote. Shoppers see the product price, any shipping charge, and applicable tax before payment.";

export const audiences = [
  {
    id: "seller",
    icon: Store,
    label: "For sellers",
    title: "Your products. More reach.",
    description:
      "Design your free website, list your products, and let affiliates promote them through their own stores and links.",
    action: "Explore selling",
    href: "/sellers",
  },
  {
    id: "affiliate",
    icon: Globe,
    label: "For affiliates",
    title: "Your recommendations drive growth.",
    description:
      "Affiliates are at the heart of Beezio: helping shoppers discover products and sellers reach new customers. Build your free store, share your picks, and earn commissions on qualifying sales you generate.",
    action: "Explore affiliate earning",
    href: "/affiliates",
  },
  {
    id: "influencer",
    icon: Users,
    label: "For referral partners",
    title: "Refer once. Earn as they sell.",
    description:
      "When a seller or affiliate signs up with your referral code or link, you can keep earning from their qualifying sales while their account and referral remain eligible.",
    action: "Explore referral earnings",
    href: "/referrals",
  },
  {
    id: "shopper",
    icon: ShoppingBag,
    label: "For shoppers",
    title: "Find your next favorite.",
    description:
      "Browse the marketplace, explore independent stores, and buy directly on Beezio. No selling or promoting required.",
    action: "Shop the marketplace",
    href: "/marketplace",
  },
] as const;

export function BeezioMark({
  subtitle = "Sell. Share. Earn.",
  inverse = false,
}: {
  subtitle?: string;
  inverse?: boolean;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <img src="/beezio-icon-192.png" alt="" width="36" height="36"
        className="h-9 w-9 shrink-0 rounded-xl object-contain" />
      <span className="leading-tight">
        <span className={`block text-lg font-bold tracking-tight ${inverse ? 'text-white' : 'text-[#101820]'}`}>
          beezio
        </span>
        <span className={`block text-[10px] font-medium tracking-wide ${inverse ? 'text-slate-300' : 'text-slate-600'}`}>
          {subtitle}
        </span>
      </span>
    </span>
  );
}

export function AudienceCards() {
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        {audiences
          .filter((audience) => audience.id !== "shopper")
          .map(
            ({ id, icon: Icon, label, title, description, action, href }) => (
              <article key={id} className="bz-panel flex flex-col p-6">
                <Icon
                  aria-hidden="true"
                  className="mb-6 h-6 w-6 text-[#101820]"
                />
                <p className="bz-eyebrow">{label}</p>
                <h3 className="mt-3 text-xl font-semibold tracking-tight">
                  {title}
                </h3>
                <p className="mt-3 flex-1 text-sm leading-6 text-slate-600">
                  {description}
                </p>
                <Link to={href} className="bz-text-link mt-6">
                  {action}
                  <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              </article>
            ),
          )}
      </div>
      <aside className="mt-5 flex flex-col justify-between gap-4 rounded-xl bg-[#faf9f5] p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <ShoppingBag className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold">
              Just here to shop? You’re welcome, too.
            </h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Discover products and buy directly. No selling or promoting
              required.
            </p>
          </div>
       …12161 tokens truncated…me="dt-rows">{totals.lines.map(({ item, quantity }) =>
          <li key={item.id}><div><Link to={detail(item.id)}>{item.title}</Link><p>{money(item.price)} × {quantity}</p></div>
            <div className="dt-qty">
              <button aria-label={'Decrease ' + item.title} onClick={() => setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: Math.max(0, quantity - 1) } }))}>−</button>
              <span>{quantity}</span>
              <button aria-label={'Increase ' + item.title} disabled={quantity >= item.stock} onClick={() => setState(previous => ({ ...previous, cart: { ...previous.cart, [item.id]: quantity + 1 } }))}>+</button>
            </div>
          </li>
        )}</ul>
        <dl className="dt-totals"><div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
          <div><dt>Sample shipping</dt><dd>{money(totals.shipping)}</dd></div>
          <div><dt>Sample tax</dt><dd>{money(totals.tax)}</dd></div>
          <div><dt>Demo total</dt><dd>{money(totals.total)}</dd></div>
        </dl>
        <button className="bz-button bz-button-gold" onClick={() => {
          const id = newId();
          setState(previous => placeDemoOrder(previous, id));
          announce('Test order placed. No payment was collected.');
        }}>Place demo order</button>
      </>}
    {state.activity.some(record => record.kind === 'order') && <p><Link className="dt-link" to={dashboard('shopper')}>View orders and pickup codes <ArrowRight size={16} /></Link></p>}
  </section>;
}

export default function DemoTown() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [state, setState] = useState(readDemo);
  const [role, setRole] = useState(readDemoRole);
  const [message, announce] = useState('');
  const view = views.find(value => params.get('dashboard') === value);
  const restricted = params.has('dashboard') && !view;
  const needsLogin = params.has('login') || Boolean(view && role !== view);
  function signIn(account: typeof views[number]) {
    try { sessionStorage.setItem(demoSession, account); } catch { /* Browser may block storage. */ }
    setRole(account);
    if (view !== account) navigate(dashboard(account), { replace: true });
  }
  async function signOut() {
    try { sessionStorage.removeItem(demoSession); } catch { /* Browser may block storage. */ }
    setRole(undefined);
  }
  const resolveHref = (path: string) =>
    path === '/account' && role ? dashboard(role) : demoHref(path);
  const section = sections.find(value => params.get('browse') === value);
  const selected = state.listings.find(item => item.id === params.get('listing') && item.visible)
    || (params.get('listing') === initialBusinessUpdate.id ? initialBusinessUpdate : undefined);
  const available = state.listings.filter(item => item.visible);
  const unread = state.notifications ? state.notices.filter(notice => !notice.read).length : 0;
  const cartCount = cartLines(state).reduce((total, line) => total + line.quantity, 0);

  useEffect(() => {
    try { localStorage.setItem(demoStorageKey, JSON.stringify(state)); } catch { /* Continue in memory. */ }
  }, [state]);
  const referred = params.get('ref') === 'maple-affiliate';
  useEffect(() => {
    if (referred) setState(previous => previous.referral ? previous : { ...previous, referral: true });
  }, [referred]);
  useEffect(() => {
    announce('');
    window.scrollTo(0, 0);
  }, [params]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => announce(''), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const isTown = !view && !needsLogin && !restricted && !section && !selected && !params.has('cart') && !params.has('request') && !params.has('listing') && !params.has('info');
  const activePath = isTown ? '/' : view === 'business' && role === view ? '/business' :
    view ? '/account' : params.has('cart') ? '/cart' : section === 'stores' ? '/stores' : section === 'deals' ? '/deals' : '/marketplace';
  let content: ReactNode = <DemoHome items={available} featured={state.featured} />;
  if (restricted) content = <section className="bz-panel p-6">
    <h1>This area isn’t available</h1><Link to={home} className="bz-text-link">Return to Maple Junction</Link>
  </section>;
  else if (needsLogin) content = <section className="bz-panel mx-auto max-w-xl space-y-4 p-6">
    <h1>Sign in to the demo</h1>
    <p>Choose a sample account. You don’t need to enter your Beezio password.</p>
    <div className="flex flex-wrap gap-2">{(view ? [view] : views).map(account =>
      <button className="bz-button bz-button-gold" key={account} onClick={() => signIn(account)}>
        Sign in as {dashboardLabels[account].toLowerCase()}
      </button>)}</div>
    {view && <Link className="bz-text-link" to={home + '?login=1'}>Choose another sample account</Link>}
  </section>;
  else if (view) content = <Dashboard key={view + (params.get('business') || '') + (view === 'business' ? (params.get('tab') || '') + (params.get('start') || '') + (params.get('add') || '') : '')} view={view} selection={params.get('business')} state={state} setState={setState} announce={announce} />;
  else if (params.has('cart')) content = <Cart state={state} setState={setState} announce={announce} />;
  else if (params.has('request')) content = <JobRequest setState={setState} announce={announce} />;
  else if (selected) content = <ListingDetail key={selected.id} item={selected} items={available} state={state} setState={setState} announce={announce} />;
  else if (params.has('listing')) content = <section className="bz-panel p-5"><h1>Sample listing unavailable</h1><p>Listings added in a dashboard are saved to the browser where they were created.</p><Link className="dt-link" to={home}>Back to Maple Junction</Link></section>;
  else if (section) content = <Catalog key={params.toString()} section={section} items={available} />;
  else if (params.has('info')) content = <section className="bz-panel p-6 space-y-3">
    <h1>Beezio help and policies</h1>
    <p>Sample orders and payouts stay in Maple Junction. For official support, returns and policies, visit Beezio.</p>
    <a href="/" className="bz-text-link">Visit live Beezio <ArrowRight size={16} /></a>
  </section>;

  return <div className="dt-app">
    <a className="dt-skip" href="#demo-main">Skip to content</a>
    <BeezioHeader count={cartCount} activePath={activePath} resolveHref={resolveHref} signOut={signOut}
      signedIn={Boolean(role)} accountName="Maple Junction sample account"
      hasBusinessAccess={role === 'business' || role === 'affiliate'}
      notification={role === 'shopper' && <Link to={dashboard('shopper') + '&tab=alerts'}
        className="relative rounded-lg p-2 text-slate-700" aria-label={unread ? unread + ' unread demo alerts' : 'Demo alerts'}>
        <Bell size={19} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-white px-1 text-xs">{unread}</span>}
      </Link>} />
    <main id="demo-main" className="dt-main pt-[6.375rem]">
      <aside className="dt-demo-strip">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4">
          <span><strong>Maple Junction demo</strong> · Sample data and payments</span>
          {role && <Link to={home + '?login=1'} className="bz-text-link">Switch sample account</Link>}
        </div>
      </aside>
      {isTown ? content : <PublicLayout>{content}</PublicLayout>}
    </main>
    {message && <div role="status" className="dt-toast"><Check size={18} aria-hidden="true" />{message}</div>}
    <Footer resolveHref={demoHref} />
  </div>;
}
