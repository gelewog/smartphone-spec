/**
 * Registry facet landing page — `/hp/[facet]`.
 *
 * Prinsip modul ini sama dengan `compare-pair.ts`: seluruh logika seleksi ada di
 * sini sebagai **predikat murni**, bukan tersebar dalam query Prisma. Alasannya
 * bukan gaya penulisan kode, tapi satu hal yang mahal kalau salah:
 *
 *   Ambang yang dipakai halaman dan ambang yang diuji harus SATU definisi.
 *
 * Kalau `match` ditulis sebagai `where` Prisma di halaman dan sebagai predikat
 * terpisah di test, keduanya akan menyimpang cepat atau lambat — halaman
 * mengklaim "RAM 8 GB ke atas" sementara filternya `gte: 6`. Dengan satu
 * predikat, test menguji kode yang benar-benar berjalan.
 *
 * Konsekuensinya: filter dilakukan di memori setelah mengambil device
 * `published`. Untuk 26 device ini gratis. Di atas ~2.000 device, pola ini
 * harus dipindah ke `where` Prisma yang di-*generate* dari predikat yang sama
 * (bukan ditulis ulang) — lihat catatan di ROADMAP §6.2.
 */

import { PRICE_BUCKETS, priceBucketOf, type PriceBucket, type PriceBucketKey } from './price';

/** Field device yang dipakai facet. Sengaja sempit, bukan `Device` penuh. */
export interface FacetDevice {
  slug: string;
  model: string;
  /** Bentuk ringkas nama model (hasil merge scrape). `null` = data lama. */
  canonicalName?: string | null;
  year: number;
  imageUrl: string | null;
  /** Harga retail Rupiah; `null` = belum ada data (kondisi dataset sekarang). */
  priceIdr: number | null;
  ram: number | null;
  storage: number | null;
  batteryCapacity: number | null;
  displaySize: number | null;
  displayRefreshRate: number | null;
  rearCamera: string | null;
  chipset: string | null;
  has5g: boolean;
  nfc: boolean;
  brand: { name: string; slug: string };
}

/** Konteks yang diisi saat render, dipakai untuk jawaban FAQ berbasis data. */
export interface FacetContext {
  /** Jumlah device yang lolos predikat facet ini. */
  count: number;
  /** Jumlah seluruh device published — penyebut untuk kalimat proporsi. */
  totalPublished: number;
  /** Device yang lolos, sudah terurut. */
  devices: FacetDevice[];
}

export interface FacetFaq {
  question: string;
  /** Jawaban dibangun dari data nyata; tidak boleh mengarang angka. */
  answer: (ctx: FacetContext) => string;
}

export interface FacetDef {
  slug: string;
  /** `<title>` halaman. */
  title: string;
  /** `<h1>` — boleh berbeda dari title agar tidak duplikat persis. */
  heading: string;
  /** Meta description. */
  description: string;
  /** Intro editorial asli. Minimal dua paragraf, ditulis manusia. */
  intro: string[];
  /** Kriteria pemilihan — menjawab "kenapa perangkat ini masuk daftar". */
  criteria: string[];
  faq: FacetFaq[];
  /** Predikat seleksi. Satu-satunya sumber kebenaran ambang facet. */
  match: (d: FacetDevice) => boolean;
  /** Urutan tampil; harus deterministik (dipakai juga oleh sitemap). */
  sort: (a: FacetDevice, b: FacetDevice) => number;
  /** Facet lain yang relevan untuk internal linking. */
  related: string[];
}

/**
 * Ambil angka megapiksel pertama dari `rearCamera`.
 *
 * Nilai di dataset tidak seragam — ada `"13.0 MP camera"` (hasil scrape lama)
 * dan `"200 MP (wide) + 8 MP (ultrawide) + 2 MP (macro)"`. Yang pertama adalah
 * kamera utama pada kedua bentuk, jadi angka MP pertama adalah pembanding yang
 * benar. Mengembalikan `null` bila tidak ada angka, bukan 0 — 0 akan lolos
 * ambang ">= 0" dan diam-diam memasukkan perangkat tanpa data kamera.
 */
export function rearCameraMp(rearCamera: string | null): number | null {
  if (!rearCamera) return null;
  const match = rearCamera.match(/(\d+(?:\.\d+)?)\s*MP/i);
  if (!match) return null;
  const mp = Number(match[1]);
  return Number.isFinite(mp) ? mp : null;
}

/** Urutan default: terbaru dulu, lalu nama — deterministik untuk sitemap. */
function byNewest(a: FacetDevice, b: FacetDevice): number {
  if (b.year !== a.year) return b.year - a.year;
  return a.model.localeCompare(b.model, 'id');
}

/**
 * Konten editorial per ember harga.
 *
 * Dipisah dari `PRICE_BUCKETS` karena ambang (angka) dan prosa (kalimat) punya
 * siklus hidup berbeda: ambang tidak boleh berubah tanpa mengubah filter, tapi
 * kalimat boleh disunting kapan saja. Yang dijaga tetap satu: `match` tidak
 * menulis ulang ambang, ia memanggil `priceBucketOf()`.
 *
 * Intro tiap ember sengaja ditulis berbeda — empat halaman dengan paragraf
 * identik adalah duplikasi konten, bukan empat halaman.
 */
