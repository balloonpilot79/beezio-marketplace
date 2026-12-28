import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import JoinPage from './JoinPage';
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../components/RecruitInviteNotice', () => ({ default: () => null, useRecruitInvite: () => null }));

const render = (location: string) => renderToStaticMarkup(<StaticRouter location={location}><JoinPage /></StaticRouter>);
describe('community partner invite chooser', () => {
  it('has one town identity, shopper and free business paths, and no affiliate sales pitch', () => {
    const html = render('/join?recruit=BZO123&ambassador=BZO123&community=1&city=Pella&state=IA');
    expect(html).toContain('Welcome to Main Street Pella, IA');
    expect(html).toContain('List my business locally');
    expect(html).toContain('Business Owner');
    expect(html).toContain('Shopper');
    expect(html).not.toContain('signup-earn-title');
    expect(html).toContain('may earn compensation');
    expect(html).toContain('href="/signup?intent=community&amp;recruit=BZO123&amp;city=Pella&amp;state=IA&amp;ambassador=BZO123"');
    expect(html).toContain('href="/account/signup?recruit=BZO123&amp;ambassador=BZO123&amp;next=');
    expect(html).toContain('Browse Pella first');
  });
  it('retains legacy affiliate options on ordinary recruitment links', () => {
    expect(render('/join?recruit=BZO123&ambassador=BZO123')).toContain('signup-earn-title');
  });
});
