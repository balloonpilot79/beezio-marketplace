import { describe, expect, it } from 'vitest';
import { readStorefrontFavorites, favoriteShareMetadata, favoriteUrl, FAVORITE_SHARE_FACT, normalizePublicMenuLink } from './storefrontFavorites';
const item={id:'sundae',name:'Millionaire Sundae',description:'Check current availability.',photo:'/images/sundae.jpg',shareImage:'/share/sundae-card.jpg'};
describe('business favorites',()=>{
  it('keeps only real owner-configured photos and unique stable ids',()=>{
    const result=readStorefrontFavorites({store_favorites:[item,item,{...item,id:'wrong',photo:'https://untrusted.example/image.jpg'},{...item,id:'bad/id'}]});
    expect(result).toHaveLength(1);
    expect(result[0].photo).toBe('https://beezio.co/images/sundae.jpg');
  });
  it('shares a unique link and branded image for the correct favorite',()=>{
    const result=readStorefrontFavorites({store_favorites:[item]})[0];
    expect(favoriteUrl('christiansicecream',result.id)).toBe('https://beezio.co/store/christiansicecream?favorite=sundae');
    const meta=favoriteShareMetadata({slug:'christiansicecream',name:'Christian’s Ice Cream',location:'Ottumwa, IA'},result);
    expect(meta.title).toContain('Millionaire Sundae at Christian’s Ice Cream');
    expect(meta.image).toBe('https://beezio.co/share/sundae-card.jpg');
    expect(meta.description).toContain(FAVORITE_SHARE_FACT);
  });
  it('never creates unconfigured favorite data',()=>expect(readStorefrontFavorites({})).toEqual([]));
});

it('allows a current merchant menu link, not an unsafe URL',()=>{expect(normalizePublicMenuLink('https://www.doordash.com/store/example/')).toBe('https://www.doordash.com/store/example/');expect(normalizePublicMenuLink('javascript:alert(1)')).toBeNull();expect(normalizePublicMenuLink('https://user@example.org/menu')).toBeNull();});
