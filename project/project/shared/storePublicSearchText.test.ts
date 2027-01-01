import {describe,expect,it} from 'vitest';
import {storePublicSearchText} from './storePublicSearchText';
describe('public storefront searchable locality',()=>{
 const directory={enabled:true,category:'restaurant',city:'Ottumwa',state:'IA',phone:''};
 it('adds verified public directory location to title and metadata without guessing',()=>{
  expect(storePublicSearchText('Christian’s Ice Cream','Serving Blue Bunny',directory)).toEqual({
   title:'Christian’s Ice Cream in Ottumwa, Iowa | Beezio',description:'Listed in Ottumwa, Iowa. Serving Blue Bunny',locality:'Ottumwa, Iowa',bio:'Serving Blue Bunny',
  });
 });
 it('does not infer or expose disabled, invalid or private location',()=>{
  for(const value of [{...directory,enabled:false},{...directory,state:'ZZ'},undefined])
   expect(storePublicSearchText('Store','Bio',value)).toMatchObject({title:'Store | Beezio',description:'Bio',locality:''});
 });
});
