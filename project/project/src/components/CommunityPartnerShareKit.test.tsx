import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommunityPartnerShareKit from './CommunityPartnerShareKit';

const auth = vi.hoisted(() => ({
  current: { user: {id:'user-demo'}, profile: {id:'profile-demo', user_id:'user-demo', referral_code:'BZO123', __is_fallback:false} } as any,
  copy: vi.fn().mockResolvedValue(true)
}));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => auth.current }));
vi.mock('../utils/clipboard', () => ({ copyTextToClipboard: auth.copy }));
let view: ReactTestRenderer;
const mount = () => act(() => { view = create(<MemoryRouter><CommunityPartnerShareKit /></MemoryRouter>); });
beforeEach(() => {
  auth.current={user:{id:'user-demo'},profile:{id:'profile-demo',user_id:'user-demo',referral_code:'BZO123',__is_fallback:false}};
  auth.copy.mockClear();
});
afterEach(() => act(() => view?.unmount()));

describe('community partner sharing kit', () => {
  it('creates a link from the authenticated existing account, updates town, and copies the disclosed post', async () => {
    mount();
    let inputs=view.root.findAllByType('input');
    expect(inputs.find(i=>i.props.readOnly)?.props.value).toBe('https://beezio.co/i/BZO123?community=1');
    act(() => inputs[0].props.onChange({target:{value:'Daytona Beach'}}));
    expect(view.root.findAllByType('input').find(i=>i.props.readOnly)).toBeUndefined();
    inputs=view.root.findAllByType('input');
    act(() => inputs[1].props.onChange({target:{value:'FL'}}));
    expect(view.root.findAllByType('input').find(i=>i.props.readOnly)?.props.value).toBe('https://beezio.co/i/BZO123?community=1&city=Daytona+Beach&state=FL');
    await act(async () => view.root.findAllByType('button').find(b=>b.children.includes('Copy post with disclosure'))!.props.onClick());
    expect(auth.copy).toHaveBeenCalledWith(expect.stringContaining('I may earn compensation'));
    expect(auth.copy).toHaveBeenCalledWith(expect.stringContaining('/i/BZO123?community=1&city=Daytona+Beach&state=FL'));
    act(() => view.root.findAllByType('button').find(b=>b.children.includes('Show QR'))!.props.onClick());
    expect(JSON.stringify(view.toJSON())).toContain('Community partner invite QR code');
  });
  it('does not publish fallback or mismatched profile identities', () => {
    auth.current.profile.__is_fallback=true;
    mount();
    expect(view.root.findAllByType('input').find(i=>i.props.readOnly)).toBeUndefined();
    act(() => {auth.current.profile={...auth.current.profile,__is_fallback:false,user_id:'different-user'};view.update(<MemoryRouter><CommunityPartnerShareKit /></MemoryRouter>);});
    expect(view.root.findAllByType('input').find(i=>i.props.readOnly)).toBeUndefined();
  });
});
