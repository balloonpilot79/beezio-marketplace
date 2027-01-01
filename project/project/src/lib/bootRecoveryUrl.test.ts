import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { vi,describe,expect,it } from 'vitest';
import { cleanBootRecoveryPath, finishBootRecovery, BOOT_RETRY_SESSION_KEY } from './bootRecoveryUrl';

const inline=readFileSync('index.html','utf8').match(/<script>\s*\(function \(\) \{\s*window\.__beezioBooted = false;[\s\S]+?<\/script>/)?.[0].replace(/^<script>|<\/script>$/g,'')||'';
describe('canonical startup recovery',()=>{
  it('strips reserved parameters only after successful startup, preserving other encoded query values and hash',()=>{
    expect(cleanBootRecoveryPath({pathname:'/national-deals',search:'?coupon=code&boot_bust=1788456450629&ref=hello%20world&boot_retry=1',hash:'#travel-deals'}))
      .toBe('/national-deals?coupon=code&ref=hello%20world#travel-deals');
    expect(cleanBootRecoveryPath({pathname:'/store/christiansicecream',search:'?favorite=blitz&%62oot_bust=3&x=%ZZ',hash:'#menu'}))
      .toBe('/store/christiansicecream?favorite=blitz&x=%ZZ#menu');
    expect(cleanBootRecoveryPath({pathname:'/',search:'?ref=abc',hash:''})).toBeNull();
    const history={state:{preserved:true},replaceState:vi.fn()},sessionStorage={removeItem:vi.fn()};
    finishBootRecovery({location:{pathname:'/',search:'?boot_bust=123',hash:'#front-daily-deals'},history,sessionStorage} as unknown as Window);
    expect(history.replaceState).toHaveBeenCalledWith(history.state,'','/#front-daily-deals');
    expect(sessionStorage.removeItem).toHaveBeenCalledWith(BOOT_RETRY_SESSION_KEY);
  });
  it('automatic slow startup retries the same address exactly once, then offers manual retry',()=>{
    expect(inline.length).toBeGreaterThan(100);
    const store=new Map<string,string>(),reload=vi.fn(),replace=vi.fn(),append=vi.fn();
    const button={style:{},addEventListener:vi.fn(),setAttribute:vi.fn()};
    const preload={querySelector:()=>({querySelector:()=>null,appendChild:append})};
    const document={getElementById:()=>preload,createElement:()=>button,querySelector:()=>null};
    const window={setTimeout:(cb:()=>void)=>cb(),location:{href:'https://beezio.co/?ref=real',reload,replace},
      sessionStorage:{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)}};
    const context={window,document,URL,Promise};
    runInNewContext(inline,context);
    expect(reload).toHaveBeenCalledOnce();expect(replace).not.toHaveBeenCalled();
    runInNewContext(inline,context);
    expect(reload).toHaveBeenCalledOnce();expect(append).toHaveBeenCalledOnce();expect(replace).not.toHaveBeenCalled();
  });
  it('restricted browser storage does not start an unbounded reload or a query redirect',()=>{
    const reload=vi.fn(),replace=vi.fn(),append=vi.fn(),button={style:{},addEventListener:vi.fn(),setAttribute:vi.fn()};
    runInNewContext(inline,{URL,Promise,window:{setTimeout:(cb:()=>void)=>cb(),location:{href:'https://beezio.co/',reload,replace},sessionStorage:{getItem:()=>{throw Error('unavailable');}}},document:{getElementById:()=>({querySelector:()=>({querySelector:()=>null,appendChild:append})}),createElement:()=>button,querySelector:()=>null}});
    expect(reload).not.toHaveBeenCalled();expect(replace).not.toHaveBeenCalled();expect(append).toHaveBeenCalledOnce();
  });
});
