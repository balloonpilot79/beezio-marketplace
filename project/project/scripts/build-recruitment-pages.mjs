import { readFile, writeFile, mkdir } from 'node:fs/promises';

// Serve the route's title and real entry points even before React starts.
const base = new URL('../dist/', import.meta.url);
const entryFile = new URL('index.html', base);
const compiled = await readFile(entryFile, 'utf8');
const startupStylesheet = /<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+\.css)">/;
if (!startupStylesheet.test(compiled)) throw new Error('Unable to locate the app stylesheet');
const template = compiled.replace(startupStylesheet, (_, href) => [
  `<link rel="preload" as="style" crossorigin href="${href}" />`,
  `<link rel="stylesheet" crossorigin href="${href}" media="print" data-beezio-startup-styles onload="this.media='all'" onerror="this.dataset.failed='true'" />`,
  `<noscript><link rel="stylesheet" crossorigin href="${href}" /></noscript>`,
].join('\n    '));
await writeFile(entryFile, template);
const pages = JSON.parse(await readFile(new URL('../shared/publicLandingPages.json', import.meta.url), 'utf8'));
const origin = 'https://beezio.co';
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', base), 'utf8'));
const routeEntries = {
  '/': 'FrontDoorPage',
  '/sellers': 'BusinessLandingPage',
  '/affiliates': 'BusinessLandingPage',
  '/referrals': 'BusinessLandingPage',
  '/earn-by-referring': 'BusinessLandingPage',
  '/about': 'AboutPage',
  '/how-it-works': 'BusinessLandingPage',
  '/sell': 'FrontDoorPage',
  '/earn': 'FrontDoorPage',
  '/pricing': 'PricingPage',
  '/marketplace': 'MarketplacePageDual',
  '/faq': 'FAQPage',
  '/giveaways': 'DiscoverGiveawayPage',
  '/national-deals': 'NationalDealsPage',
};

function preloadRoute(path) {
  const route = manifest['src/pages/' + routeEntries[path] + '.tsx'];
  if (!route) return [];
  return [
    `<link rel="modulepreload" href="/${route.file}" />`,
    ...(route.css || []).map(file => `<link rel="preload" as="style" href="/${file}" />`),
  ];
}
const escape = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const preloadCard = /(<div class="beezio-preload-card">)[\s\S]*?(?=\n        <\/div>\n      <\/div>\n    <\/div>)/;
if (!preloadCard.test(template)) throw new Error('Unable to locate the initial public page content');

for (const [path, { title, heading, description, links, ambassadorShare, localShare }] of Object.entries(pages)) {
  const url = origin + path;
  const homeShare = path === '/';
  const image = origin + (homeShare ? '/share/beezio-list-your-business-v1.jpg' : ambassadorShare ? '/share/beezio-ambassador-v1.jpg' : localShare ? '/share/beezio-local-wordmark-v1.jpg' : '/bzobee.png');
  const imageAlt = homeShare ? 'Beezio: List your business for free' : ambassadorShare ? 'Beezio Referral Program' : 'Beezio';
  const largeShare = homeShare || ambassadorShare || localShare;
  const tags = [
    ...preloadRoute(path),
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...Object.entries({
      'og:type': 'website', 'og:site_name': 'Beezio', 'og:title': title,
      'og:description': description, 'og:url': url, 'og:image': image, 'og:image:alt': imageAlt,
      ...(largeShare ? {
        'og:image:secure_url': image, 'og:image:type': 'image/jpeg',
        'og:image:width': (homeShare || localShare) ? '1200' : '1734', 'og:image:height': (homeShare || localShare) ? '630' : '907',
      } : {}),
    }).map(([key, value]) => `<meta property="${key}" content="${escape(value)}" />`),
    ...Object.entries({
      'twitter:card': largeShare ? 'summary_large_image' : 'summary', 'twitter:title': title,
      'twitter:description': description, 'twitter:image': image, 'twitter:image:alt': imageAlt,
    }).map(([key, value]) => `<meta name="${key}" content="${escape(value)}" />`),
  ].join('\n');
  const linkList = links.map(([label, href]) => `<a href="${escape(href)}">${escape(label)}</a>`).join(' · ');
  const html = template.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:description|og:[^"']*|twitter:[^"']*)["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace('</head>', () => `${tags}\n</head>`)
    .replace(preloadCard, (_, card) => `${card}
          <h1 class="beezio-preload-title">${escape(heading)}</h1>
          <p>${escape(description)}</p>
          <p>${linkList}</p>
          <p class="beezio-preload-subtitle" role="status"></p>`);

  const directory = new URL(path === '/' ? './' : path.slice(1) + '/', base);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL(path === '/' ? 'home-entry.html' : 'index.html', directory), html);
}
console.log('Built crawlable public landing pages and social previews.');
