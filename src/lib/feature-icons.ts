/** Mapping nama fitur ke ikon lucide-react. */

export type FeatureIconName =
  | 'Android'
  | 'Headphones'
  | 'Signal'
  | 'Phone'
  | 'Vibrate'
  | 'Speaker'
  | 'Smartphone'
  | 'SdCard'
  | 'Usb'
  | 'Bluetooth'
  | 'Wifi'
  | 'Radio'
  | 'MapPin'
  | 'Camera'
  | 'Compass'
  | 'Activity'
  | 'Fingerprint'
  | string; // fallback

/** Nama fitur phonedb.net → ikon lucide */
const FEATURE_TO_LUCIDE: Record<string, FeatureIconName> = {
  // Platform
  'android': 'Android',

  // Audio
  'audio_jack': 'Headphones',

  // Cellular Bands (semua pakai ikon Signal)
  'gsm': 'Signal',
  'gprs': 'Signal',
  'edge': 'Signal',
  'umts': 'Signal',
  'hspa': 'Signal',
  'hspa_plus': 'Signal',
  'lte': 'Signal',
  'lte-a': 'Signal',

  // Phone Services
  'phone': 'Phone',
  'vibration': 'Vibrate',
  'speakerphone': 'Speaker',

  // Network
  'dual_sim': 'Smartphone',

  // Interfaces
  'memory_card': 'SdCard',
  'usb_otg': 'Usb',
  'usb_c': 'Usb',

  // Wireless
  'bluetooth': 'Bluetooth',
  'wlan': 'Wifi',

  // Radio & GPS
  'fm': 'Radio',
  'gps': 'MapPin',
  'glonass': 'MapPin',
  'bds': 'MapPin',

  // Cameras
  'cam': 'Camera',
  'cam_dual': 'Camera',
  'cam2': 'Camera',

  // Sensors
  'compass': 'Compass',
  'acc': 'Activity',
  'fingerprint': 'Fingerprint',
};

/** Daftar set fitur yang dikelompokkan sebagai "sensors" di sidebar */
export const SENSOR_FEATURES = new Set([
  'compass', 'acc', 'fingerprint', 'glonass', 'bds',
]);

/**
 * Ambil nama ikon lucide dari nama fitur phonedb.net.
 * Jika tidak ada mapping, fallback ke `Smartphone`.
 */
export function getLucideIcon(name: string): FeatureIconName {
  const key = name.replace(/\s+/g, '_').toLowerCase();
  return FEATURE_TO_LUCIDE[key] || 'Smartphone';
}
