import { Device, Brand } from '@prisma/client';
import { formatStorage } from './utils';
export type DeviceWithBrand = Device & { brand: Brand };

export type SpecCategoryKey =
  | 'Display'
  | 'Platform'
  | 'Memory'
  | 'Camera'
  | 'Battery'
  | 'Comms'
  | 'Body';

export interface SpecRow {
  label: string;
  value: string;
}

export interface SpecCategory {
  key: SpecCategoryKey;
  title: string;
  rows: SpecRow[];
}

function row(label: string, value: string | number | boolean | null | undefined): SpecRow {
  if (value === null || value === undefined || value === '') return { label, value: '—' };
  if (typeof value === 'boolean') return { label, value: value ? 'Ya' : 'Tidak' };
  return { label, value: String(value) };
}

export function buildSpecCategories(d: DeviceWithBrand): SpecCategory[] {
  const storageStr = formatStorage(d.storage);

  return [
    {
      key: 'Display',
      title: 'Layar',
      rows: [
        row('Ukuran', d.displaySize ? `${d.displaySize}"` : null),
        row('Tipe', d.displayType),
        row('Resolusi', d.displayResolution),
        row('Refresh rate', d.displayRefreshRate ? `${d.displayRefreshRate} Hz` : null),
        row('Proteksi', d.displayProtection),
      ],
    },
    {
      key: 'Platform',
      title: 'Platform',
      rows: [
        row('Chipset', d.chipset),
        row('CPU', d.cpu),
        row('GPU', d.gpu),
        row('OS', d.os),
      ],
    },
    {
      key: 'Memory',
      title: 'Memori',
      rows: [
        row('RAM', d.ram ? `${d.ram} GB` : null),
        row('Storage', storageStr),
        row('Ekspansi', d.cardSlot),
      ],
    },
    {
      key: 'Camera',
      title: 'Kamera',
      rows: [
        row('Belakang', d.rearCamera),
        row('Detail belakang', d.rearCameraSpec),
        row('Depan', d.frontCamera),
        row('Video', d.video),
      ],
    },
    {
      key: 'Battery',
      title: 'Baterai',
      rows: [
        row('Kapasitas', d.batteryCapacity ? `${d.batteryCapacity} mAh` : null),
        row('Pengisian', d.charging),
      ],
    },
    {
      key: 'Comms',
      title: 'Konektivitas',
      rows: [
        row('Wi-Fi', d.wifi),
        row('Bluetooth', d.bluetooth),
        row('USB', d.usb),
        row('NFC', d.nfc),
        row('5G', d.has5g),
        row('SIM', d.sim),
        row('Ketahanan air', d.waterResistance),
      ],
    },
    {
      key: 'Body',
      title: 'Bodi',
      rows: [
        row('Dimensi', d.dimensions),
        row('Berat', d.weight ? `${d.weight} g` : null),
        row('Material', d.build),
        row('Warna', d.colors),
      ],
    },
  ];
}
