#!/usr/bin/env python3
"""Scrape phonedb.net berdasarkan rentang ID.

Tidak ada daftar perangkat yang di-hardcode: perangkat ditemukan dengan
menelusuri ID numerik phonedb.net (ID berurutan). Setiap perangkat disimpan
lengkap dengan spesifikasi, gambar utama, dan SELURUH gallery-nya.

Output:
  scripts/phonedb_data.json   — daftar perangkat (digabung antar-run, per ID)
  scripts/qa/scrape_cursor.json — posisi ID terakhir (agar cron melanjutkan)
  public/uploads/<slug>.jpg, <slug>_1.jpg, ... — gambar + gallery, disajikan web

Dijalankan otomatis oleh scripts/run_phonedb_scrape.sh (cron mingguan).
"""
import html
import json
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request

UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
BASE = "https://phonedb.net/"
HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)

# Gambar disimpan di public/uploads agar bisa disajikan oleh route
# /uploads/[...path] (lihat src/app/(site)/uploads/[...path]/route.ts).
IMGDIR = os.path.join(PROJECT, "public", "uploads")
os.makedirs(IMGDIR, exist_ok=True)

DATA_FILE = os.path.join(HERE, "phonedb_data.json")
QA_DIR = os.path.join(HERE, "qa")
CURSOR_FILE = os.path.join(QA_DIR, "scrape_cursor.json")
os.makedirs(QA_DIR, exist_ok=True)

# Intermediate CA phonedb.net (server tidak mengirimkannya). Dipakai agar
# verifikasi TLS TETAP AKTIF — bukan dengan mematikan verifikasi.
CA_FILE = os.path.join(PROJECT, "certs", "rapidssl-g5-intermediate.pem")

# Rentang & batas per run (bisa dioverride lewat environment).
START_ID = int(os.environ.get("PHONEDB_START_ID", "1"))
MAX_IDS = int(os.environ.get("PHONEDB_MAX_IDS", "200"))
# Jeda antar request agar tidak membebani server sumber.
DELAY = float(os.environ.get("PHONEDB_DELAY", "1.0"))

# token yang menandakan hasil bukan ponsel (tablet / jam / dll.)
NONPHONE = {"pad", "watch", "tablet", "band", "buds", "book", "laptop", "tv"}


def _tls_context():
    ctx = ssl.create_default_context()
    if os.path.exists(CA_FILE):
        ctx.load_verify_locations(cafile=CA_FILE)
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


CTX = _tls_context()


def fetch(url, data=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, context=CTX, timeout=40) as r:
        return r.read()


def _norm_tokens(s):
    s = re.sub(r"[()]", " ", s.lower())
    return [t for t in re.split(r"[^a-z0-9+]+", s) if t]


def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s or "device"


def search(query):
    """Cari perangkat berdasarkan nama. Dipakai untuk impor manual/ad-hoc."""
    body = urllib.parse.urlencode({"search_exp": query}).encode()
    h = fetch(BASE + "index.php?m=device&s=list", data=body).decode("utf-8", "replace")
    target = _norm_tokens(query)
    cands = []
    for m in re.finditer(
        r'<a[^>]+href="(index\.php\?m=device&id=\d+&c=[^"]+?)"[^>]*>(.*?)</a>', h, re.S
    ):
        href, txt = m.group(1), re.sub(r"<[^>]+>", "", m.group(2)).strip()
        if not txt or "detailed" in href:
            continue
        toks = _norm_tokens(txt)
        tokset = set(toks)
        if not all(t in tokset for t in target):
            continue
        extra = len(toks) - len(set(target))
        nonphone = 1 if (tokset & NONPHONE) else 0
        cands.append((nonphone, extra, len(txt), BASE + html.unescape(href)))
    if not cands:
        return None
    cands.sort(key=lambda x: (x[0], x[1], x[2]))
    return cands[0][3]


def parse_specs(h):
    out = {}
    for row in re.findall(r"<tr>(.*?)</tr>", h, re.S):
        m = re.search(r"<strong>(.*?)</strong>", row, re.S)
        if not m:
            continue
        label = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip().rstrip(":")
        tds = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if len(tds) < 2:
            continue
        val = re.sub(r"<[^>]+>", " ", tds[-1])
        val = re.sub(r"\s+", " ", html.unescape(val)).strip()
        if label and val and label not in out:
            out[label] = val
    return out


