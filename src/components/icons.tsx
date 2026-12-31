import type { SVGProps } from 'react';

/**
 * Set ikon SmartSpec — SVG inline, stroke-based, 24×24 viewBox.
 *
 * Kenapa hand-rolled, bukan library (lucide-react dsb.)?
 * - package.json sengaja minimalis (prisma/next/react saja);
 * - pola SVG inline sudah jadi konvensi kodebase (logo, search, heart);
 * - komponen ini aman dipakai di Server Component (tanpa state/effect).
 *
 * Konvensi: semua ikon menerima `size` (default 16) dan mewarisi
 * `currentColor`, jadi warna dikendalikan CSS — bukan prop.
 * Selalu render dengan `aria-hidden="true"`; label aksesibilitas
 * tetap ditangani teks di sekitarnya (lihat DESIGN.md §a11y).
 */

type IconProps = Omit<SVGProps<SVGSVGElement>, 'width' | 'height' | 'viewBox' | 'strokeWidth'> & {
  /** Ukuran dalam px — lebar & tinggi sekaligus. */
  size?: number;
  /** Ketebalan garis (default 2; HeartIcon pakai 1.8). */
  strokeWidth?: number;
};

export type { IconProps };

function base({
  size = 16,
  strokeWidth = 2,
  ...rest
}: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...rest,
  };
}

/* ----------------------------- kategori spec ----------------------------- */

export function DisplayIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M8 20.5h8M12 17v3.5" />
    </svg>
  );
}

export function PlatformIcon(p: IconProps) {
  // Chip/CPU: kotak + kaki pin + die tengah
  return (
    <svg {...base(p)}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="10" y="10" width="4" height="4" />
      <path d="M9 2.5v3.5M15 2.5v3.5M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5" />
    </svg>
  );
}

export function MemoryIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2Z" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M8 8v4M12 8v4M16 8v4" />
    </svg>
  );
}

export function CameraIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6a1 1 0 0 0 .83-.45L9 4h6l1.07 1.55a1 1 0 0 0 .83.45h1.6A2.5 2.5 0 0 1 21 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5Z" />
      <circle cx="12" cy="12.5" r="3.5" />
    </svg>
  );
}

export function BatteryIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="2.5" y="8" width="16" height="8" rx="2" />
      <path d="M21.5 11v2" />
      <path d="m10.5 9.5-2 2.5h3l-2 2.5" />
    </svg>
  );
}

export function CommsIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 19.5h.01" />
      <path d="M8.5 16a5 5 0 0 1 7 0" />
      <path d="M5.5 12.5a9.2 9.2 0 0 1 13 0" />
      <path d="M2.5 9a13.4 13.4 0 0 1 19 0" />
    </svg>
  );
}

export function BodyIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M10.5 5h3" />
    </svg>
  );
}

/* -------------------------------- baris spec -------------------------------- */

export function ChipIcon(p: IconProps) {
  // Processor/CPU: die kecil dengan pin di setiap sisi.
  return (
    <svg {...base(p)}>
      <rect x="8" y="8" width="8" height="8" rx="1" />
      <path d="M8 2.5v2M16 2.5v2M8 19.5v2M16 19.5v2M2.5 8H4M20 8h-3.5M2.5 16H4M20 16h-3.5" />
    </svg>
  );
}

export function RamIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2Z" />
      <path d="M8 8v4M12 8v4M16 8v4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export function StorageIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M3 3v18h18V3H3Z" />
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </svg>
  );
}

export function CameraRearIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

export function CameraFrontIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="5" />
      <path d="M7 12h10" />
    </svg>
  );
}

export function ChargingIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}

export function WifiIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M5 12.5a9.2 9.2 0 0 1 14 0M10.5 9.5H12l2 2.5h-3.5z" />
      <path d="M12 19.5h.01" />
    </svg>
  );
}

export function BluetoothIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M9 18V6l6 3-6 3z" />
      <circle cx="5.5" cy="12" r="1" />
    </svg>
  );
}

export function UsbIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M4 7h16v10H4z" />
      <path d="M8 7v10M16 7v10" />
    </svg>
  );
}

export function NfcIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5c4.7 0 8.5 3.8 8.5 8.5S16.7 20.5 12 20.5 3.5 16.7 3.5 12 7.3 3.5 12 3.5" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function NetworkIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}

export function SimIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <rect x="6" y="6" width="12" height="12" rx="1" />
      <path d="M9 9h6M12 12v3" />
    </svg>
  );
}

export function WaterIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M3 12a9 9 0 0 1 9 9 9 9 0 0 1 9-9" />
      <path d="M5 12s4 2 7 2 7-2 7-2" />
    </svg>
  );
}

export function SizeIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M2 12h20M12 2v20" />
    </svg>
  );
}

export function ResolutionIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <rect x="4" y="4" width="16" height="12" rx="1" />
      <path d="M8 8h8M8 12h8" />
    </svg>
  );
}

export function RefreshIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <circle cx="12" cy="16" r="4" />
    </svg>
  );
}

export function ProtectionIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}

export function OsIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M3 12h18M12 3v18" />
    </svg>
  );
}

export function DimensionIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M3 12h18M12 3v18" />
    </svg>
  );
}

export function WeightIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}

export function MaterialIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 12h8M12 8v8" />
    </svg>
  );
}

export function ColorIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 7v10M7 12h10" />
    </svg>
  );
}

export function TypeIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M3 12h18M12 3v18" />
    </svg>
  );
}

