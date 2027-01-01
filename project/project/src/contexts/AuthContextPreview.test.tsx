import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {afterEach,expect,it,vi} from 'vitest';
import {AuthProvider,useAuth} from './AuthContextMultiRole';
const mocks=vi.hoisted(()=>({getSession:vi.fn(),onAuthStateChange:vi.fn(),from:vi.fn()}));
vi.mock('../lib/supabase',()=>({supabase:{auth:{getSession:mocks.getSession,onAuthStateChange:mocks.onAuthStateChange},from:mocks.from}}));
let view:ReactTestRenderer|undefined;
afterEach(()=>{if(view)act(()=>view?.unmount());view=undefined;vi.unstubAllEnvs();});
it('an immutable read-only review starts as an anonymous shopper without auth bootstrap or private reads',async()=>{
 vi.stubEnv('VITE_RELEASE_PREVIEW','true');
 function Probe(){const a=useAuth();return <p>{String(a.user)}:{String(a.loading)}:{a.currentRole}</p>}
 await act(async()=>{view=create(<AuthProvider><Probe/></AuthProvider>);});
 expect(view?.root.findByType('p').children.join('')).toBe('null:false:buyer');
 expect(mocks.getSession).not.toHaveBeenCalled();expect(mocks.onAuthStateChange).not.toHaveBeenCalled();expect(mocks.from).not.toHaveBeenCalled();
});
