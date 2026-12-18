import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {afterEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({getSession:vi.fn(),copy:vi.fn()}));
vi.mock('../src/lib/supabase',()=>({supabase:{auth:{getSession:mocks.getSession}}}));
vi.mock('../src/utils/clipboard',()=>({copyTextToClipboard:mocks.copy}));
import LocalBusinessShare from '../src/components/LocalBusinessShare';
import ActivityShareButton from '../src/components/ActivityShareButton';
const event='12345678-1234-4123-8123-123456789012';
const url='https://beezio.co/events/'+event;
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()});
describe('event share UI uses the same gift card control',()=>{
 it('uses native share and event analytics, without ticket calls or login prompts',async()=>{
  const share=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce({name:'AbortError'});
  const fetch=vi.fn().mockResolvedValue({ok:true});
  vi.stubGlobal('navigator',{share});vi.stubGlobal('fetch',fetch);
  mocks.getSession.mockResolvedValue({data:{session:{access_token:'test'}}});
  let view:ReactTestRenderer;act(()=>{view=create(<ActivityShareButton title="Jingle Bell Bash" path={'/events/'+event} event={{id:event,city:'Ottumwa',state:'IA',details:'Christian’s Ice Cream'}} />)});
  const button=view!.root.findByProps({'aria-label':'Share Jingle Bell Bash'});
  expect(button.props.className).toBe('town-giveaway-button');
  expect(button.children).toContain('Share for a chance to win a gift card');
  await act(async()=>button.props.onClick());
  expect(share).toHaveBeenCalledWith({title:'Jingle Bell Bash',url,text:expect.stringContaining('Christian’s Ice Cream')});
  expect(fetch).toHaveBeenCalledTimes(1);
  const data=JSON.parse(fetch.mock.calls[0][1].body);
  expect(data).toMatchObject({action:'track_share',completion:'native_share',targetHint:{market:'ottumwa-ia',event}});
  await act(async()=>button.props.onClick());
  expect(fetch).toHaveBeenCalledTimes(1);
  act(()=>view!.unmount());
 });
 it('guest share succeeds without auth sign-in or writes',async()=>{
  const share=vi.fn().mockResolvedValue(undefined),fetch=vi.fn();
  vi.stubGlobal('navigator',{share});vi.stubGlobal('fetch',fetch);
  mocks.getSession.mockResolvedValue({data:{session:null}});
  let view:ReactTestRenderer;act(()=>{view=create(<LocalBusinessShare target={{title:'Daytona New Year',event:'nyes-main-street',market:'daytona-beach-fl',url:'https://beezio.co/directory/fl/daytona-beach/events/nyes-main-street'}}/>)});
  await act(async()=>view!.root.findByProps({'aria-label':'Share Daytona New Year'}).props.onClick());
  expect(share).toHaveBeenCalledTimes(1);expect(fetch).not.toHaveBeenCalled();
  act(()=>view!.unmount());
 });
});
