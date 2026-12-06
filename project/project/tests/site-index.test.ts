import { describe, expect, it } from 'vitest';
import { includeExistingIowaTownPages, parseIndexBootstrap, parseIndexStates, parseIndexTowns, siteIndexUrl } from '../src/utils/siteIndex';

describe('public state-by-state Site Index', () => {
  it('shows registered state names and hides invalid and empty states', () => {
    expect(parseIndexStates({schema:1, states:{IA:1,FL:29,TX:0,'':4,XX:100}})).toEqual([
      {code:'FL',label:'Florida',count:29}, {code:'IA',label:'Iowa',count:1},
    ]);
  });
  it('builds links only from valid published slugs and avoids duplicates', () => {
    expect(parseIndexTowns({schema:1,state:'IA',towns:[
      ['ottumwa','Ottumwa'], ['../../admin','Bad'], ['ottumwa','Ottumwa'], ['oskaloosa','Oskaloosa'],
    ]}, 'IA')).toEqual([
      {name:'Oskaloosa',path:'/directory/ia/oskaloosa'},
      {name:'Ottumwa',path:'/directory/ia/ottumwa'},
    ]);
    expect(() => parseIndexTowns({schema:1,state:'FL',towns:[['ottumwa','Ottumwa']]}, 'IA')).toThrow();
    expect(() => siteIndexUrl('https://example.test','../bad')).toThrow();
  });
  it('uses the same state display and town routing if the Storage index is temporarily unavailable', () => {
    const index = parseIndexBootstrap({schema:1,towns:[['IA','ottumwa','Ottumwa'],['FL','lake-city','Lake City']]});
    expect(index.states.map(item => item.label)).toEqual(['Florida','Iowa']);
    expect(index.towns.get('FL')?.[0]).toEqual({name:'Lake City',path:'/directory/fl/lake-city'});
    expect(siteIndexUrl('https://example.test/','FL')).toBe(
      'https://example.test/storage/v1/object/public/directory-public/v1/site-index-state-fl/manifest.json');
  });
  it('keeps all existing Iowa pages visible, preferring a later imported directory without duplicates', () => {
    const initial = parseIndexBootstrap({schema:1,towns:[['IA','ottumwa','Ottumwa'],['FL','lake-city','Lake City']]});
    const first = includeExistingIowaTownPages(initial.states, initial.towns);
    expect(first.states.find(state => state.code === 'IA')?.count).toBe(5);
    expect(first.towns.get('IA')?.map(town => town.name)).toEqual(['Des Moines','Knoxville','Oskaloosa','Ottumwa','Pella']);
    expect(first.towns.get('IA')?.find(town => town.name === 'Pella')?.path).toBe('/home?city=Pella&state=IA');
    const published = new Map(initial.towns);
    published.set('IA', [...published.get('IA')!, { name:'Pella', path:'/directory/ia/pella' }]);
    const next = includeExistingIowaTownPages(initial.states, published);
    expect(next.states.find(state => state.code === 'IA')?.count).toBe(5);
    expect(next.towns.get('IA')?.find(town => town.name === 'Pella')?.path).toBe('/directory/ia/pella');
  });
});