const PRICE_FACET_CONTENT: Record<
  PriceBucketKey,
  {
    slug: string;
    title: string;
    heading: string;
    description: string;
    intro: [string, string];
    range: string;
    question: string;
  }
> = {
  lt2: {
    slug: 'harga-di-bawah-2-juta',
    title: 'HP di Bawah 2 Juta Terbaik 2026 — Daftar & Spesifikasi',
    heading: 'HP di bawah 2 juta',
    description:
      'Daftar HP dengan harga retail di bawah Rp 2.000.000 beserta spesifikasi lengkap: chipset, RAM, baterai, dan kamera. Diperbarui dari data perangkat terverifikasi.',
    intro: [
      'Di bawah Rp 2.000.000, setiap ribu rupiah terasa: di rentang ini pabrikan harus memilih antara layar besar, baterai besar, atau chipset yang cukup, dan biasanya satu di antaranya dikorbankan. Yang paling sering dipotong adalah kualitas panel dan kecepatan pengisian — bukan RAM, karena RAM 4 GB sudah murah pada 2025.',
      'Daftar ini menyaring perangkat yang harganya benar-benar tercatat di bawah ambang tersebut, bukan hasil tebakan dari harga peluncuran. Perangkat tanpa data harga tidak dimasukkan sama sekali: menampilkannya di halaman "di bawah 2 juta" berarti mengklaim sesuatu yang datanya belum ada.',
    ],
    range: 'di bawah Rp 2.000.000',
    question: 'Berapa HP yang harganya di bawah 2 juta?',
  },
  '2to4': {
    slug: 'harga-2-4-juta',
    title: 'HP Harga Rp 2–4 Juta Terbaik 2026 — Daftar & Spesifikasi',
    heading: 'HP dengan harga Rp 2–4 juta',
    description:
      'Daftar HP dengan harga retail antara Rp 2.000.000 dan Rp 4.000.000. Spesifikasi lengkap termasuk chipset, RAM, kamera, dan baterai — tanpa tebakan harga.',
    intro: [
      'Rentang Rp 2–4 juta adalah kelas paling ramai di Indonesia, dan justru karena itu paling membingungkan: dua perangkat dengan harga berselisih Rp 300 ribu bisa berbeda jauh dalam hal chipset dan layar. Selisih harga di rentang ini biasanya dipakai untuk satu hal — panel AMOLED, refresh rate tinggi, atau kamera utama yang lebih besar — bukan untuk semuanya sekaligus.',
      'Karena itu daftar ini menampilkan chipset dan kapasitas baterai di setiap kartu. Di rentang ini, chipset yang tepat lebih menentukan pengalaman jangka panjang daripada angka RAM; chipset hemat daya dengan baterai 5.000 mAh sering mengalahkan chipset kencang dengan baterai yang sama.',
    ],
    range: 'antara Rp 2.000.000 dan Rp 4.000.000',
    question: 'Berapa HP yang harganya Rp 2–4 juta?',
  },
  '4to7': {
    slug: 'harga-4-7-juta',
    title: 'HP Harga Rp 4–7 Juta Terbaik 2026 — Daftar & Spesifikasi',
    heading: 'HP dengan harga Rp 4–7 juta',
    description:
      'Daftar HP dengan harga retail antara Rp 4.000.000 dan Rp 7.000.000. Spesifikasi lengkap termasuk chipset, RAM, kamera, dan baterai.',
    intro: [
      'Di atas Rp 4 juta, pembeli berhak menuntut lebih dari sekadar "jalan lancar". Kelas ini sudah menyentuh layar AMOLED 120 Hz, pengisian 67W ke atas, dan kamera utama yang benar-benar memakai sensor besar — fitur yang setahun sebelumnya hanya ada di perangkat dua kali lebih mahal. Yang perlu diwaspadai justru sebaliknya: ada perangkat di rentang ini yang hanya menaikkan harga tanpa menaikkan apa pun.',
      'Halaman ini memisahkan keduanya dengan menampilkan spesifikasi apa adanya. Perhatikan chipset, ukuran layar, dan konfigurasi kamera — bukan nama seri. Perangkat dengan harga Rp 6,9 juta dan perangkat Rp 4,1 juta bisa punya spesifikasi inti yang hampir identik.',
    ],
    range: 'antara Rp 4.000.000 dan Rp 7.000.000',
    question: 'Berapa HP yang harganya Rp 4–7 juta?',
  },
  gt7: {
    slug: 'harga-di-atas-7-juta',
    title: 'HP Harga di Atas 7 Juta Terbaik 2026 — Daftar & Spesifikasi',
    heading: 'HP dengan harga di atas 7 juta',
    description:
      'Daftar HP dengan harga retail di atas Rp 7.000.000 — kelas flagship dan upper mid-range. Spesifikasi lengkap termasuk chipset, layar, kamera, dan baterai.',
    intro: [
      'Di atas Rp 7 juta, harga berhenti menjadi pertanyaan "apakah cukup" dan mulai menjadi pertanyaan "apakah sepadan". Perangkat di kelas ini hampir selalu punya chipset flagship, layar beresolusi tinggi, dan kamera dengan beberapa lensa sekaligus — jadi yang membedakan bukan daftar fiturnya, melainkan seberapa baik semuanya bekerja bersama.',
      'Daftar ini diurutkan dari yang terbaru dan memuat perangkat flagship maupun upper mid-range yang harganya melewati ambang. Harga yang tercatat adalah harga retail resmi saat data masuk, bukan harga pasar terkini; ia bergerak cepat di kelas ini, jadi perlakukan angka di kartu sebagai titik awal, bukan penawaran.',
    ],
    range: 'di atas Rp 7.000.000',
    question: 'Berapa HP yang harganya di atas 7 juta?',
  },
};

