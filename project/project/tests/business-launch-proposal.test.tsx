import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import BusinessLaunchAdminPage from '../src/pages/BusinessLaunchAdminPage';

vi.mock('../src/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));

it('shows the proposal status on the initial view before launch controls load', () => {
  const html = renderToStaticMarkup(<StaticRouter location="/admin/business-launch"><BusinessLaunchAdminPage /></StaticRouter>);
  expect(html).toContain('id="premium-proposal"');
  expect(html).toContain('$4.99 premium proposal');
  expect(html).toContain('No approved billing interval. Premium billing is disabled.');
  expect(html).toContain('Loading launch controls');
});
