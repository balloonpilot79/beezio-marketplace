import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TownSavingsFallback from './TownSavingsFallback';

afterEach(() => vi.restoreAllMocks());

describe('shared town savings graphics', () => {
  it('uses real licensed product photos with non-photo sources kept separate', () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-30T04:24:00Z'));
    let root!: ReturnType<typeof create>;
    act(() => { root = create(<TownSavingsFallback area={{ city: 'Des Moines', state: 'IA' }} brands={['caseys','amc']} />); });
    try {
      expect(root.root.findAllByType('img').map(image => image.props.src)).toEqual(['/deal-art/real-chain/caseys-pizza.webp']);
      expect(root.root.findAllByType('details').filter(details => details.props.open)).toHaveLength(0);
      expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('https://www.gasbuddy.com/');
      expect(root.root.findAllByType('a').map(link => link.props.href)).not.toContain('https://www.subway.com/en-us/rewards');
      expect(root.root.findAllByType('img').every(image => !image.props.src.includes('shared-savings'))).toBe(true);
    } finally { act(() => root.unmount()); }
  });
  it('fills the no-location front door with current nationwide photo-backed offers', () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-30T18:00:00Z'));
    let root!: ReturnType<typeof create>;
    act(() => { root = create(<TownSavingsFallback home />); });
    try {
      const cards = root.root.findAllByType('article');
      expect(cards.length).toBeGreaterThan(0);
      expect(cards.length).toBeLessThanOrEqual(6);
      expect(root.root.findAllByType('img').length).toBe(cards.length);
      const photos = root.root.findAllByType('img').map(img => img.props.src);
      expect(new Set(photos).size).toBe(photos.length);
      const merchants = cards.map(card=>card.findAllByType('strong')[0]?.children.join(''));
      expect(new Set(merchants).size).toBe(cards.length);
      expect(JSON.stringify(root.toJSON())).not.toContain('$5 McChicken Meal Deal');
      expect(JSON.stringify(root.toJSON())).not.toContain('$6 McDouble Meal Deal');
      expect(JSON.stringify(root.toJSON())).toContain('National Daily Deals');
      expect(JSON.stringify(root.toJSON())).toContain('Reported');
      expect(JSON.stringify(root.toJSON())).not.toContain('Casey’s');
      expect(JSON.stringify(root.toJSON())).not.toContain('Category illustration');
    } finally { act(() => root.unmount()); }
  });
  it('retains one visible code-copy control per reported code and full terms in phone-card markup',()=>{
    vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-12-30T18:00:00Z'));
    const root=createRoot();
    function createRoot(){let mounted!:ReturnType<typeof create>;act(()=>{mounted=create(<TownSavingsFallback all/>)});return mounted;}
    try{
      const subway=root.root.findAllByType('article').find(article=>article.findAllByType('code').some(code=>code.children.includes('FL1299')));
      expect(subway).toBeDefined();
      const codes=subway!.findAllByType('code').map(code=>code.children.join(''));
      expect(codes).toContain('FL1299');
      expect(subway!.findAllByType('button').map(button=>button.props['aria-label'])).toEqual(expect.arrayContaining(codes.map(code=>'Copy code '+code)));
      expect(subway!.findAllByType('div').some(div=>div.props.className==='real-savings-actions')).toBe(true);
      expect(subway!.findAllByType('summary').some(summary=>summary.children.join('').includes('Redemption & details'))).toBe(true);
    }finally{act(()=>root.unmount())}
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
