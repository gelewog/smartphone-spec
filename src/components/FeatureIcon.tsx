'use client';

import { getLucideIcon } from '@/lib/feature-icons';
import * as LucideIcons from 'lucide-react';
import React from 'react';

export default function FeatureIcon({
  name,
  size = 16,
}: {
  name: string;
  size?: number;
}) {
  const iconName = getLucideIcon(name);
  // Cari komponen ikon dari namespace lucide-react
  const IconComponent = (LucideIcons as unknown as Record<string, React.ComponentType<{ size?: number; className?: string }>>)[iconName];

  return (
    <span className="inline-flex items-center justify-center">
      {IconComponent ? (
        <IconComponent size={size} />
      ) : (
        <span className="inline-block h-4 w-4 rounded-full bg-gray-300" title={name} />
      )}
    </span>
  );
}
