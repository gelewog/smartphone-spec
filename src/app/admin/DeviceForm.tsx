'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import styles from './form.module.css';
import { saveDeviceAction } from './actions';
import type { Device, Brand } from '@prisma/client';

const STATUSES = [
  { value: 'released', label: 'Released' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'discontinued', label: 'Discontinued' },
];

function Field({
  label,
  name,
  type = 'text',
  defaultValue,
  optional = true,
  step,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number | null;
  optional?: boolean;
  step?: string;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={name}>
        {label} {optional && <span className={styles.opt}>(opsional)</span>}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        step={step}
        defaultValue={defaultValue ?? ''}
        className={styles.input}
      />
    </div>
  );
}

function Checkbox({
  label,
  name,
  defaultChecked,
}: {
  label: string;
  name: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className={styles.checkbox}>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      <span>{label}</span>
    </label>
  );
}

export default function DeviceForm({
  device,
  brands,
}: {
  device: (Device & { brand: Brand }) | null;
  brands: Brand[];
}) {
  const [state, formAction] = useActionState(saveDeviceAction, undefined);
  const isEdit = Boolean(device);

  return (
    <form action={formAction} className={styles.form} encType="multipart/form-data">
      {device && <input type="hidden" name="id" value={device.id} />}

      <div className={styles.formHead}>
        <div>
          <h1 className={styles.title}>
            {isEdit ? `Edit ${device!.brand.name} ${device!.model}` : 'Tambah perangkat'}
          </h1>
          <p className={styles.sub}>
            Lengkapi spesifikasi perangkat. Kolom bertanda opsional boleh kosong.
          </p>
        </div>
        <Link href="/admin" className={styles.back}>
          ← Kembali
        </Link>
      </div>

      {state?.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Identitas</h2>
        <div className={styles.grid}>
          <div className={styles.field}>
            <label htmlFor="brandId">Merek *</label>
            <select
              id="brandId"
              name="brandId"
              defaultValue={device?.brandId ?? ''}
              required
              className={styles.input}
            >
              <option value="" disabled>
                Pilih merek
              </option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="model">Model *</label>
            <input
              id="model"
              name="model"
              type="text"
              required
              defaultValue={device?.model ?? ''}
              className={styles.input}
            />
          </div>
          <Field label="Tahun rilis" name="year" type="number" defaultValue={device?.year ?? new Date().getFullYear()} optional={false} />
          <div className={styles.field}>
            <label htmlFor="status">Status</label>
            <select
              id="status"
              name="status"
              defaultValue={device?.status ?? 'released'}
              className={styles.input}
            >
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <Field label="Slug" name="slug" defaultValue={device?.slug} />
          <Field label="Warna" name="colors" defaultValue={device?.colors} />
          <Field label="URL gambar (opsional)" name="imageUrl" defaultValue={device?.imageUrl} />
          <div className={styles.field}>
            <label htmlFor="image">Upload gambar (maks 10MB)</label>
            <input id="image" name="image" type="file" accept="image/*" className={styles.input} />
            {device?.imageUrl && (
              <p className={styles.hint}>
                Gambar saat ini: <span className="mono">{device.imageUrl}</span>
              </p>
            )}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Layar</h2>
        <div className={styles.grid}>
          <Field label="Ukuran layar (inci)" name="displaySize" type="number" step="0.1" defaultValue={device?.displaySize} />
          <Field label="Tipe layar" name="displayType" defaultValue={device?.displayType} />
          <Field label="Resolusi" name="displayResolution" defaultValue={device?.displayResolution} />
          <Field label="Refresh rate (Hz)" name="displayRefreshRate" type="number" defaultValue={device?.displayRefreshRate} />
          <Field label="Proteksi" name="displayProtection" defaultValue={device?.displayProtection} />
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Platform</h2>
        <div className={styles.grid}>
          <Field label="Chipset" name="chipset" defaultValue={device?.chipset} />
          <Field label="CPU" name="cpu" defaultValue={device?.cpu} />
          <Field label="GPU" name="gpu" defaultValue={device?.gpu} />
          <Field label="OS" name="os" defaultValue={device?.os} />
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Memori</h2>
        <div className={styles.grid}>
          <Field label="RAM (GB)" name="ram" type="number" defaultValue={device?.ram} />
          <Field label="Storage (GB)" name="storage" type="number" defaultValue={device?.storage} />
          <Field label="Slot kartu" name="cardSlot" defaultValue={device?.cardSlot} />
          <div className={styles.checkboxRow}>
            <Checkbox
              label="Storage dapat diperluas"
              name="storageExpandable"
              defaultChecked={device?.storageExpandable ?? false}
            />
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Kamera</h2>
        <div className={styles.grid}>
          <Field label="Kamera belakang" name="rearCamera" defaultValue={device?.rearCamera} />
          <Field label="Detail kamera belakang" name="rearCameraSpec" defaultValue={device?.rearCameraSpec} />
          <Field label="Kamera depan" name="frontCamera" defaultValue={device?.frontCamera} />
          <Field label="Video" name="video" defaultValue={device?.video} />
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Baterai</h2>
        <div className={styles.grid}>
          <Field label="Kapasitas (mAh)" name="batteryCapacity" type="number" defaultValue={device?.batteryCapacity} />
          <Field label="Pengisian" name="charging" defaultValue={device?.charging} />
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Konektivitas</h2>
        <div className={styles.grid}>
          <Field label="Wi-Fi" name="wifi" defaultValue={device?.wifi} />
          <Field label="Bluetooth" name="bluetooth" defaultValue={device?.bluetooth} />
          <Field label="USB" name="usb" defaultValue={device?.usb} />
          <Field label="SIM" name="sim" defaultValue={device?.sim} />
          <Field label="Ketahanan air" name="waterResistance" defaultValue={device?.waterResistance} />
          <div className={styles.checkboxRow}>
            <Checkbox label="NFC" name="nfc" defaultChecked={device?.nfc ?? false} />
            <Checkbox label="5G" name="has5g" defaultChecked={device?.has5g ?? false} />
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Bodi</h2>
        <div className={styles.grid}>
          <Field label="Dimensi" name="dimensions" defaultValue={device?.dimensions} />
          <Field label="Berat (gram)" name="weight" type="number" defaultValue={device?.weight} />
          <Field label="Material" name="build" defaultValue={device?.build} />
        </div>
      </section>

      <div className={styles.actions}>
        <button type="submit" className={styles.primaryBtn}>
          {isEdit ? 'Simpan perubahan' : 'Tambah perangkat'}
        </button>
        <Link href="/admin" className={styles.cancelBtn}>
          Batal
        </Link>
      </div>
    </form>
  );
}