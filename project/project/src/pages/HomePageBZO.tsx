import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Globe,
  Package,
  Store,
} from "lucide-react";
import { pricingExplanation } from "../components/brand/BeezioBrand";
import { orderDiscoveryProducts, rotateCatalog } from "../utils/catalogRotation";
import { useCatalogVisit } from "../hooks/useCatalogVisit";
import { fetchMarketplaceCatalog } from "../utils/marketplaceCatalog";
import { prepareHomeProducts, type HomeProduct } from "../utils/homeCatalog";
import { usePublicStores } from "../hooks/usePublicStores";
import { withRecruitCode } from "../utils/referralSharing";
import "../styles/beezio-home.css";

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    amount,
  );

function ProductImage({
  product,
  eager = false,
}: {
  product: HomeProduct;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return product.image && !failed ? (
    <img
      src={product.image}
      alt={product.title}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  ) : (
    <div className="hm-image-placeholder">
      <Package size={36} aria-hidden="true" />
      <span>View product details</span>
    </div>
  );
}

const paths = [
  {
    title: "Sell your products.",
    label: "For sellers",
    text: "Build your own free online store, list your products, and fulfill your orders. Choose which products affiliates can promote.",
    signup: "/signup?intent=sell" as const,
    href: "/sellers",
    action: "Start selling",
    icon: Store,
    tone: "seller",
  },
  {
    title: "Promote products as an affiliate.",
    label: "For affiliates",
    text: "Build your own free storefront with products from Beezio sellers. Earn commissions on qualifying sales you bring in, while the seller fulfills the order.",
    signup: "/signup?intent=earn" as const,
    href: "/affiliates",
    action: "Become an affiliate",
    icon: Globe,
    tone: "affiliate",
  },
];

export default function HomePageBZO() {
  const [params] = useSearchParams();
  const recruit = params.get("recruit") || params.get("influencer") || params.get("ic");
  const { stores, loading: storesLoading } = usePublicStores();
  const [products, setProducts] = useState<HomeProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { visit, root, backState } = useCatalogVisit(!loading && !storesLoading);
  const [category, setCategory] = useState(visit.category || "All");
  const selectCategory = (name: string) => {
    visit.category = name;
    setCategory(name);
  };
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const rows = await fetchMarketplaceCatalog(controller.signal, "home");
        if (active) setProducts(prepareHomeProducts(rows));
      } catch {
        if (active) setError(true);
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  const availableProducts = useMemo(() => products.filter((product) => product.available), [products]);
  const categories = useMemo(
    () =>
      rotateCatalog(Array.from(new Set(availableProducts.map((product) => product.category))).map((id) => ({ id })), visit.hour).map(({ id }) => id).slice(
        0,
        7,
      ),
    [availableProducts, visit],
  );
  const discovery = useMemo(() => orderDiscoveryProducts(availableProducts, visit), [availableProducts, visit]);
  const spotlight = useMemo(() => discovery.slice(0, 4), [discovery]);
  const selected = useMemo(() => {
    if (category !== "All") {
      return orderDiscoveryProducts(availableProducts.filter((product) => product.category === category), visit);
    }
    const featured = new Set(spotlight.map((product) => product.id));
    return discovery.filter((product) => !featured.has(product.id));
  }, [availableProducts, category, discovery, spotlight, visit]);
  // The public directory verifies that each returned store has eligible listings.
  const featuredStores = useMemo(() => rotateCatalog(
    stores.filter((store) => !store.directoryOnly && store.productCount !== 0).map((store) => ({ ...store, id: store.slug })),
    visit.hour,
  ).slice(0, 2), [stores, visit]);

  return (
    <div className="hm-page" ref={root}>
      <div className="hm-wrap">
        <section className="hm-hero">
          <div className="hm-hero-copy">
            <h1>Beezio Marketplace <span>and Directory</span></h1>
            <p className="hm-hero-description">
              Find independent businesses and shop products from Beezio sellers.
            </p>
            <div className="hm-actions">
              <Link to="/marketplace" className="bz-button bz-button-gold">
                Shop the Marketplace <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <nav className="hm-secondary-links" aria-label="Explore Beezio">
              <Link to="/stores">Browse the Directory</Link>
              <Link to={withRecruitCode("/signup?intent=sell", recruit)}>Start Your Free Business Page</Link>
            </nav>
          </div>
          <div className="hm-spotlight">
            <div className="hm-spotlight-heading">
              <span>Featured products</span>
              <Link to="/marketplace?sort=newest">
                Shop new arrivals <ArrowRight size={15} />
              </Link>
            </div>
            {loading && !spotlight.length ? (
              <div className="hm-spotlight-grid" aria-hidden="true">
                {Array.from({ length: 4 }, (_, index) => (
                  <div className="hm-spotlight-product hm-spotlight-skeleton" key={index}>
                    <div className="hm-spotlight-image" />
                    <span />
                    <strong />
                    <span />
                  </div>
                ))}
              </div>
            ) : spotlight.length ? (
              <div className="hm-spotlight-grid">
                {spotlight.map((product) => (
                  <Link
                    key={product.id}
                    to={`/product/${encodeURIComponent(product.id)}`}
                    state={backState}
                    data-discovery-product={product.id}
                    className="hm-spotlight-product"
                  >
                    <div className="hm-spotlight-image">
                      <ProductImage product={product} eager />
                    </div>
                    <span className="hm-spotlight-title">{product.title}</span>
                    <strong>{money(product.price)}</strong>
                    <span>Sold by {product.seller}</span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </section>
        <section id="shop" className="hm-shop">
          <div className="hm-section-heading">
            <div>
              <h2>Shop Beezio sellers</h2>
              <p>See who’s selling each item, what it costs, and how it’s delivered. No business account needed.</p>
            </div>
            <Link to="/marketplace" className="hm-all-link">
              Shop all products <ArrowRight size={17} />
            </Link>
          </div>
          <div
            id="categories"
            className="hm-categories"
            role="group"
            aria-label="Filter homepage products by category"
          >
            {["All", ...categories].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => selectCategory(name)}
              >
                {name === "All" ? "All products" : name}
              </button>
            ))}
          </div>
          {loading ? (
            <div
              className="hm-product-grid"
              role="status"
              aria-label="Loading products"
            >
              {Array.from({ length: 5 }, (_, index) => (
                <div className="hm-skeleton" key={index}>
                  <div />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="hm-catalog-message" role="status">
              <Package size={28} />
              <h3>Let’s get those products loaded.</h3>
              <p>The catalog is taking a little longer than usual.</p>
              <button
                type="button"
                className="bz-button bz-button-ink"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </button>
              <Link to="/marketplace">
                Open the marketplace <ArrowRight size={16} />
              </Link>
            </div>
          ) : selected.length ? (
            <div className="hm-product-grid">
              {selected.slice(0, 10).map((product) => (
                <Link
                  key={product.id}
                  to={`/product/${encodeURIComponent(product.id)}`}
                  state={backState}
                  data-discovery-product={product.id}
                  className="hm-product-card"
                >
                  <div className="hm-product-image">
                    <ProductImage product={product} />
                    {!product.available && (
                      <span className="hm-stock-label">Out of stock</span>
                    )}
                  </div>
                  <div className="hm-product-info">
                    <p className="hm-product-seller">{product.seller}</p>
                    <h3>{product.title}</h3>
                    <div className="hm-product-bottom">
                      <strong>{money(product.price)}</strong>
                      <span aria-hidden="true">
                        <ArrowRight size={17} />
                      </span>
                    </div>
                    <p className="hm-product-detail">
                      See product & delivery details
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : spotlight.length && category === "All" ? null : (
            <div className="hm-catalog-message">
              <h3>New finds are on their way.</h3>
              <p>Explore our stores, or bring your own products to Beezio.</p>
              <Link to="/marketplace" className="bz-button bz-button-ink">
                Explore the marketplace
              </Link>
            </div>
          )}
          {selected.length > 10 && (
            <Link
              to={
                category === "All"
                  ? "/marketplace"
                  : `/marketplace?category=${encodeURIComponent(category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))}`
              }
              className="bz-button bz-button-ink hm-more"
            >
              See more products <ArrowRight size={17} />
            </Link>
          )}
        </section>
        {(storesLoading || featuredStores.length > 0) && (
          <section id="stores" className="hm-stores-section" aria-labelledby="home-stores-title">
            <div className="hm-section-heading">
              <div>
                <h2 id="home-stores-title">Featured stores</h2>
              </div>
              <Link to="/stores" className="hm-all-link">
                Browse all stores <ArrowRight size={17} />
              </Link>
            </div>
            {storesLoading && <p role="status">Loading stores…</p>}
            <div className="hm-store-grid">
              {featuredStores.map((store) => (
                <Link key={store.slug} to={`/store/${encodeURIComponent(store.slug)}`} className="hm-store-card">
                  {store.image
                    ? <img src={store.image} alt="" loading="lazy" />
                    : <div className="hm-store-image-placeholder"><Store size={36} aria-hidden="true" /></div>}
                  <div>
                    <h3>{store.name}</h3>
                    {store.description && <p>{store.description}</p>}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
        <p className="hm-build-note">No seller fees. No listing fees or monthly subscriptions.</p>
        <section
          id="start"
          aria-label="Start your business on Beezio"
          className="hm-business-paths"
        >
          {paths.map(
            ({ label, title, text, href, signup, action, icon: Icon, tone }) => (
              <article className={`hm-path hm-path-${tone}`} key={label}>
                <div className="hm-path-top">
                  <Icon size={20} aria-hidden="true" />
                  <p className="hm-kicker">{label}</p>
                </div>
                <h2>{title}</h2>
                <p>{text}</p>
                <div className="hm-path-actions">
                  <Link to={withRecruitCode(signup, recruit)}>{action}<ArrowRight size={15} /></Link>
                  <Link to={href} className="hm-path-learn">How it works</Link>
                </div>
              </article>
            ),
          )}
        </section>
        <details className="hm-pricing">
          <summary>What does it cost to join Beezio?</summary>
          <p>{pricingExplanation}</p>
          <p>
            Affiliate earnings come from eligible sales. Earnings
            are not guaranteed and are subject to returns and payout terms.
          </p>
          <div className="flex flex-wrap gap-x-5">
            <Link to="/how-it-works">
              Understand the Beezio model <ArrowRight size={16} />
            </Link>
            <Link to="/ambassadors">Referral Program <ArrowRight size={16} /></Link>
          </div>
        </details>
      </div>
    </div>
  );
}