/**
 * Empat facet harga, di-*generate* dari `PRICE_BUCKETS`.
 *
 * Satu definisi ember: `match` memanggil `priceBucketOf()` dari `price.ts`,
 * fungsi yang sama yang dipakai filter katalog untuk menandai pilihan aktif.
 * Menulis ulang `price >= 2000000 && price < 4000000` di sini akan membuat
 * halaman "Rp 2–4 juta" dan filter `/katalog?price=2to4` bisa memuat perangkat
 * yang berbeda setelah salah satu ambang diubah.
 *
 * `priceBucketOf` mengembalikan `null` untuk harga `null`/0 — jadi perangkat
 * tanpa harga tidak akan pernah lolos, dan tidak perlu dicek terpisah.
 */
function priceFacet(bucket: PriceBucket): FacetDef {
  const content = PRICE_FACET_CONTENT[bucket.key];

  return {
    slug: content.slug,
    title: content.title,
    heading: content.heading,
    description: content.description,
    intro: [...content.intro],
    criteria: [
      `Harga retail ${content.range} — ambang yang sama dengan filter harga di halaman katalog.`,
      'Harga harus tercatat (bukan nol dan bukan kosong); perangkat tanpa harga tidak masuk daftar.',
      'Status `published` — perangkat arsip dan varian duplikat tidak ikut dihitung.',
    ],
    faq: [
      {
        question: content.question,
        answer: (ctx) =>
          `${ctx.count} dari ${ctx.totalPublished} perangkat published harganya ${content.range}. Perangkat yang belum punya data harga tidak dihitung, jadi angka ini bukan perkiraan.`,
      },
      {
        question: 'Apakah harga di daftar ini harga pasar terkini?',
        answer: () =>
          'Bukan. Yang tercatat adalah harga retail resmi saat data perangkat masuk, dan harga pasar bisa bergerak lebih cepat — terutama menjelang peluncuran seri berikutnya. Gunakan daftar ini untuk menyaring kandidat, lalu periksa harga toko sebelum membeli.',
      },
      {
        question: 'Apakah HP di rentang harga ini punya 5G?',
        answer: (ctx) => {
          const with5g = ctx.devices.filter((d) => d.has5g).length;
          return `Tidak semuanya. Dari ${ctx.count} perangkat di daftar ini, ${with5g} punya 5G. Rentang harga tidak menjamin konektivitas — periksa chipset, RAM, dan baterai di tiap kartu karena perbedaannya bisa lebar di rentang yang sama.`;
        },
      },
    ],
    match: (d) => priceBucketOf(d.priceIdr) === bucket.key,
    sort: (a, b) => (a.priceIdr ?? 0) - (b.priceIdr ?? 0) || byNewest(a, b),
    related: ['ram-8gb', 'storage-256gb', 'kamera-terbaik'],
  };
}

/**
 * Semua facet Fase 2 + facet harga (Task 6).
 *
 * Rencana awal ROADMAP §6.2 memuat `/hp/harga-di-bawah-3-juta` dan sempat
 * **tidak dibangun** karena `Device.priceIdr` masih kosong — halaman harga
 * tanpa data harga hanya bisa diisi tebakan. Sekarang harga terisi (Fase 1),
 * facet harga masuk lagi, tapi ambangnya mengikuti `PRICE_BUCKETS` di
 * `price.ts` — bukan angka 3 juta yang ditulis tangan — supaya ember facet
 * dan filter katalog selalu sama.
 */
