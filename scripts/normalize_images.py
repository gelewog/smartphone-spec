#!/usr/bin/env python3
"""
Normalisasi gambar produk hasil scrape phonedb: hapus latar putih yang
baked-in ke piksel JPEG, lalu simpan sebagai WebP transparan.

Kenapa perlu
------------
Sumber phonedb menyajikan foto produk dengan latar putih solid yang menyatu
ke dalam piksel JPEG (bukan sekadar background CSS). Tema gelap memakai
--img-bg = #16202e, sehingga setiap gambar tampil sebagai kotak putih terang
di tengah kartu gelap. Mengubah CSS tidak bisa memperbaikinya.

Algoritma
---------
1. Mask "near-white": min(R,G,B) >= threshold.
2. Flood-fill HANYA dari piksel tepi. Putih yang terkurung di dalam bodi
   perangkat (mis. ponsel putih) tidak ikut terhapus -> tidak ada lubang.
3. Alpha diberi feather agar tepi halus (anti-alias).
4. Decontamination: piksel semi-transparan di tepi masih membawa putih dari
   komposit aslinya; RGB dikembalikan ke warna objek sehingga tidak muncul
   halo putih saat ditempel di latar gelap.
5. Trim ke bounding box konten (opsional).

Format keluaran: WebP (alpha) — ukurannya ~0.9x JPEG asli, jauh lebih kecil
daripada PNG (~5x).

Pemakaian
---------
  python3 scripts/normalize_images.py                    # dry-run, tulis ke /tmp
  python3 scripts/normalize_images.py --apply            # tulis .webp
  python3 scripts/normalize_images.py --apply --jobs 8   # paralel
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
from collections import deque
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

MASK_MAX_SIDE = 320       # resolusi kerja untuk mask
WHITE_THRESHOLD = 235     # min(R,G,B) >= ini dianggap near-white (mode statis)
FEATHER_RADIUS = 0.8      # blur alpha (px) untuk anti-alias tepi
TRIM_ALPHA = 8            # alpha minimum yang dianggap konten saat trim
TRIM_PAD_RATIO = 0.02     # padding relatif terhadap sisi konten
MIN_COVERAGE = 0.01       # di bawah ini: tidak ada background berarti
MAX_COVERAGE = 0.97       # di atas ini: kemungkinan halaman error / blank
WEBP_QUALITY = 90
WEBP_METHOD = 4           # 0..6; 6 paling kecil tapi jauh lebih lambat
TOL_MIN = 14              # toleransi warna minimum terhadap warna background
TOL_MAX = 46              # toleransi maksimum (background bergradasi)
TOL_SPREAD_GAIN = 2.5     # seberapa agresif toleransi mengikuti sebaran border
BG_MIN_LUMA = 150         # hanya background lebih terang dari ini yang dibuang
LEAK_RATIO = 0.15         # rasio maksimum piksel "mirip bg" yang terkurung
FALLBACK_WHITE_TOL = 24   # toleransi fallback background putih murni
FALLBACK_LEAK_RATIO = 0.35  # ambang bocor yang lebih longgar untuk fallback
MAX_REMOVE_RATIO = 0.85   # jangan sapu lebih dari ini; sisanya objek


def _white_mask(arr: np.ndarray, threshold: int) -> np.ndarray:
    """True di piksel 'near-white' (semua kanal >= threshold)."""
    return arr.min(axis=2) >= threshold


def _estimate_bg(arr: np.ndarray) -> tuple[np.ndarray, float]:
    """Perkirakan warna background dari cincin piksel tepi.

    Mengembalikan (warna_median_per_kanal, toleransi). Toleransi mengikuti
    sebaran warna border: border yang seragam (putih murni) menghasilkan
    toleransi ketat, sehingga bodi perangkat terang tidak ikut terhapus.
    """
    h, w = arr.shape[:2]
    ring = max(1, round(min(h, w) * 0.02))
    border = np.concatenate(
        [
            arr[:ring].reshape(-1, 3),
            arr[-ring:].reshape(-1, 3),
            arr[:, :ring].reshape(-1, 3),
            arr[:, -ring:].reshape(-1, 3),
        ]
    ).astype(np.float32)
    bg = np.median(border, axis=0)
    spread = float(np.median(np.abs(border - bg)))
    tol = float(np.clip(3.0 + TOL_SPREAD_GAIN * spread, TOL_MIN, TOL_MAX))
    return bg, tol


def _bg_mask(arr: np.ndarray, bg: np.ndarray, tol: float) -> np.ndarray:
    """True di piksel yang warnanya mirip background (semua kanal)."""
    diff = np.abs(arr.astype(np.float32) - bg)
    return (diff <= tol).all(axis=2)


def _tol_ladder(tol0: float) -> list[float]:
    """Kandidat toleransi, dari longgar ke ketat, tanpa duplikat."""
    out: list[float] = []
    for t in (tol0, tol0 * 0.6, tol0 * 0.4, TOL_MIN):
        t = max(TOL_MIN, round(t, 2))
        if t not in out:
            out.append(t)
    return out


def _segment(arr: np.ndarray, bg: np.ndarray, tol0: float):
    """Cari toleransi terlonggar yang tidak 'memakan' bodi perangkat.

    Untuk tiap kandidat toleransi: bangun mask mirip-background, flood-fill
    dari tepi, lalu ukur dua hal:
      * coverage -> bagian yang benar-benar background,
      * enclosed -> piksel mirip-background yang TERKURUNG (tidak terjangkau
        dari tepi). Nilai besar berarti flood-fill mulai menembus bodi
        perangkat (mis. ponsel putih), jadi toleransi harus diketatkan.

    Mengembalikan (mask, bg_region, coverage, tol_terpakai) atau None bila
    semua kandidat masih bocor.
    """
    for tol in _tol_ladder(tol0):
        mask = _bg_mask(arr, bg, tol)
        region = _flood_from_border(mask)
        coverage = float(region.mean())
        if coverage < MIN_COVERAGE:
            continue
        enclosed = float((mask & ~region).mean())
        if enclosed <= LEAK_RATIO:
            return mask, region, coverage, tol

    # Fallback terakhir: background putih murni dengan toleransi ketat. Bodi
    # perangkat yang berwarna putih pun hampir selalu memiliki shading/tepi
    # (nilai < 235), sehingga hanya latar benar-benar putih yang tersapu.
    white = np.array([255.0, 255.0, 255.0], dtype=np.float32)
    mask = _bg_mask(arr, white, FALLBACK_WHITE_TOL)
    region = _flood_from_border(mask)
    coverage = float(region.mean())
    if coverage >= MIN_COVERAGE:
        enclosed = float((mask & ~region).mean())
        if enclosed <= FALLBACK_LEAK_RATIO:
            return mask, region, coverage, FALLBACK_WHITE_TOL
    return None


def _flood_from_border(mask: np.ndarray) -> np.ndarray:
    """BFS dari seluruh piksel tepi yang termasuk mask.

    Mengembalikan region background yang TERHUBUNG ke tepi gambar. Putih yang
    terkurung (mis. badan ponsel putih) sengaja tidak ikut, karena tidak
    terjangkau dari tepi.
    """
    h, w = mask.shape
    out = np.zeros((h, w), dtype=bool)
    q: deque[int] = deque()
    flat_mask = mask.ravel()
    flat_out = out.ravel()

    def push(idx: int) -> None:
        if flat_mask[idx] and not flat_out[idx]:
            flat_out[idx] = True
            q.append(idx)

    for x in range(w):
        push(x)
        push((h - 1) * w + x)
    for y in range(h):
        push(y * w)
        push(y * w + w - 1)

    while q:
        idx = q.popleft()
        y, x = divmod(idx, w)
        if y > 0:
            push(idx - w)
        if y + 1 < h:
            push(idx + w)
        if x > 0:
            push(idx - 1)
        if x + 1 < w:
            push(idx + 1)
    return out


def _decontaminate(rgb: np.ndarray, alpha: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Kembalikan warna asli objek pada piksel semi-transparan.

    Piksel tepi adalah komposit objek di atas warna background:
        observed = alpha*true + (1-alpha)*bg
    sehingga true = (observed - (1-alpha)*bg) / alpha.
    Tanpa ini, tepi objek menyisakan halo (putih/abu) di tema gelap.
    """
    a = (alpha.astype(np.float32) / 255.0)[..., None]
    obs = rgb.astype(np.float32)
    bgf = bg.astype(np.float32)[None, None, :]
    safe = np.maximum(a, 1e-3)
    true = (obs - (1.0 - a) * bgf) / safe
    out = np.where(a > 0.02, true, obs)
    return np.clip(out, 0, 255).astype(np.uint8)


