import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOwnedBusinessList } from './useOwnedBusinessList';

const mock = vi.hoisted(() => ({ getSession: vi.fn(), query: vi.fn(), eq: vi.fn() }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getSession: mock.getSession },
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => {
          mock.eq(column, value);
          return { order: () => ({ abortSignal: mock.query }) };
        },
      }),
    }),
  },
}));

function Harness({ owner }: { owner: string }) {
  const list = useOwnedBusinessList<{ name: string }>(owner, 'business_menu_items', 'name', 'category');
  return <button onClick={list.reload}>{list.error || (list.loading ? 'Loading' : list.rows.map(row => row.name).join(','))}</button>;
}

let renderer: ReactTestRenderer | undefined;
beforeEach(() => vi.resetAllMocks());
afterEach(async () => { await act(async () => renderer?.unmount()); renderer = undefined; });
const session = (id: string) => ({ data: { session: { user: { id } } }, error: null });

it('waits for the owner session before querying private drafts and shows a failed request separately from an empty list', async () => {
  mock.getSession.mockResolvedValueOnce({ data: { session: null }, error: null }).mockResolvedValueOnce(session('seller'));
  mock.query.mockResolvedValueOnce({ data: [{ name: 'Draft burger' }], error: null });
  await act(async () => { renderer = create(<Harness owner="seller" />); });
  const button = () => renderer!.root.findByType('button');
  expect(button().children.join('')).toContain('session changed');
  expect(mock.query).not.toHaveBeenCalled();
  await act(async () => { await button().props.onClick(); });
  expect(mock.eq).toHaveBeenCalledWith('owner_user_id', 'seller');
  expect(button().children.join('')).toBe('Draft burger');
});

it('ignores a prior account response after switching owners', async () => {
  mock.getSession.mockResolvedValueOnce(session('old')).mockResolvedValueOnce(session('new'));
  let reply!: (response: object) => void;
  mock.query.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }))
    .mockResolvedValueOnce({ data: [{ name: 'New account' }], error: null });
  await act(async () => { renderer = create(<Harness owner="old" />); });
  const oldRequest = mock.query.mock.calls[0][0] as AbortSignal;
  await act(async () => { renderer!.update(<Harness owner="new" />); });
  await act(async () => { reply({ data: [{ name: 'Old account' }], error: null }); });
  expect(oldRequest.aborted).toBe(true);
  expect(renderer!.root.findByType('button').children.join('')).toBe('New account');
});
