import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { businessIndustries, businessSetupPath, businessSetupSignupPath } from '../utils/businessSetup';
import { getNormalizedAccountRoles } from '../utils/accountRoles';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { withAmbassadorCapture } from '../utils/referralSharing';

export default function BusinessIndustryOptions() {
  const { user, profile, userRoles } = useAuth();
  const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
  const canManage = Boolean(user && (roles.includes('seller') || roles.includes('admin')));
  const [params] = useSearchParams();
  const recruit = params.get('recruit') || params.get('influencer') || params.get('ic');
  const ambassador = params.get('ambassador');
  const area = readDirectoryLocation(params);
  return <section id="business-types" aria-labelledby="business-types-heading" className="my-6 scroll-mt-24">
    <h2 id="business-types-heading" className="text-2xl font-bold">Choose your business type</h2>
    <p className="mt-2 text-sm text-slate-600">One free business account. Start with the tools that fit what you do, then customize your own site and add more when ready.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {businessIndustries.map(industry => {
        const target = canManage ? businessSetupPath(industry.id) : withAmbassadorCapture(withDirectoryLocation(businessSetupSignupPath(industry.id, recruit), area), ambassador);
        return <article key={industry.id} className="bz-panel flex flex-col items-start gap-2 p-4">
          <h3 className="font-bold text-lg">{industry.title}</h3>
          <p className="grow text-sm leading-6 text-slate-600">{industry.description}</p>
          <Link to={target} className="bz-button bz-button-gold mt-2 w-full">{canManage ? 'Open setup tools' : 'Get started free'}</Link>
        </article>;
      })}
    </div>
    <p className="mt-4 text-sm text-slate-600">A free page is not a paid advertisement. Checkout fees apply to sales; optional paid placements and plans are separate.</p>
    <Link to="/pricing" className="bz-text-link mt-2">See business pricing and plans</Link>
  </section>;
}
