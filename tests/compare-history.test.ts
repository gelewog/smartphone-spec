import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('../src/lib/prisma', () => ({ prisma: { device: { findMany } } }));
import { getComparisonBySlug } from '../src/lib/compare-data';

describe('comparison slug history', () => {
  beforeEach(() => findMany.mockReset());

  it('resolves old slugs and rejects aliases of the same device', async () => {
    const a = { slug: 'alpha', slugHistory: ['old-alpha'], model: 'Alpha', year: 2025, brand: { name: 'Brand', slug: 'brand' } };
    const b = { slug: 'beta', slugHistory: [], model: 'Beta', year: 2025, brand: { name: 'Brand', slug: 'brand' } };
    findMany.mockResolvedValue([a, b]);
    const result = await getComparisonBySlug('old-alpha-vs-beta');
    expect(result).not.toBeNull();
    expect(result?.isCanonical).toBe(false);
    expect(result?.canonical).not.toContain('old-alpha');
    expect(findMany.mock.calls[0][0].where.OR).toContainEqual({ slugHistory: { hasSome: expect.arrayContaining(['old-alpha']) } });
    expect(await getComparisonBySlug('old-alpha-vs-alpha')).toBeNull();
  });
});
