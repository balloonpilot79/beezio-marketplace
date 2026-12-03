import { useId } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { readDirectoryLocation, withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { withRecruitCode } from '../utils/referralSharing';

export default function BusinessStartOptions({ area }: { area?: DirectoryLocation | null }) {
  const heading = useId();
  const [params] = useSearchParams();
  const { user, hasRole } = useAuth();
  const canManage = Boolean(user && (hasRole('seller') || hasRole('admin')));
  const recruit = params.get('recruit') || params.get('influencer') || params.get('ic');
  const location = area ?? readDirectoryLocation(params);
  const directoryPath = withDirectoryLocation(
    canManage ? '/business/community' : withRecruitCode('/signup?intent=community', recruit),
    location,
  );
  const storePath = withDirectoryLocation(
    canManage ? '/store-builder' : withRecruitCode('/signup?intent=sell', recruit),
    location,
  );

  return <section className="my-5 rounded-xl border border-amber-200 bg-[#faf9f5] p-4 sm:p-5" aria-labelledby={heading}>
    <h2 id={heading} className="text-xl font-semibold">Put your business on Beezio</h2>
    <p className="mt-1 text-sm text-slate-600">Use one account for a free directory page, a free online store, or both.</p>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div>
        <h3 className="font-semibold">Business directory page</h3>
        <p className="mt-1 text-sm text-slate-600">Help local customers find your hours, contact info, specials, and events. You can publish a page without taking online payments.</p>
        <Link className="bz-text-link mt-2 min-h-11 text-sm" to={directoryPath}>
          {canManage ? 'Manage your directory page' : 'Start Your Free Business Page'}
        </Link>
      </div>
      <div>
        <h3 className="font-semibold">Online store</h3>
        <p className="mt-1 text-sm text-slate-600">Create a branded storefront, list your products, and sell locally or ship nationwide.</p>
        <Link className="bz-text-link mt-2 min-h-11 text-sm" to={storePath}>
          {canManage ? 'Customize your online store' : 'Open your free online store'}
        </Link>
      </div>
    </div>
  </section>;
}
