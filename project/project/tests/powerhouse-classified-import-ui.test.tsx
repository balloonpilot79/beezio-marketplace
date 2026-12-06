import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import ClassifiedInventoryImport from '../src/pages/ClassifiedInventoryImport';

const { rpc, reply } = vi.hoisted(() => ({ rpc: vi.fn(), reply: vi.fn() }));
vi.mock('../src/lib/supabase', () => ({ supabase: { rpc } }));

it('keeps the upload unavailable without entitlement and imports only after confirmation', async () => {
  const onImported = vi.fn();
  rpc.mockImplementation((name: string) => name === 'classified_inventory_available'
    ? { abortSignal: async () => ({ data: reply(), error: null }) }
    : Promise.resolve({ data: { added: 1, revised: 0, unchanged: 0 }, error: null }));
  reply.mockReturnValue(false);
  let page: ReactTestRenderer;
  await act(async () => { page = create(<ClassifiedInventoryImport kind="vehicle" onImported={onImported} />); });
  expect(page!.root.findAllByType('input')).toHaveLength(0);
  expect(rpc).not.toHaveBeenCalledWith('classified_import_inventory', expect.anything());
  act(() => page!.unmount());

  reply.mockReturnValue(true);
  await act(async () => { page = create(<ClassifiedInventoryImport kind="vehicle" onImported={onImported} />); });
  const text = '[{"inventory_id":"actual-123"}]';
  act(() => page!.root.findByType('input').props.onChange({ currentTarget: { files: [{ name: 'inventory.json', size: text.length, text: async () => text }] } }));
  await act(async () => page!.root.findByType('form').props.onSubmit({ preventDefault: vi.fn() }));
  expect(rpc).not.toHaveBeenCalledWith('classified_import_inventory', expect.anything());
  const confirm = page!.root.findAllByType('button').find(button => button.children.includes('Import for review'))!;
  await act(async () => confirm.props.onClick());
  expect(rpc).toHaveBeenCalledWith('classified_import_inventory', { listing_kind: 'vehicle', inventory_rows: [{ inventory_id: 'actual-123' }] });
  expect(onImported).toHaveBeenCalledOnce();
  expect(page!.root.findByProps({ role: 'status' }).children.join('')).toContain('1 new');
  act(() => page!.unmount());
});
