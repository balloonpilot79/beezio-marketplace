import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { useResolvedShoppingArea } from './useResolvedShoppingArea';

const fixture = vi.hoisted(() => ({
  selected: null as null | { city: string; state: string; zip: string },
  estimate: vi.fn(),
}));
vi.mock('./useShoppingArea', () => ({ useShoppingArea: () => fixture.selected }));
vi.mock('../utils/homeShoppingArea', () => ({ loadApproximateShoppingArea: fixture.estimate }));
const ottumwa = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const rosemount = { city: 'Rosemount', state: 'MN', zip: '55068' };

function Probe({ enabled = true }) {
  const { area, approximate } = useResolvedShoppingArea(new URLSearchParams(), null, enabled);
  return <p>{area?.city || 'unselected'}:{approximate ? 'estimate' : 'selected'}</p>;
}

let view: ReactTestRenderer | undefined;
afterEach(() => {
  if (view) act(() => view?.unmount());
  view = undefined;
  fixture.selected = null;
  fixture.estimate.mockReset();
});

it('resolves approximate visitors but prefers an explicit or saved selection, even after detection', async () => {
  fixture.estimate.mockResolvedValue(rosemount);
  await act(async () => { view = create(<Probe />); });
  expect(view?.root.findByType('p').children.join('')).toBe('Rosemount:estimate');
  fixture.selected = ottumwa;
  await act(async () => { view?.update(<Probe />); });
  expect(view?.root.findByType('p').children.join('')).toBe('Ottumwa:selected');
  expect(fixture.estimate).toHaveBeenCalledTimes(1);
});

it('does not start geolocation away from a location-aware entry', async () => {
  await act(async () => { view = create(<Probe enabled={false} />); });
  expect(fixture.estimate).not.toHaveBeenCalled();
});

it('remains usable when the estimate request fails', async () => {
  fixture.estimate.mockRejectedValue(new Error('Geo service unavailable'));
  await act(async () => { view = create(<Probe />); });
  expect(view?.root.findByType('p').children.join('')).toBe('unselected:selected');
});
