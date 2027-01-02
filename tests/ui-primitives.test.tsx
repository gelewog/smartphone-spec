// @vitest-environment jsdom
/**
 * Tes lapisan primitif UI (`src/components/ui`) + Toast provider.
 *
 * CATATAN LINGKUNGAN: berkas ini memakai `jsdom`, dan `jsdom@31` mengimpor
 * `undici` yang memerlukan `zlib.zstdDecompress` (ada sejak Node 22).
 * Di Node 20 seluruh proses vitest gagal sebelum satu tes pun berjalan,
 * jadi jalankan suite dengan Node >= 22.
 *
 * `jsdom` belum mengimplementasikan `HTMLDialogElement.showModal()` /
 * `.close()`, jadi tes Dialog memasang shim minimal yang meniru perilaku
 * browser (atribut `open` + event `close`) — bukan menguji browser.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  Field,
  Input,
  Select,
  Textarea,
  ToastProvider,
  useToast,
} from '@/components/ui';
import {
  DEFAULT_TOAST_DURATION,
  MAX_VISIBLE_TOASTS,
  MIN_TOAST_DURATION,
  createToastStore,
  normalizeToastDuration,
} from '@/lib/toast-store';
import type { ToastInput } from '@/lib/toast-store';
import AdminLayout from '@/app/admin/layout';

// ---------------------------------------------------------------------------
// Helper: penjadwal waktu manual — tes antrean toast jadi deterministik tanpa
// timer palsu dan tanpa menunggu waktu nyata.
// ---------------------------------------------------------------------------
function makeScheduler() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let nextHandle = 1;
  let clock = 1_000;

  return {
    now: () => clock,
    setTimeoutFn: (callback: () => void, ms: number) => {
      const handle = nextHandle++;
      pending.set(handle, { callback, ms });
      return handle;
    },
    clearTimeoutFn: (handle: number) => {
      pending.delete(handle);
    },
    /** Jalankan satu timer yang masih aktif. */
    fire(handle: number) {
      const entry = pending.get(handle);
      if (!entry) throw new Error(`timer ${handle} sudah dibatalkan`);
      pending.delete(handle);
      entry.callback();
    },
    /** Semua handle timer yang masih hidup, urut pendaftaran. */
    handles: () => [...pending.keys()],
    pendingCount: () => pending.size,
    advance(ms: number) {
      clock += ms;
    },
    /** Handle timer terakhir yang didaftarkan (toast terbaru). */
    lastHandle(): number {
      const keys = [...pending.keys()];
      if (keys.length === 0) throw new Error('tidak ada timer aktif');
      return keys[keys.length - 1];
    },
  };
}

function setupStore(options: Partial<Parameters<typeof createToastStore>[0]> = {}) {
  const scheduler = makeScheduler();
  let seq = 0;
  const store = createToastStore({
    now: scheduler.now,
    setTimeoutFn: scheduler.setTimeoutFn,
    clearTimeoutFn: scheduler.clearTimeoutFn,
    createId: () => `id-${++seq}`,
    ...options,
  });
  return { store, scheduler };
}