def parse_price(h):
    """Ambil harga + MATA UANGNYA dari halaman detail.

    Kenapa terpisah dari `parse_specs()`: di HTML phonedb.net, baris "Price"
    hanya berisi angka ("1949"), sedangkan kode mata uangnya ada di <tr>
    BERIKUTNYA ("GBP"). `parse_specs()` hanya menyimpan pasangan label->nilai
    pada baris yang sama, jadi mata uangnya selalu hilang — dan harga tanpa
    mata uang tidak bisa dipakai: 1949 GBP dan 1949 IDR berbeda 300x.

    Mengembalikan dict:
      {"amount": 1949.0, "currency": "GBP", "raw": "1949 GBP"}
    atau None bila perangkat tidak mencantumkan harga sama sekali (umum untuk
    perangkat lama — bukan kegagalan, jadi tidak dianggap error).
    """
    rows = re.findall(r"<tr>(.*?)</tr>", h, re.S)
    for i, row in enumerate(rows):
        m = re.search(r"<strong>\s*Price\s*</strong>", row, re.I)
        if not m:
            continue

        # Nilai baris ini = angkanya.
        tds = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if not tds:
            continue
        amount_txt = re.sub(r"<[^>]+>", " ", tds[-1])
        amount_txt = re.sub(r"\s+", " ", html.unescape(amount_txt)).strip()
        amount_m = re.search(r"\d[\d\s.,]*", amount_txt)
        if not amount_m:
            continue

        # Kode mata uang ada di baris setelahnya. Pindai maksimum 2 baris ke
        # depan: satu baris pembungkus kosong kadang disisipkan.
        currency = ""
        for nxt in rows[i + 1:i + 3]:
            cells = re.findall(r"<td[^>]*>(.*?)</td>", nxt, re.S)
            for cell in cells:
                txt = re.sub(r"<[^>]+>", " ", cell)
                txt = re.sub(r"\s+", " ", html.unescape(txt)).strip()
                cm = re.fullmatch(r"([A-Z]{3})", txt)
                if cm:
                    currency = cm.group(1)
                    break
            if currency:
                break

        raw_amount = amount_m.group(0).strip()
        # "1,949" / "1 949" -> 1949. Koma diperlakukan sebagai pemisah ribuan.
        try:
            amount = float(re.sub(r"[^0-9.]", "", raw_amount.replace(",", "")))
        except ValueError:
            continue
        if amount <= 0:
            continue

        return {
            "amount": amount,
            "currency": currency,
            "raw": (raw_amount + (" " + currency if currency else "")).strip(),
        }
    return None


def find_images(h):
    """Semua gambar di halaman detail (utama + gallery), urut tanpa duplikat."""
    imgs = re.findall(r'src="(img/[^"]+\.(?:jpg|jpeg|png))"', h)
    seen, res = set(), []
    for i in imgs:
        if i not in seen:
            seen.add(i)
            res.append(BASE + i)
    return res


def download_gallery(imgs, slug, rec):
    """Unduh SEMUA gambar (utama + gallery), simpan sebagai slug_N.ext.

    Mengembalikan daftar path yang berhasil disimpan. Gambar pertama dicatat
    sebagai image_file/image_bytes pada `rec`.
    """
    saved = []
    for i, img in enumerate(imgs):
        try:
            data = fetch(img)
            ext = os.path.splitext(img)[1] or ".jpg"
            name = slug + ("" if i == 0 else f"_{i}") + ext
            path = os.path.join(IMGDIR, name)
            with open(path, "wb") as f:
                f.write(data)
            saved.append(path)
            if i == 0:
                rec["image_file"] = path
                rec["image_bytes"] = len(data)
        except Exception as e:  # unduhan gagal tidak boleh menggagalkan perangkat
            rec.setdefault("image_errors", []).append({"img": img, "error": repr(e)})
    return saved


def is_device_page(h):
    if re.search(r"Error 404: not found", h, re.I):
        return False
    return bool(re.search(r"<title>[^<]*\|\s*Device Specs\s*\|\s*PhoneDB", h, re.I))


def parse_detail_name(h):
    t = re.search(r"<title>(.*?)</title>", h, re.S)
    if not t:
        return None
    name = html.unescape(re.sub(r"<[^>]+>", " ", t.group(1)))
    name = re.sub(r"\s*\|\s*Device Specs\s*\|\s*PhoneDB\s*$", "", name.strip(), flags=re.I)
    name = re.sub(r"\s+", " ", name).strip()
    return name or None


