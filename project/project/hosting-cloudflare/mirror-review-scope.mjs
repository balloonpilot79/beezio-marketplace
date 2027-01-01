import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const globalScope = /^(?:site-index(?:-state-[a-z]{2})?|town-seo-nearby-[a-z]{2}|town-seo-sitemap|business-seo-sitemap(?:-[a-z]{2})?)$/;
const townScope = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/;

// This consumes only the already-validated offline packer's root catalog.
// Supporting coverage indexes never count as full town snapshots.
export function describeMirrorReview(index) {
  if (index?.schema !== 1 || !Array.isArray(index.scopes) ||
      new Set(index.scopes).size !== index.scopes.length ||
      index.scopes.some((s) => typeof s !== 'string' || (!globalScope.test(s) && !townScope.test(s)))) {
    throw new Error('Invalid reviewed mirror scope catalog');
  }
  const globalCount = index.scopes.filter((s) => globalScope.test(s)).length;
  const towns = index.scopes.filter((s) => !globalScope.test(s));
  if (!towns.length) throw new Error('No reviewed full-town snapshots');
  const states = [...new Set(towns.map((s) => s.slice(-2).toUpperCase()))].sort();
  return { townCount: towns.length, description: `${towns.length} full town snapshot${towns.length === 1 ? '' : 's'} across ${states.join(', ')}; ${globalCount} supporting public index${globalCount === 1 ? '' : 'es'}.` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { townCount, description } = describeMirrorReview(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  console.log(`${townCount}|${description}`);
}
