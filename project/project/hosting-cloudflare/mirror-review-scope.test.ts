import { describe,it,expect } from 'vitest';
import { describeMirrorReview } from './mirror-review-scope.mjs';

describe('review label counts full-town snapshots independently of indexes',()=>{
 it('counts only exact town scopes and distinct states',()=>{
  const scopes=['ottumwa-ia','town-seo-nearby-ia','site-index','site-index-state-ca','business-seo-sitemap','business-seo-sitemap-ia','town-seo-sitemap','sonoma-ca','rio-vista-ca'];
  expect(describeMirrorReview({schema:1,scopes})).toEqual({townCount:3,description:'3 full town snapshots across CA, IA; 6 supporting public indexes.'});
 });
 it('holds malformed/duplicate/empty catalogs instead of inventing coverage',()=>{
  for(const scopes of [[],['site-index'],['ottumwa-ia','ottumwa-ia'],['private/path'],[7]])expect(()=>describeMirrorReview({schema:1,scopes})).toThrow();
 });
});
