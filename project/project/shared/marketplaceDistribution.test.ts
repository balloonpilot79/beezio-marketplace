import { describe, expect, it } from 'vitest';
import { allowsProductDistribution, readProductDistributionScope } from './marketplaceDistribution';
const daytona = { city: 'Daytona Beach', state: 'FL', zip: '32114' };
const orlando = { city: 'Orlando', state: 'FL' };
const ottumwa = { city: 'Ottumwa', state: 'IA' };
describe('seller-selected product reach', () => {
  it('keeps legacy coverage when no selection exists', () => {
    expect(allowsProductDistribution(null, null, null, 'nationwide')).toBe(true);
  });
  it('limits a local listing to its actual town', () => {
    expect(allowsProductDistribution('local', daytona, { city: ' daytona beach ', state: 'fl' }, 'local')).toBe(true);
    expect(allowsProductDistribution('local', daytona, orlando, 'local')).toBe(false);
    expect(allowsProductDistribution('local', daytona, daytona, 'state')).toBe(false);
    expect(allowsProductDistribution('local', daytona, daytona, 'nationwide')).toBe(false);
  });
  it('allows statewide goods in the same state without calling them local elsewhere', () => {
    expect(allowsProductDistribution('state', daytona, daytona, 'local')).toBe(true);
    expect(allowsProductDistribution('state', daytona, orlando, 'state')).toBe(true);
    expect(allowsProductDistribution('state', daytona, orlando, 'local')).toBe(false);
    expect(allowsProductDistribution('state', daytona, ottumwa, 'state')).toBe(false);
    expect(allowsProductDistribution('state', daytona, orlando, 'nationwide')).toBe(false);
  });
  it('shows nationwide goods in the full marketplace without a fake local anchor', () => {
    expect(allowsProductDistribution('nationwide', null, null, 'nationwide')).toBe(true);
    expect(allowsProductDistribution('nationwide', null, ottumwa, 'local')).toBe(false);
  });
  it('never widens pickup-only products', () => {
    expect(allowsProductDistribution('nationwide', daytona, orlando, 'state', true)).toBe(false);
    expect(allowsProductDistribution(null, daytona, orlando, 'nationwide', true)).toBe(false);
  });
  it('rejects invalid settings or missing regions', () => {
    expect(readProductDistributionScope('maybe')).toBe(null);
    expect(allowsProductDistribution('maybe', daytona, daytona, 'local')).toBe(false);
    expect(allowsProductDistribution('state', null, orlando, 'state')).toBe(false);
    expect(allowsProductDistribution('local', daytona, null, 'local')).toBe(false);
  });
});
