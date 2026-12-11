import { describe, expect, it } from 'vitest';
import { inferPlanning, listingSearch, planKind, planTemplates, matchVendor, vendorKind } from './localPlanning';

describe('local planning search',()=>{
  it('puts the requested service before nearby complementary businesses',()=>{
    const {plan,primary,related}=inferPlanning('Prom dresses');
    expect({plan,primary}).toEqual({plan:'prom',primary:'dresses'});
    expect(related).toEqual(expect.arrayContaining(['alterations','flowers','photos']));
    expect(related).not.toContain('dresses');
    expect(inferPlanning('prom dress').primary).toBe('dresses');
  });
  it('understands venues and birthdays, without treating ordinary car searches as events',()=>{
    expect(inferPlanning('outdoor wedding venues')).toMatchObject({plan:'wedding',primary:'venue'});
    expect(inferPlanning('Birthday cake')).toMatchObject({plan:'birthday',primary:'cakes'});
    expect(inferPlanning('local car detailing')).toMatchObject({plan:undefined,primary:'repair'});
    expect(inferPlanning('used Ford')).toMatchObject({plan:undefined,primary:undefined});
    expect(planTemplates.wedding.tasks).toContain('Compare vendor quotes');
  });
  it('routes generic property and vehicle shopping into separate inventory',()=>{
    expect(listingSearch('homes for sale')).toBe('/real-estate');
    expect(listingSearch('used trucks')).toBe('/vehicles');
    expect(listingSearch('car repair')).toBeUndefined();
    expect(listingSearch('wedding venues')).toBeUndefined();
  });
  it('does not label every retail or restaurant listing a specialty',()=>{
    expect(matchVendor("Elena's Bridal and Formalwear",'dresses')).toBe(true);
    expect(matchVendor('Main Street Retail Stores','dresses')).toBe(false);
    expect(matchVendor('Joe’s Pizza Restaurant','catering')).toBe(false);
    expect(vendorKind('__proto__')).toBeUndefined();
    expect(planKind('toString')).toBeUndefined();
  });
});
