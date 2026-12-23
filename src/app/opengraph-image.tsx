import { ImageResponse } from 'next/og';

export const alt = 'SmartSpec — Spesifikasi dan Perbandingan Smartphone';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '72px 86px',
          background: '#09111c',
          color: '#f4f8fc',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', color: '#61d6c5', fontSize: 28, fontWeight: 700 }}>
          SMARTSPEC
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 66, fontWeight: 800, letterSpacing: -2 }}>
          Spesifikasi yang bisa dibandingkan.
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 30, color: '#a9b8c8' }}>
          Database smartphone terstruktur untuk riset dan keputusan yang lebih baik.
        </div>
        <div style={{ display: 'flex', marginTop: 52, fontSize: 24, color: '#61d6c5' }}>
          smartspec.id
        </div>
      </div>
    ),
    { ...size },
  );
}
