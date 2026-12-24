// Only browser-safe, explicitly selected configuration can enter the Vite build.
import { appendFileSync } from 'node:fs';
const site = process.env.NETLIFY_SITE_ID || 'dce9ccf9-b35a-4c99-99b0-02b5a2272d13';
const response = await fetch(`https://api.netlify.com/api/v1/accounts/6872909b86558b8c0f609f47/env?site_id=${site}&context_name=production`,{headers:{Authorization:`Bearer ${process.env.NETLIFY_AUTH_TOKEN}`}});
if (!response.ok) throw new Error(`Cannot load build configuration (${response.status})`);
const variables = await response.json();
const allowed = ['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY','VITE_PAYPAL_CLIENT_ID'];
for (const key of allowed) {
 const variable=variables.find(v=>v.key===key);
 const value=(variable?.values.find(v=>v.context==='production') || variable?.values.find(v=>v.context==='all'))?.value;
 if (!value || /[\r\n]/.test(value)) throw new Error(`Missing public build configuration: ${key}`);
 appendFileSync(process.env.GITHUB_ENV,`${key}=${value}\n`);
}
for (const key of ['VITE_BEEZIO_LOCAL_PICKUP', 'VITE_BEEZIO_SERVICE_BOOKINGS', 'VITE_BEEZIO_B2B_DEPLOY_ENABLED']) {
 const variable = variables.find(v => v.key === key);
 const value = (variable?.values.find(v => v.context === 'production') || variable?.values.find(v => v.context === 'all'))?.value;
 if (value === 'true' || value === 'false') appendFileSync(process.env.GITHUB_ENV, key + '=' + value + '\n');
}
const productionValue = key => {
 const values = variables.find(v => v.key === key)?.values;
 return (values?.find(v => v.context === 'production') || values?.find(v => v.context === 'all'))?.value;
};
const itemPricingBrowser = productionValue('VITE_MARKETPLACE_ITEM_PRICING_V2') === 'true';
const itemPricingCheckout = productionValue('BEEZIO_MARKETPLACE_ITEM_PRICING_V2') === 'true';
if (itemPricingBrowser !== itemPricingCheckout) {
 throw new Error('Marketplace item pricing must be enabled or disabled for the browser and checkout together.');
}
appendFileSync(process.env.GITHUB_ENV, 'VITE_MARKETPLACE_ITEM_PRICING_V2=' + itemPricingBrowser + '\n');
const orderPricingV4Browser = productionValue('VITE_MARKETPLACE_ORDER_PRICING_V4') === 'true';
const orderPricingV4Checkout = productionValue('BEEZIO_MARKETPLACE_ORDER_PRICING_V4') === 'true';
if (orderPricingV4Browser !== orderPricingV4Checkout || (orderPricingV4Browser && (!itemPricingBrowser || productionValue('BEEZIO_FOUNDING_PURCHASE_ATTRIBUTION_V1') === 'true'))) {
 throw new Error('Marketplace V4 must be enabled for browser and checkout together and requires item pricing with a compatible founding referral configuration.');
}
appendFileSync(process.env.GITHUB_ENV, 'VITE_MARKETPLACE_ORDER_PRICING_V4=' + orderPricingV4Browser + '\n');
const directoryMarkets = variables.find(v => v.key === 'VITE_DIRECTORY_PILOT_MARKETS');
const marketList = (directoryMarkets?.values.find(v => v.context === 'production') ||
 directoryMarkets?.values.find(v => v.context === 'all'))?.value;
if (marketList && /^(?:[a-z0-9-]+|\*)(?:[ \t]*,[ \t]*(?:[a-z0-9-]+|\*))*$/.test(marketList)) {
 appendFileSync(process.env.GITHUB_ENV, 'VITE_DIRECTORY_PILOT_MARKETS=' + marketList + '\n');
}
console.log('Loaded approved public build settings.');
