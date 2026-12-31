import { describe, expect, it } from 'vitest';
import {
  isValidMarketListing,
  medianMarketPrice,
  resolvePublicPrice,
} from '../src/lib/market-price';

const base = {
  title: 'Samsung Galaxy A55 5G 8/256GB Garansi Resmi',
  source: 'Tokopedia',
  priceIdr: 5_000_000,
  url: 'https://www.tokopedia.com/shop/samsung-galaxy-a55',
};

describe('market price validation and aggregation', () => {
  it('accepts relevant Indonesian IDR product listings', () => {
    expect(isValidMarketListing(base, 'Samsung Galaxy A55 5G')).toBe(true);
  });

  it('rejects accessory, wrong model, and non-market URLs', () => {
    expect(isValidMarketListing({ ...base, title: 'Case Samsung Galaxy A55' }, 'Samsung Galaxy A55')).toBe(false);
    expect(isValidMarketListing({ ...base, title: 'Samsung Galaxy S25' }, 'Samsung Galaxy A55')).toBe(false);
    expect(isValidMarketListing({ ...base, url: 'javascript:alert(1)' }, 'Samsung Galaxy A55')).toBe(false);
  });

  it('computes median after filtering invalid prices', () => {
    expect(medianMarketPrice([1_000_000, 2_000_000, 3_000_000, 4_000_000])).toBe(2_500_000);
    expect(medianMarketPrice([1_000_000, 0, -5, Number.NaN])).toBe(1_000_000);
    expect(medianMarketPrice([0, -1])).toBeNull();
  });

  it('manual price wins over marketplace estimate', () => {
    expect(resolvePublicPrice({
      priceIdr: 4_500_000,
      priceMaxIdr: null,
      priceUpdatedAt: new Date('2026-12-30'),
      priceSource: 'manual',
      marketPriceIdr: 5_000_000,
      marketPriceUpdatedAt: new Date('2026-12-31'),
    })).toMatchObject({ amount: 4_500_000, source: 'manual' });
  });

  it('uses only fresh market estimate when manual price is absent or stale', () => {
    expect(resolvePublicPrice({
      priceIdr: null, priceSource: null, priceUpdatedAt: null,
      marketPriceIdr: 5_000_000, marketPriceUpdatedAt: new Date('2026-12-30'),
    }, new Date('2026-12-31'))).toMatchObject({ amount: 5_000_000, source: 'market' });
    expect(resolvePublicPrice({
      priceIdr: 4_500_000, priceSource: 'manual', priceUpdatedAt: new Date('2026-10-01'),
      marketPriceIdr: 5_000_000, marketPriceUpdatedAt: new Date('2026-12-30'),
    }, new Date('2026-12-31'))).toMatchObject({ amount: 5_000_000, source: 'market' });
  });
});
