import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TownSavingsFallback from './TownSavingsFallback';

afterEach(() => vi.restoreAllMocks());

describe('shared town savings graphics', () => {
  it('renders the current illustrated offers and QR codes without a browser', () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-21T12:00:00Z'));
    let root!: ReturnType<typeof create>;
    act(() => { root = create(<TownSavingsFallback area={{ city: 'Des Moines', state: 'IA' }} brands={['caseys','amc']} />); });
    try {
      expect(root.root.findAllByType('img').map(image => image.props.src)).toEqual([
        '/deal-art/shared-savings-v1/fuel.webp',
        '/deal-art/shared-savings-v1/food.webp',
        '/deal-art/shared-savings-v1/shopping.webp',
        '/deal-art/shared-savings-v1/entertainment.webp',
      ]);
      expect(root.root.findAllByType('details').filter(details => details.props.open)).toHaveLength(4);
      expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('https://www.gasbuddy.com/');
      expect(root.root.findAllByType('figcaption').map(node => node.children.join(''))).toEqual(Array(4).fill('Category illustration'));
    } finally { act(() => root.unmount()); }
  });
  it('does not displace a full set of local deals with shared offers', () => {
    let root!: ReturnType<typeof create>;
    act(() => { root = create(<TownSavingsFallback area={{ city:'Daytona Beach', state:'FL' }} localCount={4} brands={[]} />); });
    try {
      expect(root.root.findAllByType('article')).toHaveLength(0);
      expect(root.root.findAllByType('img')).toHaveLength(0);
    } finally { act(() => root.unmount()); }
  });
});