export const FACETS: FacetDef[] = [
  {
    slug: '5g',
    title: 'HP 5G Terbaik 2026 — Daftar Lengkap & Spesifikasi',
    heading: 'HP 5G terbaik 2026',
    description:
      'Daftar HP 5G yang beredar di Indonesia beserta spesifikasi lengkap: chipset, RAM, kamera, dan baterai. Diperbarui dari data perangkat terverifikasi.',
    intro: [
      'Jaringan 5G di Indonesia sudah aktif di kota-kota besar, tapi tidak semua HP yang dijual sebagai "5G" benar-benar menawarkan pengalaman yang sepadan. Yang membedakan bukan sekadar label di kotak: modem 5G butuh chipset yang efisien, dan chipset 5G kelas bawah sering kali lebih boros baterai dibanding pendahulu 4G-nya. Karena itu daftar ini tidak hanya menyaring perangkat yang punya modem 5G, tapi menampilkan chipset dan kapasitas baterainya berdampingan supaya Anda bisa menilai sendiri apakah daya tahannya masuk akal.',
      'Halaman ini diperbarui otomatis dari database SmartSpec setiap kali data perangkat berubah. Setiap entri memuat spesifikasi yang bisa dibandingkan langsung — layar, chipset, RAM, kamera, dan baterai — sehingga Anda tidak perlu membuka belasan tab untuk memutuskan. Kalau dua kandidat terasa setara, gunakan tautan perbandingan di tiap kartu untuk melihat keduanya berdampingan.',
    ],
    criteria: [
      'Punya modem 5G — ditandai kolom `has5g` pada data perangkat, bukan klaim pemasaran.',
      'Status publikasi `published`, artinya data sudah melewati audit dan tidak ditandai duplikat.',
      'Spesifikasi chipset dan baterai terisi, supaya perbandingan daya tahan bisa dilakukan.',
    ],
    faq: [
      {
        question: 'Ada berapa HP 5G di SmartSpec saat ini?',
        answer: (ctx) =>
          `Tercatat ${ctx.count} perangkat 5G dari total ${ctx.totalPublished} perangkat published. Jumlah ini bertambah setiap kali data perangkat baru masuk.`,
      },
      {
        question: 'Apakah semua HP 5G di sini sudah mendukung NFC?',
        answer: (ctx) => {
          const withNfc = ctx.devices.filter((d) => d.nfc).length;
          return `${withNfc} dari ${ctx.count} perangkat 5G di daftar ini punya NFC. Sisanya tidak, jadi kalau Anda butuh NFC untuk pembayaran atau akses kartu, periksa kolom konektivitas di halaman detail sebelum membeli.`;
        },
      },
      {
        question: 'Apakah 5G selalu lebih cepat dari 4G di Indonesia?',
        answer: () =>
          'Tidak selalu. Kecepatan 5G bergantung pada ketersediaan menara BTS di lokasi Anda dan pita frekuensi yang dipakai operator. Di area tanpa cakupan 5G, perangkat akan turun ke 4G — dan pada kondisi itu chipset 5G kelas bawah kadang justru lebih lambat daripada chipset 4G sekelasnya.',
      },
    ],
    match: (d) => d.has5g === true,
    sort: byNewest,
    related: ['nfc', 'gaming', 'layar-besar'],
  },
  {
    slug: 'nfc',
    title: 'HP dengan NFC Terbaik — Daftar & Spesifikasi',
    heading: 'HP dengan NFC',
    description:
      'Daftar HP yang punya NFC untuk pembayaran digital, e-money, dan akses kartu. Lengkap dengan spesifikasi dan perbandingan langsung.',
    intro: [
      'NFC sering dianggap fitur pelengkap sampai Anda benar-benar membutuhkannya. Di Indonesia, NFC dipakai untuk pembayaran QR berbasis kartu, tap-in transportasi, dan verifikasi e-KTP — dan cukup banyak HP kelas menengah yang memangkasnya untuk menekan harga. Kalau Anda mengandalkan dompet digital atau kartu e-money, ketiadaan NFC adalah masalah harian, bukan spesifikasi di atas kertas.',
      'Daftar ini menyaring perangkat yang benar-benar punya chip NFC sesuai data perangkat, bukan berdasarkan seri atau generasi. Setiap entri menampilkan spesifikasi lengkap supaya Anda bisa menilai apakah perangkatnya sepadan di luar fitur NFC — karena HP dengan NFC belum tentu punya baterai atau kamera yang Anda inginkan.',
    ],
    criteria: [
      'Kolom `nfc` bernilai benar pada data perangkat — bukan asumsi berdasarkan seri.',
      'Status `published` dan tidak ditandai sebagai varian duplikat.',
      'Spesifikasi inti terisi agar bisa dibandingkan dengan kandidat lain.',
    ],
    faq: [
      {
        question: 'Berapa banyak HP dengan NFC di SmartSpec?',
        answer: (ctx) =>
          `${ctx.count} dari ${ctx.totalPublished} perangkat published punya NFC. Proporsinya belum mayoritas, jadi memfilter berdasarkan fitur ini memang memangkas pilihan secara signifikan.`,
      },
      {
        question: 'Apakah NFC bisa dipakai untuk pembayaran di Indonesia?',
        answer: () =>
          'Bisa, tapi tidak semua layanan. Pembayaran berbasis NFC memerlukan dukungan dari aplikasi penerbit — misalnya dompet digital yang mendukung kartu contactless, atau kartu e-money yang kompatibel. Perangkat yang punya chip NFC tetap butuh aplikasi pendukung; NFC saja tidak cukup.',
      },
      {
        question: 'Apakah semua HP dengan NFC juga punya 5G?',
        answer: (ctx) => {
          const with5g = ctx.devices.filter((d) => d.has5g).length;
          return `Tidak. Dari ${ctx.count} perangkat ber-NFC di daftar ini, ${with5g} di antaranya juga punya 5G. NFC dan 5G adalah dua hal terpisah — banyak HP 4G tetap menyertakan NFC.`;
        },
      },
    ],
    match: (d) => d.nfc === true,
    sort: byNewest,
    related: ['5g', 'storage-256gb', 'layar-besar'],
  },
  {
    slug: 'ram-8gb',
    title: 'HP RAM 8GB Terbaik — Daftar & Spesifikasi',
    heading: 'HP dengan RAM 8 GB',
    description:
      'Daftar HP RAM 8 GB ke atas beserta chipset dan spesifikasi lengkap. Cocok untuk multitasking berat dan gaming.',
    intro: [
      'RAM 8 GB bukan lagi angka mewah, tapi juga belum jadi standar di semua kelas harga. Yang membuatnya penting bukan angka itu sendiri, melainkan apa yang bisa Anda lakukan dengannya: membuka belasan tab browser tanpa reload, berpindah antar aplikasi tanpa kehilangan posisi, dan menjalankan game berat sambil aplikasi pesan tetap hidup di latar belakang. Di HP dengan RAM 6 GB, salah satu dari itu biasanya harus dikorbankan.',
      'Perlu dicatat bahwa RAM besar tidak otomatis berarti HP-nya kencang. Chipset tetap penentu utama, dan RAM 8 GB pada chipset kelas bawah akan terasa lebih lambat daripada RAM 6 GB pada chipset kelas atas. Karena itu daftar ini menampilkan chipset di samping RAM — supaya Anda tidak terjebak memilih berdasarkan satu angka saja.',
    ],
    criteria: [
      'Kapasitas RAM terpasang minimal 8 GB.',
      'Chipset tercatat, agar RAM besar tidak dibaca sebagai jaminan performa.',
      'Status `published` — perangkat arsip dan varian duplikat tidak masuk daftar.',
    ],
    faq: [
      {
        question: 'Berapa HP yang punya RAM 8 GB ke atas?',
        answer: (ctx) =>
          `Ada ${ctx.count} perangkat dengan RAM minimal 8 GB dari ${ctx.totalPublished} perangkat published. Ini termasuk perangkat dengan RAM 12 GB dan 16 GB, karena ambangnya "minimal", bukan "tepat".`,
      },
      {
        question: 'Apakah RAM 8 GB cukup untuk gaming?',
        answer: () =>
          'Untuk sebagian besar game mobile populer, RAM 8 GB sudah cukup — batasannya biasanya chipset dan pendinginan, bukan RAM. Game dengan aset besar tetap terbantu RAM besar karena mengurangi reload, tapi frame rate ditentukan GPU dan stabilitas termal.',
      },
      {
        question: 'Apakah HP RAM 8 GB di sini punya 5G?',
        answer: (ctx) => {
          const with5g = ctx.devices.filter((d) => d.has5g).length;
          return `${with5g} dari ${ctx.count} perangkat RAM 8 GB ke atas di daftar ini punya 5G. Sisanya 4G, jadi kalau 5G wajib untuk Anda, gabungkan kedua filter.`;
        },
      },
    ],
    match: (d) => (d.ram ?? 0) >= 8,
    sort: (a, b) => (b.ram ?? 0) - (a.ram ?? 0) || byNewest(a, b),
    related: ['gaming', 'storage-256gb', '5g'],
  },
  {
    slug: 'storage-256gb',
    title: 'HP Storage 256GB Terbaik — Daftar & Spesifikasi',
    heading: 'HP dengan storage 256 GB',
    description:
      'Daftar HP dengan penyimpanan internal 256 GB ke atas. Spesifikasi lengkap termasuk slot microSD dan kapasitas RAM.',
    intro: [
      'Storage 256 GB masuk akal kalau Anda merekam video 4K, menyimpan musik offline, atau memainkan beberapa game besar sekaligus. Masalahnya, storage internal tidak bisa diganti, dan slot microSD di banyak HP modern berbagi tempat dengan SIM kedua — jadi "masih bisa ditambah microSD" tidak selalu berarti Anda punya dua slot kosong. Memilih 256 GB sejak awal menghindari kompromi itu.',
      'Angka storage yang tercantum di sini adalah kapasitas internal, bukan kapasitas setelah dipakai sistem. Ketahuilah bahwa sistem operasi dan aplikasi bawaan memakan ruang, jadi ruang efektif selalu lebih kecil dari angka di kotak. Daftar ini juga menampilkan RAM dan chipset berdampingan, karena storage besar pada perangkat lambat tetap terasa lambat.',
    ],
    criteria: [
      'Kapasitas penyimpanan internal minimal 256 GB.',
      'Status `published`, sehingga varian storage duplikat tidak mengotori daftar.',
      'RAM dan chipset tercatat untuk menilai keseimbangan spesifikasi.',
    ],
    faq: [
      {
        question: 'Ada berapa HP dengan storage 256 GB ke atas?',
        answer: (ctx) =>
          `${ctx.count} perangkat dari ${ctx.totalPublished} yang published punya storage internal minimal 256 GB. Angka ini lebih kecil dari jumlah perangkat RAM 8 GB, karena storage besar lebih jarang di kelas menengah.`,
      },
      {
        question: 'Apakah storage 256 GB masih bisa ditambah microSD?',
        answer: () =>
          'Tergantung perangkatnya. Sebagian model menyediakan slot khusus, sebagian berbagi slot dengan SIM kedua, dan sebagian tidak punya slot sama sekali. Periksa bagian "Memory" pada halaman detail masing-masing perangkat — informasinya diambil dari data perangkat, bukan asumsi.',
      },
      {
        question: 'Apakah HP storage 256 GB di sini semuanya punya RAM 8 GB?',
        answer: (ctx) => {
          const with8 = ctx.devices.filter((d) => (d.ram ?? 0) >= 8).length;
          return `${with8} dari ${ctx.count} perangkat di daftar ini punya RAM 8 GB ke atas. Sisanya punya RAM lebih kecil, jadi storage besar tidak selalu berpasangan dengan RAM besar.`;
        },
      },
    ],
    match: (d) => (d.storage ?? 0) >= 256,
    sort: (a, b) => (b.storage ?? 0) - (a.storage ?? 0) || byNewest(a, b),
    related: ['ram-8gb', 'kamera-terbaik', 'nfc'],
  },
  {
    slug: 'baterai-6000mah',
    title: 'HP Baterai 6000mAh Terbaik — Daftar & Spesifikasi',
    heading: 'HP dengan baterai 6000 mAh ke atas',
    description:
      'Daftar HP dengan baterai 6000 mAh ke atas. Spesifikasi lengkap termasuk chipset dan kecepatan pengisian.',
    intro: [
      'Baterai 6000 mAh adalah kelas tersendiri: kapasitas ini biasanya muncul di HP yang dirancang untuk pemakaian panjang — perjalanan luar kota, kerja lapangan, atau hari-hari tanpa akses colokan. Tapi kapasitas besar bukan jaminan daya tahan, karena konsumsi daya ditentukan chipset dan layar. HP 6000 mAh dengan chipset boros bisa kalah dari HP 5000 mAh dengan chipset efisien.',
      'Karena itu daftar ini menampilkan chipset dan ukuran layar berdampingan dengan kapasitas baterai. Layar besar beresolusi tinggi dan refresh rate tinggi mengonsumsi daya jauh lebih banyak, jadi dua perangkat dengan baterai sama besar bisa punya daya tahan yang sangat berbeda. Gunakan tautan perbandingan untuk melihatnya berdampingan sebelum memutuskan.',
    ],
    criteria: [
      'Kapasitas baterai minimal 6000 mAh menurut data perangkat.',
      'Chipset dan ukuran layar tercatat, karena keduanya penentu konsumsi daya.',
      'Status `published` — perangkat tanpa data baterai tidak masuk hitungan.',
    ],
    faq: [
      {
        question: 'Berapa HP dengan baterai 6000 mAh ke atas?',
        answer: (ctx) =>
          `Tercatat ${ctx.count} perangkat dari ${ctx.totalPublished} yang published. Ini kelompok kecil — mayoritas perangkat di database berada di rentang 5000 mAh.`,
      },
      {
        question: 'Apakah baterai 6000 mAh pasti lebih tahan lama?',
        answer: () =>
          'Tidak pasti. Daya tahan adalah hasil bagi kapasitas dengan konsumsi daya. Layar besar dengan refresh rate tinggi dan chipset yang kurang efisien bisa menghabiskan baterai 6000 mAh lebih cepat daripada perangkat 5000 mAh dengan layar lebih kecil dan chipset hemat daya.',
      },
      {
        question: 'Apakah HP baterai besar di sini punya pengisian cepat?',
        answer: (ctx) =>
          `Informasi kecepatan pengisian tersedia di halaman detail masing-masing perangkat, pada bagian "Battery". Dari ${ctx.count} perangkat di daftar ini, kapasitas besar umumnya disertai pengisian 18W ke atas, tapi periksa per model karena tidak seragam.`,
      },
    ],
    match: (d) => (d.batteryCapacity ?? 0) >= 6000,
    sort: (a, b) => (b.batteryCapacity ?? 0) - (a.batteryCapacity ?? 0) || byNewest(a, b),
    related: ['layar-besar', 'storage-256gb', 'ram-8gb'],
  },
  {
    slug: 'kamera-terbaik',
    title: 'HP Kamera Terbaik 2026 — Daftar & Spesifikasi',
    heading: 'HP dengan kamera terbaik',
    description:
      'Daftar HP dengan kamera utama 50 MP ke atas, diurutkan berdasarkan resolusi sensor. Spesifikasi kamera lengkap.',
    intro: [
      'Resolusi kamera adalah angka yang paling mudah dibandingkan dan paling sering menyesatkan. Sensor 200 MP pada perangkat kelas menengah bisa menghasilkan foto yang lebih buruk daripada sensor 50 MP dengan piksel lebih besar, karena yang menentukan kualitas adalah ukuran sensor, bukaan lensa, dan pemrosesan gambar — bukan jumlah piksel. Angka besar menjual, tapi tidak selalu memotret lebih baik.',
      'Daftar ini diurutkan berdasarkan resolusi kamera utama dan menyertakan spesifikasi kamera lengkap apa adanya dari data perangkat, termasuk susunan lensa. Bacalah konfigurasi lensanya, bukan hanya angka pertamanya: "50 MP (wide) + 50 MP (ultrawide)" memberi kemampuan berbeda dari "50 MP (wide) + 2 MP (macro)". Untuk membandingkan dua kandidat secara langsung, gunakan tautan perbandingan di setiap kartu.',
    ],
    criteria: [
      'Kamera utama minimal 50 MP, diambil dari angka MP pertama pada data kamera.',
      'Susunan lensa ditampilkan agar resolusi tidak dibaca tanpa konteks.',
      'Status `published` — perangkat tanpa data kamera tidak dimasukkan ke daftar.',
    ],
    faq: [
      {
        question: 'Berapa HP dengan kamera utama 50 MP ke atas?',
        answer: (ctx) =>
          `${ctx.count} perangkat dari ${ctx.totalPublished} yang published punya kamera utama minimal 50 MP. Perangkat tanpa data kamera tidak dihitung, jadi angka ini tidak memasukkan perangkat yang spesifikasinya belum lengkap.`,
      },
      {
        question: 'Apakah MP lebih besar selalu berarti foto lebih bagus?',
        answer: () =>
          'Tidak. Kualitas foto ditentukan ukuran sensor, bukaan lensa, dan pemrosesan gambar. Sensor kecil dengan 200 MP sering menghasilkan noise lebih tinggi di kondisi minim cahaya dibanding sensor lebih besar dengan 50 MP, karena tiap piksel menangkap lebih sedikit cahaya.',
      },
      {
        question: 'Bagaimana cara membandingkan dua HP dengan kamera berbeda?',
        answer: () =>
          'Buka halaman perbandingan dari tautan di kartu perangkat. Di sana susunan lensa, resolusi, dan kemampuan video ditampilkan berdampingan per baris, sehingga perbedaan seperti ada tidaknya lensa tele atau ultrawide langsung terlihat.',
      },
    ],
    match: (d) => (rearCameraMp(d.rearCamera) ?? 0) >= 50,
    sort: (a, b) => (rearCameraMp(b.rearCamera) ?? 0) - (rearCameraMp(a.rearCamera) ?? 0) || byNewest(a, b),
    related: ['storage-256gb', 'ram-8gb', 'layar-besar'],
  },
  {
    slug: 'gaming',
    title: 'HP Gaming Terbaik — Daftar & Spesifikasi',
    heading: 'HP untuk gaming',
    description:
      'Daftar HP dengan RAM 8 GB dan layar 120 Hz ke atas — kombinasi yang dibutuhkan game mobile berat. Spesifikasi lengkap.',
    intro: [
      'Menyebut sebuah HP "HP gaming" tanpa kriteria jelas adalah cara termudah menulis halaman yang tidak berguna. Game mobile berat punya dua kebutuhan konkret: cukup RAM agar aset tidak terus dimuat ulang, dan layar dengan refresh rate tinggi agar gerakan terasa mulus. Di bawah itu, frame rate turun dan pengalaman bermain terganggu — terlepas dari label apa yang tercetak di kotak.',
      'Karena itu daftar ini memakai dua syarat yang bisa diperiksa: RAM minimal 8 GB dan refresh rate layar minimal 120 Hz. Keduanya bukan jaminan performa puncak — chipset dan sistem pendinginan tetap penentu — tapi keduanya adalah prasyarat. Chipset setiap perangkat ditampilkan di kartu supaya Anda bisa menilai sisanya sendiri, dan tautan perbandingan tersedia untuk melihat dua kandidat berdampingan.',
    ],
    criteria: [
      'RAM minimal 8 GB — mencegah reload aset saat berpindah aplikasi.',
      'Refresh rate layar minimal 120 Hz — ambang di mana gerakan terasa jelas lebih mulus.',
      'Chipset ditampilkan, karena dua syarat di atas tidak menjamin frame rate stabil.',
    ],
    faq: [
      {
        question: 'Berapa HP yang memenuhi syarat gaming di daftar ini?',
        answer: (ctx) =>
          `${ctx.count} perangkat dari ${ctx.totalPublished} yang published lolos kedua syarat (RAM 8 GB ke atas dan layar 120 Hz ke atas). Ini irisan dari dua kelompok, jadi jumlahnya lebih kecil dari masing-masing kelompok.`,
      },
      {
        question: 'Apakah RAM dan refresh rate cukup untuk menilai HP gaming?',
        answer: () =>
          'Tidak cukup, tapi keduanya prasyarat. Frame rate stabil juga bergantung pada chipset, sistem pendinginan, dan optimasi perangkat lunak. Dua perangkat dengan RAM dan layar sama bisa berbeda jauh dalam stabilitas frame setelah 30 menit bermain, karena satu throttle dan yang lain tidak.',
      },
      {
        question: 'Apakah semua HP gaming di sini punya 5G?',
        answer: (ctx) => {
          const with5g = ctx.devices.filter((d) => d.has5g).length;
          return `${with5g} dari ${ctx.count} perangkat di daftar ini punya 5G. Gaming tidak memerlukan 5G, jadi sisanya tetap masuk daftar selama memenuhi syarat RAM dan layar.`;
        },
      },
    ],
    match: (d) => (d.ram ?? 0) >= 8 && (d.displayRefreshRate ?? 0) >= 120,
    sort: (a, b) => (b.ram ?? 0) - (a.ram ?? 0) || (b.displayRefreshRate ?? 0) - (a.displayRefreshRate ?? 0) || byNewest(a, b),
    related: ['ram-8gb', 'layar-besar', '5g'],
  },
  {
    slug: 'layar-besar',
    title: 'HP Layar Besar 6.7 Inci ke Atas — Daftar & Spesifikasi',
    heading: 'HP dengan layar besar',
    description:
      'Daftar HP dengan layar 6.7 inci ke atas, diurutkan berdasarkan ukuran layar. Spesifikasi lengkap termasuk resolusi dan refresh rate.',
    intro: [
      'Layar besar punya dua sisi yang jarang disebut bersamaan. Di satu sisi, menonton video, membaca, dan bermain jadi jauh lebih nyaman — terutama untuk konten yang memang dirancang untuk layar lebar. Di sisi lain, HP dengan layar 6.7 inci ke atas sulit dijangkau satu tangan, lebih berat, dan biasanya lebih cepat menghabiskan baterai karena panel besar mengonsumsi daya lebih banyak.',
      'Daftar ini diurutkan dari layar terbesar dan menampilkan resolusi serta refresh rate di samping ukurannya, karena "6.8 inci" tidak berarti banyak tanpa dua angka itu. Layar besar dengan refresh rate rendah terasa kurang nyaman untuk menggulir, dan resolusi rendah pada panel besar membuat teks terlihat kurang tajam. Untuk membandingkan dua perangkat sekelas, gunakan tautan perbandingan di tiap kartu.',
    ],
    criteria: [
      'Ukuran layar diagonal minimal 6.7 inci menurut data perangkat.',
      'Resolusi dan refresh rate ditampilkan agar ukuran dibaca dengan konteks.',
      'Status `published` — perangkat tanpa data layar tidak masuk daftar.',
    ],
    faq: [
      {
        question: 'Berapa HP dengan layar 6.7 inci ke atas?',
        answer: (ctx) =>
          `${ctx.count} perangkat dari ${ctx.totalPublished} yang published punya layar minimal 6.7 inci. Ukuran ini sudah menjadi mayoritas di kelas menengah ke atas.`,
      },
      {
        question: 'Apakah layar besar selalu lebih baik?',
        answer: () =>
          'Tidak. Layar besar lebih nyaman untuk video dan membaca, tapi lebih sulit dipakai satu tangan, menambah bobot, dan mengonsumsi daya lebih banyak. Kalau Anda sering memakai HP sambil berjalan atau menyimpan di kantong sempit, layar 6.3–6.5 inci sering lebih praktis.',
      },
      {
        question: 'Apakah semua HP layar besar di sini punya refresh rate tinggi?',
        answer: (ctx) => {
          const high = ctx.devices.filter((d) => (d.displayRefreshRate ?? 0) >= 120).length;
          return `${high} dari ${ctx.count} perangkat di daftar ini punya refresh rate 120 Hz ke atas. Sisanya di bawah itu, jadi ukuran layar besar tidak menjamin panel kelas atas.`;
        },
      },
    ],
    match: (d) => (d.displaySize ?? 0) >= 6.7,
    sort: (a, b) => (b.displaySize ?? 0) - (a.displaySize ?? 0) || byNewest(a, b),
    related: ['gaming', 'baterai-6000mah', 'kamera-terbaik'],
  },
  // Empat facet harga — di-generate dari PRICE_BUCKETS, bukan ditulis tangan.
  ...PRICE_BUCKETS.map(priceFacet),
];

