import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc: mock.rpc, auth: { getSession: mock.getSession } } }));
import CampaignMeasurementPanel from './CampaignMeasurementPanel';
const promotions = [{ id:'campaign', title:'December ad', city:'Ottumwa', state:'IA' }];
let root: ReactTestRenderer | undefined;
const render = () => act(() => { root = create(<CampaignMeasurementPanel promotions={promotions} ownerKey="owner" />); });
const output = () => JSON.stringify(root?.toJSON());
const load = async () => act(async () => root!.root.findByType('button').props.onClick());
afterEach(() => {
  act(() => root?.unmount()); root = undefined;
  vi.unstubAllEnvs();
  mock.rpc.mockReset(); mock.getSession.mockReset();
});
describe('merchant campaign performance panel', () => {
  it('is off by default; does not fetch private reports or manufacture numbers', () => {
    vi.stubEnv('VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED', '');
    render();
    expect(output()).toContain('Campaign measurement is not available yet');
    expect(output()).not.toContain('Observed impressions');
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.getSession).not.toHaveBeenCalled();
  });
  it('loads only on demand, checks session owner, and distinguishes unmeasured state', async () => {
    vi.stubEnv('VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED','true');
    mock.getSession.mockResolvedValue({data:{session:{user:{id:'owner'}}}});
    mock.rpc.mockImplementation(async (_, args) => ({data:{
      promotion_id:args.p_promotion_id,since:args.p_since,until:args.p_until,measured_dates:0,editions:[],measured_town_editions:0,towns:[],
    }}));
    render();
    expect(mock.rpc).not.toHaveBeenCalled();
    await load();
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(output()).toContain('No campaign measurements have been collected');
    expect(output()).not.toContain('Observed impressions');
  });
  it('does not call reporting for a changed session, and shows an explicit unavailable state', async () => {
    vi.stubEnv('VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED','true');
    mock.getSession.mockResolvedValue({data:{session:{user:{id:'other'}}}});
    render();
    await load();
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(output()).toContain('Campaign report is temporarily unavailable');
  });
  it('renders measured state/region totals only for a valid matching response', async () => {
    vi.stubEnv('VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED','true');
    mock.getSession.mockResolvedValue({data:{session:{user:{id:'owner'}}}});
    mock.rpc.mockImplementation(async (_, args) => ({data:{
      promotion_id:args.p_promotion_id,since:args.p_since,until:args.p_until,measured_dates:1,measured_town_editions:1,towns:[{edition_state:'IA',edition_town_key:'ottumwa',impressions:6,clicks:2,measured_dates:1}],editions:[
        {edition_state:'IA',impressions:6,clicks:2,measured_dates:1},
      ],
    }}));
    render();
    await load();
    expect(output()).toContain('Observed impressions');
    expect(output()).toContain('Midwest');
    expect(output()).toContain('By edition state');
    expect(output()).toContain('ottumwa');
    expect(output()).not.toContain('Northeast');
  });
});
