import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Mock modul mapping ikon: perilaku default tetap delegasi ke implementasi asli,
// sehingga tiap test bisa override hasilnya bila perlu.
vi.mock('@/lib/feature-icons', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('@/lib/feature-icons');
  return { ...actual, getLucideIcon: vi.fn(actual.getLucideIcon) };
});

import FeatureIcon from '@/components/FeatureIcon';
import { getLucideIcon } from '@/lib/feature-icons';

const mockGetLucideIcon = vi.mocked(getLucideIcon);

const render = (name: string, size?: number) =>
  renderToStaticMarkup(
    React.createElement(FeatureIcon, size === undefined ? { name } : { name, size }),
  );

describe('FeatureIcon (komponen)', () => {
  beforeEach(() => {
    mockGetLucideIcon.mockClear();
  });

  it('nama dikenal → ikon lucide dirender sebagai <svg>', () => {
    const html = render('bluetooth');
    expect(mockGetLucideIcon).toHaveBeenCalledWith('bluetooth');
    expect(html).toContain('<svg');
  });

  it('prop size diteruskan ke ikon (width/height svg)', () => {
    const html = render('wifi', 24);
    expect(html).toContain('<svg');
    expect(html).toContain('width="24"');
    expect(html).toContain('height="24"');
  });

  it('nama ikon tidak ada di lucide-react → fallback lingkaran abu-abu dengan title', () => {
    mockGetLucideIcon.mockReturnValueOnce('BukanIkonAbsolut123');
    const html = render('fitur_aneh');
    expect(html).toContain('bg-gray-300');
    expect(html).toContain('title="fitur_aneh"');
    expect(html).not.toContain('<svg');
  });

  it('fallback tetap dibungkus span inline-flex', () => {
    mockGetLucideIcon.mockReturnValueOnce('BukanIkonAbsolut123');
    const html = render('fitur_aneh');
    expect(html).toContain('inline-flex');
  });
});
