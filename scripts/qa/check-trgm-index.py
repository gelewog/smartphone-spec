#!/usr/bin/env python3
"""Cek index trigram untuk pencarian fuzzy benar-benar ADA di database.

Kenapa script ini perlu ada
---------------------------
`prisma migrate status` melaporkan "Database schema is up to date!" walaupun
index trigram tidak ada. Prisma hanya membandingkan schema dengan yang ia
mengerti; index `USING gin (col gin_trgm_ops)` adalah perubahan di luar itu,
jadi ia tidak terlihat — dan `prisma db push` yang dijalankan berikutnya akan
menghapusnya tanpa peringatan.

Akibatnya: `src/lib/fuzzy-search.ts` memakai `ILIKE '%q%'`, `similarity()`, dan
`word_similarity()` di seluruh cabang WHERE. Tanpa index GIN trigram, semuanya
jatuh ke Filter per baris (sequential scan) dan fuzzy search melambat seiring
dataset bertambah. Kegagalan ini tidak pernah memunculkan error — hanya lambat.

Dipakai:
    python scripts/qa/check-trgm-index.py
    python scripts/qa/check-trgm-index.py --explain

Exit code 0 = semua index ada (dan, dengan --explain, benar-benar dipakai).
Exit code 1 = ada yang hilang.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

DB = {
    "host": os.environ.get("PGHOST", "127.0.0.1"),
    "port": os.environ.get("PGPORT", "5433"),
    "user": os.environ.get("PGUSER", "smartphone"),
    "name": os.environ.get("PGDATABASE", "smartphone_spec"),
    "password": os.environ.get("PGPASSWORD", "smartphone_pass"),
}

# (nama index, tabel, kolom, predikat yang HARUS dilayani index itu)
#
# Catatan penting soal predikat: index trigram hanya melayani operasi yang
# cocok dengan ekspresi kolom polosnya. `COALESCE(col,'') ILIKE ...` atau
# `similarity(col, q) > x` TIDAK bisa memakai index apa pun, karena planner
# harus mengevaluasi fungsi per baris lebih dulu. Karena itu yang diuji di sini
# adalah predikat yang memang indexable — bukan seluruh rantai OR di
# fuzzy-search.ts (lihat laporan di akhir).
EXPECTED = [
    ("idx_device_model_gin", "Device", "model", '"Device".model ILIKE \'%xiaomi%\'', 'Device'),
    (
        "idx_device_canonical_name_gin",
        "Device",
        "canonical_name",
        '"Device".canonical_name ILIKE \'%xiaomi%\'',
        'Device',
    ),
    ("idx_device_slug_gin", "Device", "slug", '"Device".slug ILIKE \'%xiaomi%\'', 'Device'),
    ("idx_brand_name_gin", "Brand", "name", '"Brand".name ILIKE \'%xiaomi%\'', 'Brand'),
]

# Predikat yang secara desain TIDAK indexable. Dicatat supaya kalau suatu saat
# planner tiba-tiba melaporkan index dipakai untuk ini, kita tahu ada yang
# berubah — bukan supaya dianggap gagal.
NON_INDEXABLE = [
    ("similarity(col, q) > ambang", "fungsi skalar; harus ditulis `col % q` agar indexable"),
    (
        "COALESCE(col, '') ILIKE ...",
        "ekspresi terbungkus; harus `col ILIKE ...` (NULL tetap tidak cocok)",
    ),
    ("word_similarity(q, col) > ambang", "harus ditulis `col %> q` agar indexable"),
]


def psql(sql: str) -> tuple[int, str, str]:
    env = dict(os.environ)
    env.pop("DATABASE_URL", None)  # jangan biarkan URL SQLite induk menimpa
    env["PGPASSWORD"] = DB["password"]
    proc = subprocess.run(
        [
            "psql",
            "-h", DB["host"],
            "-p", str(DB["port"]),
            "-U", DB["user"],
            "-d", DB["name"],
            "-v", "ON_ERROR_STOP=1",
            "-c", sql,
        ],
        capture_output=True,
        text=True,
        env=env,
        timeout=120,
    )
    return proc.returncode, proc.stdout, proc.stderr


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--explain",
        action="store_true",
        help="juga buktikan index dipakai oleh plan query fuzzy-search.ts",
    )
    args = parser.parse_args()

    problems: list[str] = []

    rc, out, err = psql(
        """
        SELECT c.relname AS index_name,
               t.relname AS table_name,
               pg_get_indexdef(i.indexrelid) AS definition
        FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
        JOIN pg_class t ON t.oid = i.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('idx_device_model_gin',
                            'idx_device_canonical_name_gin',
                            'idx_device_slug_gin',
                            'idx_brand_name_gin')
        ORDER BY c.relname;
        """
    )
    if rc != 0:
        print(f"[GAGAL] query index error: {err.strip()}", file=sys.stderr)
        return 1

    found: dict[str, str] = {}
    for line in out.splitlines():
        parts = [p.strip() for p in line.split("|")]
        if len(parts) >= 3 and parts[0].startswith("idx_"):
            found[parts[0]] = parts[2]

    print("Index trigram yang diharapkan:")
    for name, table, column, _predicate, _relation in EXPECTED:
        if name not in found:
            print(f"  [HILANG] {name}  ({table}.{column})")
            problems.append(f"{name} tidak ada")
            continue
        definition = found[name]
        checks = {
            "gin": "using gin" in definition.lower(),
            "trgm": "gin_trgm_ops" in definition,
            "kolom": column in definition,
        }
        if all(checks.values()):
            print(f"  [OK]     {name}  ({table}.{column})")
        else:
            bad = ", ".join(k for k, v in checks.items() if not v)
            print(f"  [SALAH]  {name}  — tidak sesuai: {bad}")
            problems.append(f"{name} definisinya salah ({bad})")

    # Ekstensi harus tetap aktif; tanpa itu `similarity()` tidak akan resolve.
    rc, out, err = psql("SELECT extname FROM pg_extension WHERE extname = 'pg_trgm';")
    if rc != 0:
        problems.append(f"gagal cek ekstensi: {err.strip()}")
    elif "pg_trgm" not in out:
        print("  [HILANG] extension pg_trgm")
        problems.append("extension pg_trgm tidak aktif")
    else:
        print("  [OK]     extension pg_trgm")

    if args.explain:
        # enable_seqscan=off memaksa planner memilih index JIKA ada. Tapi itu
        # saja TIDAK cukup: tabel di sini punya index btree lain (mis.
        # `Device_canonical_name_idx`, `Brand_name_key`), dan planner bisa
        # "menang" dengan memindai index btree itu SELURUHNYA lalu memfilter
        # baris — plan-nya menyebut nama index, tetapi tanpa `Index Cond`.
        # Itu lolos pemeriksaan naif dan memberi kesan index trigram dipakai
        # padahal tidak. Karena itu indexscan/indexonlyscan juga dimatikan, dan
        # syarat lulus diperketat: harus ada baris `Index Cond`.
        print()
        print("Bukti planner memakai index (seqscan + indexscan dimatikan):")
        explain_env = (
            "SET enable_seqscan = off; "
            "SET enable_indexscan = off; "
            "SET enable_indexonlyscan = off; "
        )
        for name, table, column, predicate, _relation in EXPECTED:
            rc, out, err = psql(
                f'{explain_env}EXPLAIN SELECT 1 FROM "{table}" WHERE {predicate};'
            )
            if rc != 0:
                print(f"  [ERROR]  {name}: {err.strip().splitlines()[0][:120]}")
                problems.append(f"EXPLAIN gagal untuk {name}")
                continue
            lowered = out.lower()
            used = name.lower() in lowered
            has_index_cond = "index cond" in lowered
            if used and has_index_cond:
                print(f"  [OK]     {name} melayani {predicate}")
            elif used and not has_index_cond:
                # Inilah kegagalan yang paling menyesatkan: nama index muncul,
                # tapi tanpa Index Cond artinya seluruh index dipindai.
                print(
                    f"  [SALAH]  {name} dipindai penuh tanpa Index Cond "
                    f"— predikat tidak benar-benar indexable"
                )
                problems.append(f"{name} tidak memakai Index Cond")
            else:
                print(f"  [SALAH]  {name} TIDAK dipakai untuk {predicate}")
                problems.append(f"planner tidak memakai {name}")

    if NON_INDEXABLE:
        # Bukan kegagalan. Dicatat karena inilah alasan query gabungan di
        # fuzzy-search.ts tetap memakai Seq Scan pada kolom kanonik.
        print()
        print("Predikat yang secara desain TIDAK bisa memakai index:")
        for form, why in NON_INDEXABLE:
            print(f"  [INFO]   {form} — {why}")

    if problems:
        print()
        print("GAGAL:")
        for problem in problems:
            print(f"  - {problem}")
        print()
        print("Perbaiki dengan: npx prisma migrate deploy")
        print("(migrasi 20270101000001_trgm_brand_name_and_device_slug),")
        print("atau `prisma db push` menghapus index ini — jalankan ulang migrasi.")
        return 1

    print()
    print("Semua index trigram ada.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