def parse_detail_slug(h):
    m = re.search(r'property="og:url"\s+content="[^"]*?[?&](?:amp;)?c=([^"&]+)"', h, re.I)
    if m:
        return html.unescape(m.group(1))
    m = re.search(r"[?&](?:amp;)?c=([a-z0-9_\-]+)", h, re.I)
    return html.unescape(m.group(1)) if m else ""


def scrape_by_id(device_id):
    """Ambil satu perangkat via ID. Mengembalikan None bila ID tidak menunjuk perangkat."""
    url = f"{BASE}index.php?m=device&id={device_id}"
    h = fetch(url).decode("utf-8", "replace")
    if not is_device_page(h):
        return None

    name = parse_detail_name(h)
    if not name:
        return None

    specs = parse_specs(h)
    brand = specs.get("Brand") or name.split(" ")[0]
    slug = parse_detail_slug(h) or slugify(name)

    rec = {
        "phonedb_id": device_id,
        "slug": slug,
        "brand": brand,
        "model": name,
        "device_url": url,
        "title": name,
        "specs": specs,
        # Harga + mata uang. None = perangkat tidak mencantumkan harga.
        "price": parse_price(h),
    }
    imgs = find_images(h)
    rec["images"] = imgs
    saved = download_gallery(imgs, slug, rec)
    rec["gallery_files"] = saved
    rec["gallery_count"] = len(saved)
    return rec


def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def load_cursor():
    data = load_json(CURSOR_FILE, {})
    try:
        return int(data.get("next_id", START_ID))
    except Exception:
        return START_ID


def save_cursor(next_id):
    tmp = CURSOR_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"next_id": next_id, "updated": time.strftime("%Y-%m-%dT%H:%M:%S%z")}, f, indent=2)
    os.replace(tmp, CURSOR_FILE)


def merge_records(existing, new_records):
    """Gabungkan hasil run baru ke penyimpanan lama, dikunci per phonedb_id."""
    by_id = {}
    for r in existing:
        key = r.get("phonedb_id") or r.get("slug")
        if key is not None:
            by_id[key] = r
    for r in new_records:
        key = r.get("phonedb_id") or r.get("slug")
        if key is not None:
            by_id[key] = r
    return sorted(by_id.values(), key=lambda r: (r.get("phonedb_id") or 0))


def main():
    existing = load_json(DATA_FILE, [])
    if not isinstance(existing, list):
        existing = []

    cursor = load_cursor()
    # Posisi tepat setelah perangkat terakhir yang berhasil dibaca. Dipakai
    # untuk memundurkan cursor bila run berhenti karena deretan ID kosong,
    # agar ekor kosong tidak "termakan" (lihat komentar di akhir loop).
    last_ok_cursor = cursor
    print(f"START id={cursor} max_ids={MAX_IDS} delay={DELAY}s")

    new_records = []
    processed = 0
    empty_streak = 0

    while processed < MAX_IDS:
        device_id = cursor
        try:
            rec = scrape_by_id(device_id)
        except Exception as e:
            print(f"ERR id={device_id} {e!r}")
            cursor += 1
            processed += 1
            time.sleep(DELAY)
            continue

        if rec is None:
            # ID kosong. Beberapa ID kosong berurutan = akhir rentang data.
            empty_streak += 1
            cursor += 1
            processed += 1
            print(f"MISS id={device_id}")
            if empty_streak >= 50:
                print(f"STOP: {empty_streak} ID kosong berurutan, akhir data tercapai.")
                break
            time.sleep(DELAY)
            continue

        empty_streak = 0
        new_records.append(rec)
        cursor += 1
        processed += 1
        last_ok_cursor = cursor
        print(
            f"OK   id={device_id} {rec['slug']} | specs={len(rec['specs'])} "
            f"| imgs={rec['gallery_count']}"
        )
        time.sleep(DELAY)

    merged = merge_records(existing, new_records)
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2, ensure_ascii=False)
    # Bila run berhenti karena deretan ID kosong (akhir data), jangan simpan
    # `cursor` yang sudah melewati ekor kosong — kalau disimpan, perangkat baru
    # yang terbit pada ID setelah ekor itu tidak akan pernah terbaca. Mundurkan
    # ke posisi tepat setelah perangkat terakhir yang berhasil dibaca.
    save_cursor(last_ok_cursor if empty_streak >= 50 else cursor)

    print(f"WROTE {DATA_FILE} ({len(merged)} perangkat) | cursor -> {cursor}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
