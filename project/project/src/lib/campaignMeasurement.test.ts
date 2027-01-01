import { describe, expect, it } from 'vitest';
import { lastCompletedCampaignDates, parseCampaignReport, summarizeCampaignReport } from './campaignMeasurement';
const dates = { since: '2026-12-01', until: '2026-12-30' };
const input = { promotion_id: 'p', ...dates, measured_dates: 2, measured_town_editions:1,
  towns:[{edition_state:'IA',edition_town_key:'ottumwa',impressions:1,clicks:0,measured_dates:1}], editions: [
  { edition_state: 'IA', impressions: 2, clicks: 1, measured_dates: 2 },
  { edition_state: 'IL', impressions: 3, clicks: 1, measured_dates: 1 },
  { edition_state: 'CA', impressions: 6, clicks: 2, measured_dates: 1 },
  { edition_state: 'US', impressions: 0, clicks: 0, measured_dates: 1 },
] };
const parse = (value: unknown) => parseCampaignReport(value, 'p', dates.since, dates.until);
describe('campaign reports', () => {
  it('rolls up measured editions without adding imaginary totals or unmeasured regions', () => {
    expect(lastCompletedCampaignDates(new Date('2026-12-31T00:00:00Z'))).toEqual(dates);
    expect(summarizeCampaignReport(parse(input)!)).toEqual({
      impressions: 11, clicks: 4, regions: [
        { region: 'Midwest', impressions: 5, clicks: 2 },
        { region: 'West', impressions: 6, clicks: 2 },
        { region: 'National', impressions: 0, clicks: 0 },
      ],
    });
  });
  it('keeps no measurement distinct from observed zero', () => {
    expect(summarizeCampaignReport(parse({ ...input, measured_dates: 0, editions: [], measured_town_editions:0, towns:[] })!)).toBeNull();
    expect(summarizeCampaignReport(parse({ ...input, measured_dates: 1, editions: [input.editions[3]], measured_town_editions:0, towns:[] })!)?.impressions).toBe(0);
  });
  it('fails closed on unknown editions, duplicate edition totals, mismatch and malformed counts', () => {
    expect(parse({ ...input, promotion_id: 'other' })).toBeNull();
    expect(parse({ ...input, editions: [...input.editions, input.editions[0]] })).toBeNull();
    expect(parse({ ...input, editions: [{ ...input.editions[0], edition_state: 'ZZ' }] })).toBeNull();
    expect(parse({ ...input, editions: [{ ...input.editions[0], impressions: -1 }] })).toBeNull();
    expect(parse({ ...input, editions: [{ ...input.editions[0], clicks: '1' }] })).toBeNull();
    expect(parse({ ...input, editions: [] })).toBeNull();
    expect(parse({ ...input, towns: [{...input.towns[0],impressions:99}] })).toBeNull();
    expect(parse({ ...input, towns: [{...input.towns[0],edition_town_key:'bad email@test'}] })).toBeNull();
  });
});
