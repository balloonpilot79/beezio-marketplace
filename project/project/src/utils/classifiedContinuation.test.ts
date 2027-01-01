import { expect, it } from 'vitest';
import { classifiedListingContinuation, classifiedListingEntry } from './classifiedContinuation';
import { publicSharePath, signupContinuationPath, signupFromBusinessLogin, verifiedSignupReturn } from './shareAndEarnLinks';

it('preserves only known listing form hints, not authorization or publication', () => {
  const path = classifiedListingEntry('vehicle', {city:'West Des Moines', state:'Iowa', zip:'50266'}, 'trucks');
  expect(path).toBe('/business/listings?kind=vehicle&category=trucks&state=IA&city=West+Des+Moines&zip=50266');
  expect(classifiedListingContinuation(path)).toBe(path);
  expect(signupContinuationPath(path)).toBe(path);
  expect(new URL(signupFromBusinessLogin(path),'https://beezio.co').searchParams.get('next')).toBe(path);
  expect(verifiedSignupReturn(path,'seller')).toBe(path);
  expect(verifiedSignupReturn(path,'buyer')).toBeNull();
  expect(verifiedSignupReturn(path,'admin')).toBeNull();
  expect(publicSharePath(path)).toBeNull();
  expect(classifiedListingContinuation('/business/listings?kind=property')).toBe('/business/listings?kind=property');
});
it.each([
  '//beezio.co/business/listings?kind=vehicle','https://beezio.co/business/listings?kind=vehicle',
  '/business/listings/?kind=vehicle','/business/listings?kind=vehicle&kind=property',
  '/business/listings?kind=vehicle&category=rentals','/business/listings?kind=property&owner_id=other',
  '/business/listings?kind=property&listing_id=other','/business/listings?kind=vehicle&status=approved',
  '/business/listings?kind=vehicle&city=Ottumwa','/business/listings?kind=vehicle&state=XX',
  '/business/listings?kind=vehicle&state=IA&city=%2Fadmin','/business/listings?kind=vehicle&state=IA&zip=52501',
  '/business/listings?kind=vehicle&state=IA&city=Ottumwa&zip=abcde','/business/listings?kind=vehicle#admin',
])('rejects invalid or privileged target %s', path => {
  expect(classifiedListingContinuation(path)).toBeNull();
  expect(signupContinuationPath(path)).toBeNull();
});
