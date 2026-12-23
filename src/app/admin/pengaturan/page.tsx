import AdminGate from '../AdminGate';
import styles from '../admin.module.css';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Pengaturan' };

export default async function SettingsPage() {
  return (
    <AdminGate>
      <div className={styles.page}>
        <div className={styles.pageHead}>
          <div>
            <h1 className={styles.pageTitle}>Pengaturan</h1>
            <p className={styles.pageSub}>
              Konfigurasi lingkungan dan status sistem Admin CMS.
            </p>
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Status sistem</h2>
          </div>
          <div className={styles.settingList}>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>Autentikasi admin</p>
                <p className={styles.settingDesc}>
                  Kata sandi diatur lewat variabel lingkungan
                  <code> ADMIN_PASSWORD</code>, sesi berlaku 8 jam dengan cookie
                  httpOnly bertanda tangan HMAC.
                </p>
              </div>
              <span className="badge badgeSuccess">Aktif</span>
            </div>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>Database</p>
                <p className={styles.settingDesc}>
                  PostgreSQL via Prisma. Skema dikelola dengan
                  <code> prisma db push</code> dan data awal lewat
                  <code> npm run db:seed</code>.
                </p>
              </div>
              <span className="badge badgeSuccess">Terhubung</span>
            </div>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>Unggah gambar</p>
                <p className={styles.settingDesc}>
                  Maksimum 10MB per berkas. Format yang didukung: JPG, PNG,
                  WebP, GIF. Disimpan di <code>public/uploads</code>.
                </p>
              </div>
              <span className="badge badgeInfo">Aktif</span>
            </div>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>PWA &amp; tema</p>
                <p className={styles.settingDesc}>
                  Service worker aktif dengan strategi cache offline; tema
                  terang/gelap mengikuti preferensi sistem pengunjung.
                </p>
              </div>
              <span className="badge badgeInfo">Aktif</span>
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Tautan cepat</h2>
          </div>
          <div className={styles.settingList}>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>Lihat katalog publik</p>
                <p className={styles.settingDesc}>
                  Periksa bagaimana data perangkat tampil di situs utama.
                </p>
              </div>
              <a href="/katalog" className={styles.btnGhost}>
                Buka /katalog
              </a>
            </div>
            <div className={styles.settingRow}>
              <div>
                <p className={styles.settingName}>Halaman perbandingan</p>
                <p className={styles.settingDesc}>
                  Verifikasi perbandingan hingga 3 perangkat berdampingan.
                </p>
              </div>
              <a href="/banding" className={styles.btnGhost}>
                Buka /banding
              </a>
            </div>
          </div>
        </div>
      </div>
    </AdminGate>
  );
}
