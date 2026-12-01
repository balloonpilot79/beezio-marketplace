import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';

it('requires an explicit in-page confirmation before deleting a business listing', async () => {
  const onDelete = vi.fn().mockResolvedValue(undefined);
  const view = create(createElement(ConfirmBusinessDeletion, { name: 'Menu item', busy: false, onDelete }));

  act(() => view.root.findByProps({ 'aria-label': 'Delete Menu item' }).props.onClick());
  expect(onDelete).not.toHaveBeenCalled();
  expect(view.root.findByProps({ 'aria-label': 'Confirm deletion of Menu item' })).toBeDefined();

  const button = (name: string) => view.root.findAllByType('button').find(element => element.children[0] === name);
  act(() => button('Keep')?.props.onClick());
  expect(onDelete).not.toHaveBeenCalled();

  act(() => view.root.findByProps({ 'aria-label': 'Delete Menu item' }).props.onClick());
  await act(async () => button('Confirm delete')?.props.onClick());
  expect(onDelete).toHaveBeenCalledTimes(1);
  view.unmount();
});