beforeAll(() => {
  // Shim <dialog> untuk jsdom. Hanya melengkapi API yang hilang.
  const proto = window.HTMLDialogElement?.prototype as
    | (HTMLDialogElement & { showModal?: () => void; close?: () => void })
    | undefined;
  if (!proto) return;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
      this.dispatchEvent(new window.Event('close') as unknown as Event);
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// toast-store — logika murni
// ---------------------------------------------------------------------------
describe('toast-store: normalisasi durasi', () => {
  it('tanpa durasi → durasi bawaan', () => {
    expect(normalizeToastDuration(undefined)).toBe(DEFAULT_TOAST_DURATION);
  });

  it('0 dan Infinity → menempel sampai ditutup manual', () => {
    expect(normalizeToastDuration(0)).toBe(0);
    expect(normalizeToastDuration(Infinity)).toBe(0);
  });

  it('durasi terlalu pendek dinaikkan ke batas bawah', () => {
    expect(normalizeToastDuration(50)).toBe(MIN_TOAST_DURATION);
  });

  it('durasi wajar dipakai apa adanya (dipotong ke bilangan bulat)', () => {
    expect(normalizeToastDuration(8000)).toBe(8000);
    expect(normalizeToastDuration(8000.7)).toBe(8000);
  });

  it('nilai negatif / NaN / -Infinity → durasi bawaan', () => {
    expect(normalizeToastDuration(-5)).toBe(DEFAULT_TOAST_DURATION);
    expect(normalizeToastDuration(Number.NaN)).toBe(DEFAULT_TOAST_DURATION);
    expect(normalizeToastDuration(-Infinity)).toBe(DEFAULT_TOAST_DURATION);
  });
});

describe('toast-store: push & dismiss', () => {
  it('judul kosong tidak menghasilkan toast', () => {
    const { store } = setupStore();
    expect(store.push({ title: '   ' })).toBeNull();
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('judul dipangkas spasi di kedua ujung', () => {
    const { store } = setupStore();
    store.push({ title: '  Tersimpan  ' });
    expect(store.getSnapshot()[0].title).toBe('Tersimpan');
  });

  it('variant bawaan adalah info', () => {
    const { store } = setupStore();
    store.push({ title: 'Halo' });
    expect(store.getSnapshot()[0].variant).toBe('info');
  });

  it('dismiss menghapus toast berdasarkan id', () => {
    const { store } = setupStore();
    const item = store.push({ title: 'Halo' });
    store.dismiss(item!.id);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('dismiss id yang tidak ada tidak memicu notifikasi ke pelanggan', () => {
    const { store } = setupStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dismiss('tidak-ada');
    expect(listener).not.toHaveBeenCalled();
  });

  it('clear mengosongkan antrean', () => {
    const { store } = setupStore();
    store.push({ title: 'A' });
    store.push({ title: 'B' });
    store.clear();
    expect(store.getSnapshot()).toHaveLength(0);
  });
});

describe('toast-store: penggabungan berdasarkan key', () => {
  it('key sama memperbarui toast yang masih tampil, tidak menumpuk', () => {
    const { store } = setupStore();
    const first = store.push({ title: 'Menyimpan…', key: 'simpan' });
    const second = store.push({ title: 'Tersimpan', key: 'simpan', variant: 'success' });

    expect(store.getSnapshot()).toHaveLength(1);
    expect(second!.id).toBe(first!.id);
    expect(store.getSnapshot()[0].title).toBe('Tersimpan');
    expect(store.getSnapshot()[0].variant).toBe('success');
  });

  it('key bawaan adalah judul, jadi judul sama akan bergabung', () => {
    const { store } = setupStore();
    store.push({ title: 'Gagal' });
    store.push({ title: 'Gagal' });
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it('judul berbeda tetap menjadi dua toast terpisah', () => {
    const { store } = setupStore();
    store.push({ title: 'A' });
    store.push({ title: 'B' });
    expect(store.getSnapshot()).toHaveLength(2);
  });
});

describe('toast-store: batas tumpukan', () => {
  it(`lebih dari ${MAX_VISIBLE_TOASTS} toast membuang yang tertua`, () => {
    const { store } = setupStore();
    for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i += 1) store.push({ title: `T${i}` });

    const titles = store.getSnapshot().map((item) => item.title);
    expect(titles).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(titles).not.toContain('T1');
    expect(titles).not.toContain('T2');
    expect(titles[titles.length - 1]).toBe(`T${MAX_VISIBLE_TOASTS + 2}`);
  });

  it('toast yang dibuang karena batas ikut membatalkan timernya', () => {
    const { store, scheduler } = setupStore({ max: 1 });
    store.push({ title: 'Lama' });
    expect(scheduler.pendingCount()).toBe(1);
    store.push({ title: 'Baru' });
    expect(scheduler.pendingCount()).toBe(1);
  });
});

describe('toast-store: timer', () => {
  it('toast hilang sendiri setelah durasinya habis', () => {
    const { store, scheduler } = setupStore();
    store.push({ title: 'Sementara', duration: 3000 });
    const handle = scheduler.lastHandle();

    scheduler.fire(handle);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('durasi 0 memasang tanpa timer (menempel sampai ditutup)', () => {
    const { store, scheduler } = setupStore();
    store.push({ title: 'Tetap', duration: 0 });
    expect(scheduler.pendingCount()).toBe(0);
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it('memperbarui toast dengan key sama menjadwal ulang timer', () => {
    const { store, scheduler } = setupStore();
    store.push({ title: 'Menyimpan…', key: 'simpan', duration: 2000 });
    const oldHandle = scheduler.lastHandle();
    store.push({ title: 'Tersimpan', key: 'simpan', duration: 5000 });
    const newHandle = scheduler.lastHandle();

    expect(newHandle).not.toBe(oldHandle);
    expect(scheduler.pendingCount()).toBe(1);

    // Timer lama harus sudah dibatalkan: memicunya melempar galat.
    expect(() => scheduler.fire(oldHandle)).toThrow();
  });

  it('menutup manual membatalkan timernya', () => {
    const { store, scheduler } = setupStore();
    const item = store.push({ title: 'Sementara', duration: 3000 });
    store.dismiss(item!.id);
    expect(scheduler.pendingCount()).toBe(0);
  });

  it('clear membatalkan semua timer', () => {
    const { store, scheduler } = setupStore();
    store.push({ title: 'A', duration: 1000 });
    store.push({ title: 'B', duration: 2000 });
    store.clear();
    expect(scheduler.pendingCount()).toBe(0);
  });
});

describe('toast-store: langganan', () => {
  it('snapshot stabil bila isi tidak berubah (aman untuk useSyncExternalStore)', () => {
    const { store } = setupStore();
    const before = store.getSnapshot();
    expect(store.getSnapshot()).toBe(before);

    store.push({ title: 'A' });
    const after = store.getSnapshot();
    expect(after).not.toBe(before);
    expect(store.getSnapshot()).toBe(after);
  });

  it('pelanggan dipanggil pada push dan dismiss, dan berhenti setelah unsubscribe', () => {
    const { store } = setupStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const item = store.push({ title: 'A' });
    expect(listener).toHaveBeenCalledTimes(1);

    store.dismiss(item!.id);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.push({ title: 'B' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// Toast provider + hook
// ---------------------------------------------------------------------------
describe('ToastProvider', () => {
  function Harness() {
    const toast = useToast();
    return (
      <div>
        <button type="button" onClick={() => toast.success('Tersimpan', 'Data diperbarui')}>
          sukses
        </button>
        <button type="button" onClick={() => toast.error('Gagal')}>
          galat
        </button>
      </div>
    );
  }

  it('merender children apa adanya', () => {
    render(
      <ToastProvider>
        <p>isi halaman</p>
      </ToastProvider>,
    );
    expect(screen.getByText('isi halaman')).toBeTruthy();
  });

  it('useToast() di luar provider melempar galat yang jelas', () => {
    // Tanpa provider, komponen Harness harus gagal saat render.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Harness />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });

  it('toast.success menampilkan judul dan deskripsi', () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('sukses'));

    expect(screen.getByText('Tersimpan')).toBeTruthy();
    expect(screen.getByText('Data diperbarui')).toBeTruthy();
  });

  it('toast muncul dalam wadah ber-role status agar terbaca pembaca layar', () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('sukses'));

    const status = screen.getAllByRole('status');
    expect(status).toHaveLength(1);
    expect(status[0].textContent).toContain('Tersimpan');
    expect(status[0].getAttribute('aria-live')).toBe('polite');
  });

  it('toast.error memakai varian danger', () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('galat'));

    const status = screen.getByRole('status');
    expect(status.getAttribute('data-variant')).toBe('danger');
  });

  it('tombol tutup menghapus toast dari layar', () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('sukses'));
    expect(screen.getByText('Tersimpan')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Tutup notifikasi: Tersimpan'));
    expect(screen.queryByText('Tersimpan')).toBeNull();
  });

  it('toast hilang sendiri setelah durasi bawaan', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('sukses'));
    expect(screen.getByText('Tersimpan')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_TOAST_DURATION + 10);
    });
    expect(screen.queryByText('Tersimpan')).toBeNull();
  });

  it('melepas provider membatalkan timer yang masih berjalan', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('sukses'));
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Layout admin memasang provider
// ---------------------------------------------------------------------------
describe('AdminLayout', () => {
  it('menyediakan useToast() untuk seluruh halaman admin', () => {
    function Child() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.info('dari layout')}>
          kirim
        </button>
      );
    }

    render(
      <AdminLayout>
        <Child />
      </AdminLayout>,
    );

    // Tanpa provider, baris di atas akan melempar sebelum klik ini.
    fireEvent.click(screen.getByText('kirim'));
    expect(screen.getByText('dari layout')).toBeTruthy();
  });

  it('meneruskan children ke dalam provider', () => {
    const markup = renderToStaticMarkup(
      <AdminLayout>
        <p>halaman admin</p>
      </AdminLayout>,
    );
    expect(markup).toContain('halaman admin');
  });
});

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------
describe('Button', () => {
  it('type bawaan adalah button agar tidak men-submit form tak sengaja', () => {
    render(<Button>Simpan</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });

  it('varian dan ukuran dipasang sebagai data-* dengan nilai bawaan', () => {
    render(<Button>Simpan</Button>);
    const button = screen.getByRole('button');
    expect(button.getAttribute('data-variant')).toBe('secondary');
    expect(button.getAttribute('data-size')).toBe('md');
  });

  it('loading menonaktifkan tombol dan menandai aria-busy', () => {
    render(<Button loading>Simpan</Button>);
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('klik diteruskan ke handler pemanggil', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Simpan</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('saat loading, klik tidak memicu handler', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Simpan
      </Button>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('block menandai tombol selebar induk', () => {
    render(<Button block>Simpan</Button>);
    expect(screen.getByRole('button').getAttribute('data-block')).toBe('true');
  });

  it('label dibungkus span sendiri sehingga ikon dan teks tidak bertabrakan', () => {
    const markup = renderToStaticMarkup(
      <Button icon={<svg aria-hidden="true" />}>Simpan</Button>,
    );
    expect(markup).toContain('Simpan');
    expect(markup).toContain('<svg');
  });
});

// ---------------------------------------------------------------------------
// Field + kontrol form
// ---------------------------------------------------------------------------
describe('Field dan kontrol form', () => {
  it('label terhubung ke kontrol lewat htmlFor/id', () => {
    render(
      <Field label="Nama perangkat">
        <Input defaultValue="Redmi" />
      </Field>,
    );
    const input = screen.getByLabelText('Nama perangkat') as HTMLInputElement;
    expect(input.value).toBe('Redmi');
  });

  it('hint dipasang sebagai aria-describedby kontrol', () => {
    render(
      <Field label="Slug" hint="huruf kecil dan tanda hubung">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Slug');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)!.textContent).toBe('huruf kecil dan tanda hubung');
  });

  it('galat menandai kontrol aria-invalid dan diumumkan sebagai alert', () => {
    render(
      <Field label="Harga" error="Harga wajib berupa angka">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Harga');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Harga wajib berupa angka');
    // Pesan galat harus ikut terbaca saat kontrol difokuskan.
    const describedBy = input.getAttribute('aria-describedby')!;
    expect(describedBy.split(' ')).toContain(alert.id);
  });

  it('tanpa galat, kontrol tidak ditandai tidak valid', () => {
    render(
      <Field label="Merek">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText('Merek').getAttribute('aria-invalid')).toBeNull();
  });

  it('wajib mengisi menandai kontrol required dan label bertanda bintang', () => {
    render(
      <Field label="Model" required>
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText(/Model/) as HTMLInputElement;
    expect(input.required).toBe(true);
  });

  it('penghitung karakter menandai kelebihan panjang', () => {
    render(
      <Field label="Judul" counter={{ value: 80, max: 60 }}>
        <Input />
      </Field>,
    );
    const counter = screen.getByText('80/60');
    expect(counter.getAttribute('data-over')).toBe('true');
  });

  it('prop id pada Field dipakai bersama oleh label dan kontrol', () => {
    render(
      <Field label="Slug" id="slug-khusus">
        <Input />
      </Field>,
    );
    // Label dan kontrol wajib berbagi id yang sama, kalau tidak asosiasi label putus.
    const input = screen.getByLabelText('Slug');
    expect(input.id).toBe('slug-khusus');
    expect(document.querySelector(`label[for="slug-khusus"]`)).not.toBeNull();
  });

  it('id eksplisit pada kontrol di luar Field tetap dipakai', () => {
    render(<Input aria-label="Cari" id="cari-luar" />);
    expect(screen.getByLabelText('Cari').id).toBe('cari-luar');
  });

  it('Textarea memakai 4 baris secara bawaan', () => {
    render(<Textarea aria-label="Deskripsi" />);
    expect((screen.getByLabelText('Deskripsi') as HTMLTextAreaElement).rows).toBe(4);
  });

  it('Select meneruskan opsi dan tetap bisa diberi label', () => {
    render(
      <Field label="Status">
        <Select defaultValue="draft">
          <option value="draft">Draf</option>
          <option value="published">Terbit</option>
        </Select>
      </Field>,
    );
    const select = screen.getByLabelText('Status') as HTMLSelectElement;
    expect(select.value).toBe('draft');
    expect(select.options).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Badge & Card
// ---------------------------------------------------------------------------
describe('Badge', () => {
  it('tone dipasang sebagai data-tone, bawaan netral', () => {
    render(<Badge>Draf</Badge>);
    expect(screen.getByText('Draf').getAttribute('data-tone')).toBe('neutral');
  });

  it('tone eksplisit diteruskan', () => {
    render(<Badge tone="success">Terbit</Badge>);
    expect(screen.getByText('Terbit').getAttribute('data-tone')).toBe('success');
  });

  it('dot menambahkan penanda visual di kiri teks', () => {
    const markup = renderToStaticMarkup(<Badge dot>Terbit</Badge>);
    // Dua elemen span: titik penanda + label.
    expect((markup.match(/<span/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Card', () => {
  it('padding dipasang sebagai data-padding, bawaan md', () => {
    render(<Card>isi</Card>);
    expect(screen.getByText('isi').getAttribute('data-padding')).toBe('md');
  });

  it('interactive hanya ditandai bila diminta', () => {
    const { unmount } = render(<Card>isi</Card>);
    expect(screen.getByText('isi').getAttribute('data-interactive')).toBeNull();
    unmount();

    render(<Card interactive>isi</Card>);
    expect(screen.getByText('isi').getAttribute('data-interactive')).toBe('true');
  });

  it('CardHeader merender judul, subjudul, dan aksi', () => {
    render(
      <Card>
        <CardHeader
          title="Perangkat"
          subtitle="60 entri"
          actions={<button type="button">Tambah</button>}
        />
        <CardBody>isi badan</CardBody>
      </Card>,
    );
    expect(screen.getByText('Perangkat')).toBeTruthy();
    expect(screen.getByText('60 entri')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tambah' })).toBeTruthy();
    expect(screen.getByText('isi badan')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------
describe('Dialog', () => {
  it('tertutup saat open=false', () => {
    render(
      <Dialog open={false} onClose={() => {}} title="Hapus perangkat">
        <p>Yakin?</p>
      </Dialog>,
    );
    const dialog = document.querySelector('dialog')!;
    expect(dialog.open).toBe(false);
  });

  it('terbuka saat open=true (showModal dipanggil)', () => {
    render(
      <Dialog open onClose={() => {}} title="Hapus perangkat">
        <p>Yakin?</p>
      </Dialog>,
    );
    const dialog = document.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
  });

  it('judul terhubung lewat aria-labelledby', () => {
    render(
      <Dialog open onClose={() => {}} title="Hapus perangkat">
        <p>Yakin?</p>
      </Dialog>,
    );
    const dialog = document.querySelector('dialog')!;
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId!)!.textContent).toBe('Hapus perangkat');
  });

  it('deskripsi terhubung lewat aria-describedby', () => {
    render(
      <Dialog open onClose={() => {}} title="Hapus" description="Tindakan ini permanen">
        <p>Yakin?</p>
      </Dialog>,
    );
    const dialog = document.querySelector('dialog')!;
    const descId = dialog.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)!.textContent).toBe('Tindakan ini permanen');
  });

  it('tanpa deskripsi, aria-describedby tidak dipasang', () => {
    render(
      <Dialog open onClose={() => {}} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    expect(document.querySelector('dialog')!.getAttribute('aria-describedby')).toBeNull();
  });

  it('tombol tutup memanggil onClose', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByLabelText('Tutup dialog'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hideClose menyembunyikan tombol tutup', () => {
    render(
      <Dialog open hideClose onClose={() => {}} title="Wajib pilih">
        <p>Pilih salah satu</p>
      </Dialog>,
    );
    expect(screen.queryByLabelText('Tutup dialog')).toBeNull();
  });

  it('klik backdrop memanggil onClose', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    fireEvent.click(document.querySelector('dialog')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('klik di dalam isi dialog tidak menutup', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByText('Yakin?'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Esc (event cancel) memanggil onClose dan menahan penutupan bawaan', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );

    const dialog = document.querySelector('dialog')!;
    const event = new window.Event('cancel', { bubbles: false, cancelable: true });
    fireEvent(dialog, event);

    expect(onClose).toHaveBeenCalledTimes(1);
    // React harus mencegah penutupan bawaan supaya state React tetap sumber kebenaran.
    expect(event.defaultPrevented).toBe(true);
  });

  it('footer dirender sebagai area aksi', () => {
    render(
      <Dialog open onClose={() => {}} title="Hapus" footer={<button type="button">Hapus</button>}>
        <p>Yakin?</p>
      </Dialog>,
    );
    expect(screen.getByRole('button', { name: 'Hapus' })).toBeTruthy();
  });

  it('berubah dari terbuka ke tertutup menutup elemen dialog', () => {
    const { rerender } = render(
      <Dialog open onClose={() => {}} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    expect(document.querySelector('dialog')!.open).toBe(true);

    rerender(
      <Dialog open={false} onClose={() => {}} title="Hapus">
        <p>Yakin?</p>
      </Dialog>,
    );
    expect(document.querySelector('dialog')!.open).toBe(false);
  });
});
