export const campaignRegionStates = {
  Midwest: ['IL','IN','IA','KS','MI','MN','MO','NE','ND','OH','SD','WI'],
  Northeast: ['CT','ME','MA','NH','NJ','NY','PA','RI','VT'],
  South: ['AL','AR','DE','DC','FL','GA','KY','LA','MD','MS','NC','OK','SC','TN','TX','VA','WV'],
  West: ['AK','AZ','CA','CO','HI','ID','MT','NV','NM','OR','UT','WA','WY'],
  National: ['US'],
} as const;
type Region = keyof typeof campaignRegionStates;
type EditionCounts = { edition_state: string; impressions: number; clicks: number; measured_dates: number };
type TownCounts = EditionCounts & { edition_town_key: string };
export type CampaignReport = {
  promotion_id: string; since: string; until: string; measured_dates: number; editions: EditionCounts[]; measured_town_editions: number; towns: TownCounts[];
};
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
function regionFor(edition: string): Region | undefined {
  return (Object.keys(campaignRegionStates) as Region[]).find(region =>
    (campaignRegionStates[region] as readonly string[]).includes(edition));
}
function safeCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function lastCompletedCampaignDates(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const day = 86_400_000;
  const date = (epoch: number) => new Date(epoch).toISOString().slice(0,10);
  return { since: date(today - 30 * day), until: date(today - day) };
}
// Fail closed on malformed or mismatched responses, not a misleading zero.
export function parseCampaignReport(value: unknown, promotionId: string, since: string, until: string): CampaignReport | null {
  if (!value || typeof value !== 'object') return null;
  const report = value as CampaignReport;
  if (report.promotion_id !== promotionId || report.since !== since || report.until !== until ||
      !datePattern.test(since) || !datePattern.test(until) || !safeCount(report.measured_dates) ||
      report.measured_dates > 30 || !Array.isArray(report.editions) || report.editions.length > 52 ||
      !safeCount(report.measured_town_editions) || !Array.isArray(report.towns) ||
      report.towns.length !== Math.min(20, report.measured_town_editions)) return null;
  const seen = new Set<string>();
  for (const row of report.editions) {
    if (!row || typeof row !== 'object' || !regionFor(row.edition_state) || seen.has(row.edition_state) ||
        !safeCount(row.impressions) || !safeCount(row.clicks) || !safeCount(row.measured_dates) ||
        row.measured_dates < 1 || row.measured_dates > report.measured_dates) return null;
    seen.add(row.edition_state);
  }
  if ((report.measured_dates === 0) !== (report.editions.length === 0)) return null;
  const townKeys = new Set<string>();
  const townTotals = new Map<string,{ impressions:number; clicks:number }>();
  for (const town of report.towns) {
    if (!town || typeof town !== 'object' || town.edition_state === 'US' ||
        typeof town.edition_town_key !== 'string' || town.edition_town_key.length > 80 ||
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(town.edition_town_key) ||
        !safeCount(town.impressions) || !safeCount(town.clicks) || !safeCount(town.measured_dates) ||
        town.measured_dates < 1 || town.measured_dates > report.measured_dates) return null;
    const state = report.editions.find(row => row.edition_state === town.edition_state);
    const key = town.edition_state + ':' + town.edition_town_key;
    if (!state || townKeys.has(key) || town.measured_dates > state.measured_dates) return null;
    townKeys.add(key);
    const total = townTotals.get(town.edition_state) || { impressions:0, clicks:0 };
    total.impressions += town.impressions; total.clicks += town.clicks;
    if (total.impressions > state.impressions || total.clicks > state.clicks) return null;
    townTotals.set(town.edition_state,total);
  }
  return report;
}
export function summarizeCampaignReport(report: CampaignReport) {
  if (report.measured_dates === 0) return null;
  const grouped = new Map<Region, { region: Region; impressions: number; clicks: number }>();
  for (const row of report.editions) {
    const region = regionFor(row.edition_state)!;
    const totals = grouped.get(region) || { region, impressions:0, clicks:0 };
    totals.impressions += row.impressions; totals.clicks += row.clicks;
    grouped.set(region, totals);
  }
  return {
    impressions: report.editions.reduce((total,row) => total + row.impressions, 0),
    clicks: report.editions.reduce((total,row) => total + row.clicks, 0),
    regions: (Object.keys(campaignRegionStates) as Region[]).flatMap(region =>
      grouped.has(region) ? [grouped.get(region)!] : []),
  };
}