def remove_background(
    src: str,
    dst: str,
    threshold: int = WHITE_THRESHOLD,
    trim: bool = True,
) -> dict:
    """Proses satu gambar. Mengembalikan statistik singkat."""
    im = Image.open(src).convert("RGB")
    w, h = im.size

    scale = MASK_MAX_SIDE / max(w, h)
    if scale < 1:
        sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
        small = im.resize((sw, sh), Image.LANCZOS)
    else:
        sw, sh = w, h
        small = im

    arr = np.asarray(small)
    bg_color, tol = _estimate_bg(arr)

    def _save(img: Image.Image) -> None:
        img.save(dst, "WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)

    def _skip(reason: str, cov: float = 0.0) -> dict:
        # Tidak menulis apa pun: file .jpg asli tetap dipakai apa adanya, jadi
        # tidak ada re-encode lossy yang tidak perlu.
        return {"skipped": True, "reason": reason, "coverage": round(cov, 4),
                "trimmed": False, "size": im.size}

    # Hanya background TERANG yang perlu dibuang: di tema gelap, latar gelap
    # justru menyatu dengan panel. Foto dengan latar gelap (mis. render malam)
    # dibiarkan utuh agar tidak kehilangan konteks.
    if float(bg_color.min()) < BG_MIN_LUMA:
        return _skip("bg-too-dark")

    seg = _segment(arr, bg_color, tol)
    if seg is None:
        return _skip("leak")
    _mask, bg_small, coverage, tol_used = seg

    # Pengaman akhir: kalau yang "tersapu" hampir seluruh frame, hampir pasti
    # flood-fill sudah menembus bodi perangkat. Biarkan gambar apa adanya
    # daripada tampil bolong di katalog.
    if coverage > MAX_REMOVE_RATIO:
        return _skip(f"too-much({coverage:.2f})", coverage)

    bg_img = Image.fromarray((bg_small * 255).astype(np.uint8), mode="L")
    if (sw, sh) != (w, h):
        bg_img = bg_img.resize((w, h), Image.LANCZOS)
    if FEATHER_RADIUS > 0:
        bg_img = bg_img.filter(ImageFilter.GaussianBlur(FEATHER_RADIUS))

    alpha = (255 - np.asarray(bg_img)).astype(np.uint8)
    rgb = _decontaminate(np.asarray(im), alpha, bg_color)
    out = Image.fromarray(np.dstack([rgb, alpha]), mode="RGBA")

    trimmed = False
    if trim:
        ys, xs = np.where(alpha > TRIM_ALPHA)
        if ys.size and xs.size:
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            pad = round(max(x1 - x0, y1 - y0) * TRIM_PAD_RATIO)
            ny0, nx0 = max(0, y0 - pad), max(0, x0 - pad)
            ny1, nx1 = min(h, y1 + pad), min(w, x1 + pad)
            if (nx0, ny0, nx1, ny1) != (0, 0, w, h):
                out = out.crop((nx0, ny0, nx1, ny1))
                trimmed = True

    _save(out)
    return {"skipped": False, "coverage": round(coverage, 4),
            "trimmed": trimmed, "size": out.size}


def _worker(job: tuple[str, str, bool]) -> tuple[str, dict]:
    src, dst, apply = job
    try:
        return os.path.basename(src), remove_background(src, dst)
    except Exception as e:  # satu file rusak tidak boleh menggagalkan batch
        return os.path.basename(src), {"error": f"{type(e).__name__}: {e}"}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="*")
    ap.add_argument("--apply", action="store_true", help="tulis hasil (default dry-run)")
    ap.add_argument("--outdir", default=None)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--threshold", type=int, default=WHITE_THRESHOLD)
    ap.add_argument("--jobs", type=int, default=min(8, os.cpu_count() or 1))
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    files = args.files or sorted(glob.glob("public/uploads/*.jpg"))
    if args.limit:
        files = files[: args.limit]

    # Batasi keluaran ke dalam public/ dan nama file ke basename, agar argumen
    # CLI tidak bisa dipakai menulis ke luar area aset.
    root = os.path.abspath("public")
    outdir = os.path.abspath(args.outdir or os.path.join(root, "uploads"))
    if not (outdir == root or outdir.startswith(root + os.sep)):
        print(f"REFUSED: --outdir harus di dalam {root}", file=sys.stderr)
        return 2
    os.makedirs(outdir, exist_ok=True)

    def dst_for(p: str) -> str:
        # Ambil basename lalu validasi ketat: hanya nama file aset yang sah.
        stem = os.path.basename(p).rsplit(".", 1)[0]
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,180}", stem):
            raise ValueError(f"nama file tidak valid: {stem!r}")
        safe = f"{stem}.webp"
        chosen = outdir if args.apply else "/tmp/bgtest"
        final = os.path.abspath(os.path.join(chosen, safe))
        if os.path.dirname(final) != os.path.abspath(chosen):
            raise ValueError(f"path keluar dari direktori tujuan: {final}")
        return final

    os.makedirs("/tmp/bgtest", exist_ok=True)
    jobs = []
    for f in files:
        try:
            jobs.append((f, dst_for(f), args.apply))
        except ValueError as e:
            print(f"SKIP {f}: {e}", file=sys.stderr)

    stats = {"ok": 0, "trimmed": 0, "skipped": 0, "error": 0}
    reasons: dict[str, int] = {}
    converted: list[str] = []
    with ProcessPoolExecutor(max_workers=max(1, args.jobs)) as ex:
        for name, st in ex.map(_worker, jobs, chunksize=8):
            if "error" in st:
                stats["error"] += 1
                print(f"ERROR {name}: {st['error']}", file=sys.stderr)
                continue
            if st["skipped"]:
                stats["skipped"] += 1
                key = str(st.get("reason", "?")).split("(")[0]
                reasons[key] = reasons.get(key, 0) + 1
            else:
                stats["ok"] += 1
                converted.append(name.rsplit(".", 1)[0] + ".webp")
                if st.get("trimmed"):
                    stats["trimmed"] += 1
            if not args.quiet and not args.apply:
                print(f"{name[:44]:46} {st}")

    print(f"SUMMARY ok={stats['ok']} trimmed={stats['trimmed']} "
          f"skipped={stats['skipped']} error={stats['error']}")
    if reasons:
        detail = " ".join(f"{k}={v}" for k, v in sorted(reasons.items(), key=lambda x: -x[1]))
        print(f"SKIPPED: {detail}")

    # Manifest: daftar file yang BENAR-BENAR menghasilkan .webp. Dipakai untuk
    # memperbarui kolom imageUrl/images di database tanpa menebak-nebak, karena
    # file yang dilewati tetap memakai .jpg aslinya.
    if args.apply:
        manifest = os.path.join(outdir, "normalized.json")
        with open(manifest, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "generated": len(converted),
                    "files": sorted(converted),
                },
                fh,
                indent=1,
            )
        print(f"MANIFEST: {manifest} ({len(converted)} file)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