/* peta label baris → ikon. Dipakai halaman detail & katalog. */
export const SPEC_ROW_ICONS: Record<string, ComponentType<IconProps>> = {
  Ukuran: SizeIcon,
  Tipe: TypeIcon,
  Resolusi: ResolutionIcon,
  'Refresh rate': RefreshIcon,
  Proteksi: ProtectionIcon,
  Chipset: ChipIcon,
  CPU: ChipIcon,
  GPU: ChipIcon,
  OS: OsIcon,
  RAM: RamIcon,
  Storage: StorageIcon,
  Ekspansi: SimIcon,
  Belakang: CameraRearIcon,
  'Detail belakang': CameraRearIcon,
  Depan: CameraFrontIcon,
  Video: CameraIcon,
  Kapasitas: BatteryIcon,
  Pengisian: ChargingIcon,
  'Wi-Fi': WifiIcon,
  Bluetooth: BluetoothIcon,
  USB: UsbIcon,
  NFC: NfcIcon,
  '5G': NetworkIcon,
  SIM: SimIcon,
  'Ketahanan air': WaterIcon,
  Dimensi: DimensionIcon,
  Berat: WeightIcon,
  Material: MaterialIcon,
  Warna: ColorIcon,
};

/* ------------------------------ fitur datasheet ------------------------------ */

export function AudioJackIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3v6" />
      <circle cx="12" cy="11" r="2" />
      <path d="M8 21v-4a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function PhoneIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M6 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3A1.5 1.5 0 0 1 18.5 20C10 20 4 14 4 5.5A1.5 1.5 0 0 1 5.5 4Z" />
    </svg>
  );
}

export function VibrationIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <rect x="8" y="4" width="8" height="16" rx="1.5" />
      <path d="M4.5 8v8M19.5 8v8" />
    </svg>
  );
}

export function SpeakerIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M4 9.5h3l4-3.5v12l-4-3.5H4Z" />
      <path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}

export function RadioIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9" />
      <path d="M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15" />
    </svg>
  );
}

export function GpsIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="6" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
      <circle cx="12" cy="12" r="1.5" />
    </svg>
  );
}

export function CompassIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5Z" />
    </svg>
  );
}

export function AccelerometerIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function FingerprintIcon(p: IconProps) {
  return (
    <svg {...base(p)} strokeWidth={1.8}>
      <path d="M12 4a8 8 0 0 1 8 8" />
      <path d="M4 12a8 8 0 0 1 8-8" />
      <path d="M8 12a4 4 0 0 1 8 0v3" />
      <path d="M12 12v6" />
      <path d="M6.5 16.5A8 8 0 0 1 6 13" />
    </svg>
  );
}

/** Ikon per fitur datasheet phonedb.net (kunci = nama fitur huruf kecil, "_" pemisah). */
export const FEATURE_ICONS: Record<string, ComponentType<IconProps>> = {
  android: PlatformIcon,
  audio_jack: AudioJackIcon,
  gsm: CommsIcon,
  gprs: CommsIcon,
  edge: CommsIcon,
  umts: CommsIcon,
  hspa: CommsIcon,
  hspa_plus: CommsIcon,
  lte: CommsIcon,
  'lte-a': CommsIcon,
  phone: PhoneIcon,
  vibration: VibrationIcon,
  speakerphone: SpeakerIcon,
  dual_sim: SimIcon,
  memory_card: StorageIcon,
  usb_otg: UsbIcon,
  usb_c: UsbIcon,
  bluetooth: BluetoothIcon,
  wlan: WifiIcon,
  fm: RadioIcon,
  gps: GpsIcon,
  glonass: GpsIcon,
  bds: GpsIcon,
  compass: CompassIcon,
  acc: AccelerometerIcon,
  fingerprint: FingerprintIcon,
  nfc: NfcIcon,
};

/* -------------------------------- navigasi -------------------------------- */

export function CatalogIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function CompareIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H9" />
      <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M12 2.5v19" />
    </svg>
  );
}

export function BrandIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M3 9.5 4.7 4a1 1 0 0 1 .96-.7h12.68a1 1 0 0 1 .96.7L21 9.5" />
      <path d="M3 9.5a2.6 2.6 0 0 0 5.2 0 2.6 2.6 0 0 0 5.2 0 2.6 2.6 0 0 0 5.2 0" />
      <path d="M4.5 11.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-7.5M9.5 20v-5h5v5" />
    </svg>
  );
}

export function HeartIcon(p: IconProps) {
  return (
    <svg {...base({ strokeWidth: 1.8, ...p })}>
      <path d="M12 20.5S3.5 14.9 3.5 9.2A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.6c0 5.7-8.5 11.3-8.5 11.3Z" />
    </svg>
  );
}

export function GuideIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2.5H6.5A2.5 2.5 0 0 0 4 5v14.5Z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
      <path d="M9 7h7" />
    </svg>
  );
}

export function InfoIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5M12 7.5h.01" />
    </svg>
  );
}

/* --------------------------------- aksi ---------------------------------- */

export function DownloadIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}

export function PlusIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function CloseIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function ChevronRightIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function SearchIcon(p: IconProps) {
  return (
    <svg {...base(p)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/* ------------------------------ pemetaan map ------------------------------ */

import type { ComponentType } from 'react';
import type { SpecCategoryKey } from '@/lib/specs';

/** Ikon per kategori spesifikasi — dipakai halaman detail & /banding. */
export const SPEC_CATEGORY_ICONS: Record<
  SpecCategoryKey | 'Ringkasan',
  ComponentType<IconProps>
> = {
  Display: DisplayIcon,
  Platform: PlatformIcon,
  Memory: MemoryIcon,
  Camera: CameraIcon,
  Battery: BatteryIcon,
  Comms: CommsIcon,
  Body: BodyIcon,
  Ringkasan: InfoIcon,
};