/**
 * Slug facet harga per ember — dipakai test untuk memastikan tiap ember
 * `PRICE_BUCKETS` benar-benar punya halaman, dan tidak ada ember yang hilang
 * diam-diam saat `PRICE_BUCKETS` diubah.
 */
export const PRICE_FACET_SLUGS = Object.fromEntries(
  PRICE_BUCKETS.map((b) => [b.key, PRICE_FACET_CONTENT[b.key].slug]),
) as Record<PriceBucketKey, string>;

/** Semua slug facet, urut sesuai registry — dipakai `generateStaticParams`. */
export const FACET_SLUGS = FACETS.map((f) => f.slug);

const BY_SLUG = new Map(FACETS.map((f) => [f.slug, f]));

/** Cari definisi facet; `null` bila slug tidak dikenal (pemanggil `notFound()`). */
export function getFacet(slug: string): FacetDef | null {
  return BY_SLUG.get(slug) ?? null;
}

/** Terapkan predikat + urutan facet ke sekumpulan device. */
export function selectFacetDevices(facet: FacetDef, devices: FacetDevice[]): FacetDevice[] {
  return devices.filter(facet.match).sort(facet.sort);
}

/**
 * Facet terkait yang benar-benar punya isi.
 *
 * Tautan ke facet kosong adalah tautan mati yang halus: halamannya ada, tapi
 * isinya nol perangkat. Internal linking §6.3 hanya berguna kalau tujuannya
 * berisi, jadi yang kosong dibuang di sini — bukan di halaman.
 */
export function relatedFacets(facet: FacetDef, devices: FacetDevice[]): FacetDef[] {
  return facet.related
    .map((slug) => BY_SLUG.get(slug))
    .filter((f): f is FacetDef => Boolean(f))
    .filter((f) => devices.some(f.match));
}
