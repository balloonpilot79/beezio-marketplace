import { readFile } from 'node:fs/promises';

const TEXT_FIELDS = { id: 120, city: 100, state: 2, merchant: 120, title: 140, description: 520, priceLabel: 80, timezone: 80, sourceUrl: 1024 };
const TIMESTAMPS = ['startsAt', 'endsAt', 'verifiedAt'];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const keyPart = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function validTimestamp(value) {
  if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const local = value.slice(0, 19) + 'Z';
  const date = new Date(local);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19);
}

function safeSource(value) {
  try {
    const uri = new URL(value);
    return uri.protocol === 'https:' && !uri.username && !uri.password &&
      !uri.port && uri.hostname.includes('.') &&
      !/^[0-9.]+$/.test(uri.hostname) && !uri.hostname.endsWith('.local');
  } catch {
    return false;
  }
}

export function validateLocalSpecials(input) {
  const errors = [];
  if (!input || input.version !== 1 || !Array.isArray(input.offers)) return ['Expected version 1 with an offers array'];
  const ids = new Set();
  const schedules = new Map();
  for (const [index, row] of input.offers.entries()) {
    const label = `offers[${index}]`;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      errors.push(`${label} must be an offer object`);
      continue;
    }
    for (const [field, limit] of Object.entries(TEXT_FIELDS)) {
      if (typeof row[field] !== 'string' || !row[field].trim() || row[field] !== row[field].trim() || row[field].length > limit || /[<>\x00-\x1f]/.test(row[field])) {
        errors.push(`${label}.${field} must be plain text of 1–${limit} characters`);
      }
    }
    if (!KEY.test(row.id ?? '')) errors.push(`${label}.id must be a lowercase slug`);
    if (ids.has(row.id)) errors.push(`${label} duplicates ID ${row.id}`);
    ids.add(row.id);
    if (!STATES.has(row.state)) errors.push(`${label}.state must be a U.S. state abbreviation`);
    if (!safeSource(row.sourceUrl)) errors.push(`${label}.sourceUrl must be a public HTTPS link without credentials`);
    try {
      if (typeof row.timezone !== 'string' || !row.timezone.includes('/')) throw Error();
      new Intl.DateTimeFormat('en-US', { timeZone: row.timezone });
    } catch {
      errors.push(`${label}.timezone must be an IANA region/city timezone`);
    }
    if (row.availabilityLabel !== undefined && (typeof row.availabilityLabel !== 'string' || !row.availabilityLabel.trim() || row.availabilityLabel.length > 110 || /[<>\x00-\x1f]/.test(row.availabilityLabel))) {
      errors.push(`${label}.availabilityLabel must be plain text of 1–110 characters`);
    }
    if (row.category !== undefined && !['restaurant','grocery','fuel','retail','event','attraction','lodging','other'].includes(row.category)) errors.push(`${label}.category must be a known coupon category`);
    if (row.regionalStates !== undefined && (row.category !== 'attraction' || !Array.isArray(row.regionalStates) || row.regionalStates.length === 0 || row.regionalStates.length > 8 || row.regionalStates.some(state => !STATES.has(state)) || new Set(row.regionalStates).size !== row.regionalStates.length)) errors.push(`${label}.regionalStates requires an attraction and unique verified states`);
    if (row.regionalTownKeys !== undefined && (row.category !== 'attraction' || !Array.isArray(row.regionalStates) || !Array.isArray(row.regionalTownKeys) || row.regionalTownKeys.length > 500 || row.regionalTownKeys.some(key => typeof key !== 'string' || !/^[a-z]{2}\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) || !row.regionalStates.includes(key.slice(0,2).toUpperCase())) || new Set(row.regionalTownKeys).size !== row.regionalTownKeys.length)) errors.push(`${label}.regionalTownKeys requires unique state-scoped attraction destinations`);
    if (row.statewideTravel !== undefined && (row.statewideTravel!==true || row.category!=='attraction' || !Array.isArray(row.regionalStates) || !row.regionalStates.includes(row.state))) errors.push(`${label}.statewideTravel requires explicitly state-scoped attraction discovery`);
    if (row.permanentFreeAccess !== undefined && (row.permanentFreeAccess !== true || row.category !== 'attraction' || row.expiryKind !== 'review')) errors.push(`${label}.permanentFreeAccess must mark a verified attraction with a review deadline`);
    if (row.expiryKind !== undefined && row.expiryKind!=='review') errors.push(`${label}.expiryKind must be review or omitted`);
    if (row.nationalTravel !== undefined && (row.nationalTravel !== true || !['attraction','lodging'].includes(row.category))) errors.push(`${label}.nationalTravel is only valid for attractions or lodging`);
    if (row.travelOnly !== undefined && (row.travelOnly !== true || row.nationalTravel !== true)) errors.push(`${label}.travelOnly requires nationalTravel`);
    if (row.audience !== undefined && row.audience !== 'resident-only') {
      errors.push(`${label}.audience must be omitted or resident-only`);
    }
    const bad = TIMESTAMPS.filter(field => !validTimestamp(row[field]));
    for (const field of bad) errors.push(`${label}.${field} must be a valid ISO timestamp with an explicit offset`);
    if (bad.length) continue;
    const start = Date.parse(row.startsAt), end = Date.parse(row.endsAt), verified = Date.parse(row.verifiedAt);
    if (row.expiryKind==='review' && end-verified>14*86400_000) errors.push(`${label} freshness deadline must be within 14 days of verification`);
    if (start >= end || verified >= end) errors.push(`${label} must end after both its start and verification`);
    const key = [row.city, row.state, row.merchant, row.title].map(keyPart).join('|');
    const windows = schedules.get(key) ?? [];
    if (windows.some(([a, b]) => a < end && start < b)) errors.push(`${label} overlaps a window for the same offer and city`);
    windows.push([start, end]);
    schedules.set(key, windows);
  }
  return errors;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  try {
    const arg = process.argv[2] ?? new URL('../public/data/local-specials.json', import.meta.url);
    const data = JSON.parse(await readFile(arg, 'utf8'));
    const errors = validateLocalSpecials(data);
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(`Validated ${data.offers.length} local-specials windows.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
