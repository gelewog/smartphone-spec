import 'server-only';
import { readFile, writeFile } from 'fs/promises';
import path from 'path';

/* ---------- Pelacakan ID bolong (404) ----------
 * Rentang ID phonedb tidak kontigu: banyak ID mengembalikan halaman 404.
 * Tanpa pencatatan, `remaining` (latestId - firstId + 1 - imported) selalu
 * lebih besar dari kenyataan dan progress bar tak pernah mencapai 100%.
 * ID yang terdeteksi missing dicatat ke file JSON lokal dan dikecualikan.
 */
export const MISSING_IDS_FILE = path.join(process.cwd(), '.scrape-missing.json');

export async function readMissingIds(): Promise<number[]> {
  try {
    const raw = await readFile(MISSING_IDS_FILE, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((n): n is number => typeof n === 'number')
      : [];
  } catch {
    return [];
  }
}

export async function recordMissingIds(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const existing = new Set(await readMissingIds());
  for (const id of ids) existing.add(id);
  await writeFile(
    MISSING_IDS_FILE,
    JSON.stringify([...existing].sort((a, b) => a - b)),
    'utf8',
  );
}
