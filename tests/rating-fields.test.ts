import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');

describe('Device rating fields', () => {
  it('has ratingAvg and ratingCount on Device model', () => {
    const deviceBlock = schema.slice(
      schema.indexOf('model Device {'),
      schema.indexOf('}', schema.indexOf('model Device {') + 1) + 1,
    );
    expect(deviceBlock).toContain('ratingAvg');
    expect(deviceBlock).toContain('ratingCount');
  });

  it('maps rating fields to snake_case DB columns', () => {
    expect(schema).toContain('@map("rating_avg")');
    expect(schema).toContain('@map("rating_count")');
  });
});