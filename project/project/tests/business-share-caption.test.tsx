import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ActivityShareButton from '../src/components/ActivityShareButton';
import ShareAndEarn from '../src/components/ShareAndEarn';
import { isBeezioBusinessShareUrl } from '../src/utils/giveawayShareCaption';
const { auth, copy } = vi.hoisted(() => ({ auth: vi.fn(), copy: vi.fn() }));
vi.mock('../src/contexts/AuthContextMultiRole', () => ({ useAuth: auth }));
vi.mock('../src/utils/clipboard', () => ({ copyTextToClipboard: copy }));
const path = '/directory/fl/melbourne/way-1541423376?category=restaurants&page=1';
const url = 'https://beezio.co' + path;
function setup(share?: ReturnType<typeof vi.fn>) {
  const storage = new Map<string,string>();
  vi.stubGlobal('window', { sessionStorage: { getItem: (k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v) } });
  vi.stubGlobal('navigator', { share });
  copy.mockReset().mockResolvedValue(true);
}
// Exercise the normal Share fallback after the temporary giveaway ends.
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2027-01-18T00:00:00Z'));});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.clearAllMocks()});
describe('ordinary individual-business sharing',()=>{
  it('restricts the new captions to real Beezio business routes',()=>{
    for(const p of [path,'/store/coffee','/local-business/abc','https://beezio.co/store/coffee?ref=abc']) expect(isBeezioBusinessShareUrl(p)).toBe(true);
    for(const p of ['/directory/fl/melbourne','/directory/fl/melbourne/deals','/product/abc','/store/coffee/product/abc','/admin','https://not-beezio.example/store/coffee']) expect(isBeezioBusinessShareUrl(p)).toBe(false);
  });
  it('rotates copy fallback captions and preserves the specific business link first',async()=>{
    setup();let view:ReactTestRenderer;
    act(()=>{view=create(<ActivityShareButton title="Anaya Coffee" path={path}/>)});
    for(let i=0;i<5;i++){await act(async()=>view!.root.findByProps({'aria-label':'Share Anaya Coffee'}).props.onClick());await act(async()=>view!.root.findAllByType('button').find(b=>b.children.includes('Copy caption & link'))!.props.onClick());}
    const all=copy.mock.calls.map(x=>x[0]);
    expect(new Set(all).size).toBe(5);
    for (const message of all) {expect(message).toContain(url+'&bzshare=');expect(message).toContain('Anaya Coffee');expect(message).toContain('https://beezio.co/giveaways');expect(message).toContain('Free entry & official rules: https://beezio.co/giveaways');expect(message).not.toContain('sharing or following required');expect(message).not.toMatch(/\$25|guaranteed earnings/)}
    expect(all.some(v=>v.includes('Provide a gift card'))).toBe(true);
    expect(view!.root.findAllByProps({role:'status'}).some(n=>n.children.join('').includes('Caption and link copied.'))).toBe(true);
    act(()=>view!.unmount());
  });
  it('uses native share text and actual URL, and does not count cancelled sharing',async()=>{
    const share=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce({name:'AbortError'});setup(share);
    const action=vi.fn();let view:ReactTestRenderer;
    act(()=>{view=create(<ActivityShareButton title="Anaya Coffee" path={path} onShare={action}/>)});
    for(let i=0;i<2;i++){
      await act(async()=>view!.root.findByProps({'aria-label':'Share Anaya Coffee'}).props.onClick());
      await act(async()=>view!.root.findAllByType('button').find(b=>b.children.includes('Share to another app…'))!.props.onClick());
    }
    expect(share.mock.calls[0][0]).toMatchObject({title:'Anaya Coffee',text:expect.stringContaining('giveaways'),url:url+'&bzshare=0&bzsv=4'});
    expect(share.mock.calls[1][0].text).not.toBe(share.mock.calls[0][0].text);
    expect(action).toHaveBeenCalledTimes(1);expect(copy).not.toHaveBeenCalled();
    act(()=>view!.unmount());
  });
  it('keeps ordinary event links unchanged and provides a manual caption fallback',async()=>{
    setup();copy.mockResolvedValueOnce(true).mockResolvedValueOnce(false);let view:ReactTestRenderer;
    act(()=>{view=create(<ActivityShareButton title="An event" path="/events/example"/>)});
    await act(async()=>view!.root.findByType('button').props.onClick());
    expect(copy.mock.calls[0][0]).toBe('https://beezio.co/events/example');
    act(()=>view!.update(<ActivityShareButton title="Anaya Coffee" path={path}/>));
    await act(async()=>view!.root.findByProps({'aria-label':'Share Anaya Coffee'}).props.onClick());
    await act(async()=>view!.root.findAllByType('button').find(b=>b.children.includes('Copy caption & link'))!.props.onClick());
    expect(view!.root.findByType('textarea').props.value).toContain(url+'&bzshare=');
    expect(view!.root.findByType('textarea').props.value).toContain('https://beezio.co/giveaways');
    act(()=>view!.unmount());
  });
  it('preserves signed-in lifetime referral attribution, and does not promise payment on a share',async()=>{
    setup();auth.mockReturnValue({user:{id:'auth-1'},profile:{id:'profile-1',user_id:'auth-1'},loading:false,hasRole:()=>true});let view:ReactTestRenderer;
    act(()=>{view=create(<ShareAndEarn title="Anaya Coffee" targetPath={path}/>)});
    await act(async()=>view!.root.findByType('button').props.onClick());
    const [businessLink,...caption]=copy.mock.calls[0][0].split('\n');
    const copied=new URL(businessLink);
    expect(copied.pathname).toBe('/directory/fl/melbourne/way-1541423376');
    expect(copied.searchParams.get('ref')).toBe('profile-1');expect(copied.searchParams.get('ambassador')).toBe('profile-1');
    expect(caption.join('\n')).toContain('https://beezio.co/giveaways');
    expect(view!.root.findByProps({role:'status'}).children.join('')).toContain('Leads and external sales don’t earn a commission.');
    act(()=>view!.unmount());
  })
});
