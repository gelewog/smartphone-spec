import { ImageResponse } from 'next/og';
import { deviceModelName } from '@/lib/device-name';
import { prisma } from '@/lib/prisma';

/**
 * OG image per perangkat.
 *
 * Versi sebelumnya hanya ada satu gambar generik di root, sehingga setiap
 * device membagikan kartu yang sama saat di-share — nama perangkat dan
 * spesifikasinya tidak pernah muncul. Route ini mengikuti konvensi Next
 * (`opengraph-image.tsx` di dalam segmen dinamis), jadi otomatis menang atas
 * gambar root untuk `/perangkat/[slug]`.
 */

export const alt = 'Spesifikasi smartphone di SmartSpec';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Batas atas agar teks tidak meluber keluar kanvas 1200px. */
const MAX_MODEL_CHARS = 42;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Tiga angka yang paling sering dicari orang, diambil dari spec nyata. */
function buildHighlights(device: {
  displaySize: number | null;
  ram: number | null;
  storage: number | null;
  batteryCapacity: number | null;
}): string[] {
  const items: string[] = [];
  if (device.displaySize != null) items.push(`${device.displaySize}"`);
  if (device.ram != null) items.push(`${device.ram} GB RAM`);
  if (device.storage != null) items.push(`${device.storage} GB`);
  if (device.batteryCapacity != null) items.push(`${device.batteryCapacity} mAh`);
  return items.slice(0, 3);
}

export default async function DeviceOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const device = await prisma.device.findUnique({
    where: { slug },
    select: {
      model: true,
      year: true,
      canonicalName: true,
      displaySize: true,
      ram: true,
      storage: true,
      batteryCapacity: true,
      brand: { select: { name: true } },
    },
  });

  // Device arsip/draft dan slug tak dikenal tetap harus menghasilkan gambar —
  // crawler yang meminta OG image tidak boleh mendapat 500.
  const brandName = device?.brand.name ?? 'SmartSpec';
  const modelName = device
    ? truncate(
        deviceModelName({
          brandName: device.brand.name,
          model: device.model,
          canonicalName: device.canonicalName,
        }),
        MAX_MODEL_CHARS,
      )
    : 'Spesifikasi smartphone';
  const highlights = device ? buildHighlights(device) : [];
  const yearLabel = device?.year ? String(device.year) : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 80px',
          background: '#09111c',
          color: '#f4f8fc',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', color: '#61d6c5', fontSize: 28, fontWeight: 700 }}>
            SMARTSPEC
          </div>
          <div style={{ display: 'flex', color: '#3d4d5f', fontSize: 28 }}>|</div>
          <div style={{ display: 'flex', color: '#a9b8c8', fontSize: 28 }}>Spesifikasi</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', color: '#61d6c5', fontSize: 34, fontWeight: 600 }}>
            {brandName}
          </div>
          <div
            style={{
              display: 'flex',
              marginTop: 12,
              fontSize: 76,
              fontWeight: 800,
              letterSpacing: -2,
              lineHeight: 1.1,
            }}
          >
            {modelName}
          </div>
          {yearLabel ? (
            <div style={{ display: 'flex', marginTop: 16, fontSize: 28, color: '#a9b8c8' }}>
              {`Dirilis ${yearLabel}`}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {highlights.length > 0 ? (
            highlights.map((item) => (
              <div
                key={item}
                style={{
                  display: 'flex',
                  padding: '14px 26px',
                  borderRadius: 999,
                  border: '2px solid #24384d',
                  background: '#0f1c2b',
                  fontSize: 30,
                  fontWeight: 600,
                }}
              >
                {item}
              </div>
            ))
          ) : (
            <div style={{ display: 'flex', fontSize: 30, color: '#a9b8c8' }}>
              Spesifikasi lengkap dan perbandingan
            </div>
          )}
        </div>
      </div>
    ),
    { ...size },
  );
}
