import type { DeviceStatus } from '@/lib/utils';

export type { DeviceStatus };

// Returns a CSS-module class key used on the .badge element.
export function statusBadgeClass(status: string): 'released' | 'upcoming' | 'discontinued' {
  switch (status) {
    case 'upcoming':
      return 'upcoming';
    case 'discontinued':
      return 'discontinued';
    default:
      return 'released';
  }
}