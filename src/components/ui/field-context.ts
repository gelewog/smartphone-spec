'use client';

import { createContext, useContext } from 'react';

/**
 * Konteks internal yang menghubungkan `<Field>` dengan kontrol di dalamnya,
 * supaya `id`, `aria-describedby`, dan `aria-invalid` tersambung otomatis
 * tanpa pemanggil harus menulisnya ulang.
 */
export interface FieldContextValue {
  /** `id` untuk kontrol; `null` bila dipakai di luar `<Field>`. */
  id: string;
  hintId: string;
  errorId: string;
  invalid: boolean;
  required: boolean;
}

export const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

/**
 * Tentukan `id` + `aria-describedby` akhir untuk sebuah kontrol.
 *
 * Di dalam `<Field>`, `id` **dikendalikan Field**: label dan kontrol wajib
 * memakai id yang sama, kalau tidak asosiasi label putus dan pembaca layar
 * membacakan kontrol tanpa namanya. Karena itu `id` eksplisit pada kontrol
 * diabaikan selama ia berada di dalam Field — pakai prop `id` pada `<Field>`
 * bila memang butuh id tertentu.
 *
 * Di luar `<Field>`, `id` eksplisit dipakai apa adanya.
 */
export function resolveFieldIds(
  explicitId: string | undefined,
  field: FieldContextValue | null,
  explicitDescribedBy: string | undefined,
): { id: string | undefined; describedBy: string | undefined; invalid: boolean } {
  const id = field ? field.id : explicitId;

  const describedByParts: string[] = [];
  if (explicitDescribedBy) describedByParts.push(explicitDescribedBy);
  if (field) {
    if (field.errorId) describedByParts.push(field.errorId);
    if (field.hintId) describedByParts.push(field.hintId);
  }

  const describedBy = describedByParts.length > 0 ? describedByParts.join(' ') : undefined;
  return { id, describedBy, invalid: field?.invalid === true };
}
