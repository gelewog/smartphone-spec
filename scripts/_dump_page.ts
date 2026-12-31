/**
 * Dump HTML mentah halaman phonedb.net memakai trust store yang sama dengan
 * src/lib/phonedb.ts (root bawaan + intermediate DigiCert yang di-pin).
 *
 * Dipakai untuk inspeksi manual struktur markup (sidebar ikon, tabel spek)
 * sebelum menulis parser. Tidak menulis apa pun ke DB.
 *
 *   npx tsx scripts/_dump_page.ts <device-id> <out-file>
 */
import https from "node:https";
import fs from "node:fs";
import { rootCertificates } from "node:tls";
import { PHONEDB_INTERMEDIATE_CA } from "../src/lib/phonedb-ca";

const BASE = "https://phonedb.net";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function get(url: string, depth = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: { "User-Agent": UA },
        ca: [...rootCertificates, PHONEDB_INTERMEDIATE_CA],
        timeout: 30000,
      },
      (res) => {
        const loc = res.headers.location;
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc && depth < 5) {
          res.resume();
          resolve(get(loc.startsWith("http") ? loc : new URL(loc, url).href, depth + 1));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
  });
}

async function main() {
  const id = Number(process.argv[2] ?? 25972);
  const out = process.argv[3] ?? `/tmp/pd-${id}.html`;
  const html = await get(`${BASE}/index.php?m=device&id=${id}`);
  fs.writeFileSync(out, html);
  console.log(`written ${out} (${html.length} bytes)`);
}

main().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
