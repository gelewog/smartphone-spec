#!/usr/bin/env python3
"""Audit: tampilkan semua header yang di-scrap dari phonedb.net detail page."""

import json
import os

HERE = "/home/gelewog/workspace/livechat-ai-vanilla/projects/smartphone-spec/scripts"
DATA_FILE = os.path.join(HERE, "phonedb_data.json")

with open(DATA_FILE, encoding="utf-8") as f:
    data = json.load(f)

all_headers = {}
for rec in data:
    specs = rec.get("specs", {})
    for k in specs:
        all_headers.setdefault(k, []).append(specs[k])

print(f"Total records: {len(data)}")
print(f"Unique headers scraped: {len(all_headers)}")
print()

# Header yang SUDAH dipetakan ke DB (dari mapDevice)
mapped = {
    "Dimensions",
    "Height",
    "Width",
    "Depth",
    "Supported Cellular Networks",
    "Sec. Supported Cellular Networks:",
    "Resolution",
    "Display Diagonal",
    "Display Type",
    "Display Refresh Rate",
    "Application processor, Chipset:",
    "CPU",
    "Platform",
    "CPU Clock",
    "Graphical Controller",
    "GPU Clock:",
    "Operating System",
    "Software Environment:",
    "RAM Capacity (converted)",
    "Operative Memory:",
    "Non-volatile Memory Capacity (converted)",
    "Non-volatile Memory:",
    "Number of effective pixels",
    "Camera Image Sensor",
    "Secondary Camera Number of pixels",
    "Secondary Camera Sensor",
    "Video Recording",
    "Secondary Video Recording",
    "Nominal Battery Capacity",
    "Max. Charging Power",
    "Wireless LAN",
    "Bluetooth",
    "USB",
    "USB Services",
    "Wireless Services",
    "Communication Interfaces:",
    "Sec. Supported Cellular Data Links",
    "SIM Card Slot",
    "Sec. SIM Card Slot",
    "Protection from liquids",
    "Ingress Protection:",
    "Mass",
    "Weight",
    "Released",
    "Announced",
}

print("=" * 80)
print("HEADER YANG SUDAH DIPETAMAKAN KE DATABASE:")
print("=" * 80)
for h in sorted(mapped):
    if h in all_headers:
        vals = [v for v in all_headers[h] if v]
        pct = len(vals) / len(data) * 100 if data else 0
        sample = vals[0][:60] if vals else "(kosong)"
        print(f"  [OK] {h:<45} | fill={pct:.1f}% | {sample}")
    else:
        print(f"  [NO DATA] {h}")

print()
print("=" * 80)
print("HEADER TIDAK DIPETAMAKAN (93 fields ter-scrap tapi tidak masuk DB):")
print("=" * 80)
unmapped = sorted([h for h in all_headers if h not in mapped])
for h in unmapped:
    vals = [v for v in all_headers[h] if v]
    pct = len(vals) / len(data) * 100 if data else 0
    sample = vals[0][:60] if vals else "(kosong)"
    print(f"  [?] {h:<45} | fill={pct:.1f}% | {sample}")

# Kategorikan unmapped
categories = {}
for h in unmapped:
    hl = h.lower()
    if any(x in hl for x in ["camera", "aux", "secondary", "aperture", "zoom", "focal", "sensor"]):
        categories.setdefault("📷 Kamera (multi-lens)", []).append(h)
    elif any(x in hl for x in ["battery", "charging", "power"]):
        categories.setdefault("🔋 Baterai & Charging", []).append(h)
    elif any(
        x in hl for x in ["nfc", "bluetooth", "wireless", "cellular", "band", "data link", "sim"]
    ):
        categories.setdefault("📡 Konektivitas", []).append(h)
    elif any(x in hl for x in ["wifi", "lan"]):
        categories.setdefault("📶 WiFi", []).append(h)
    elif any(
        x in hl
        for x in [
            "display",
            "screen",
            "bezel",
            "hole",
            "notch",
            "utilization",
            "pixel density",
            "touchscreen",
        ]
    ):
        categories.setdefault("🖥️ Display", []).append(h)
    elif any(
        x in hl for x in ["protection", "ingress", "scratch", "ceramic", "immersion", "solid"]
    ):
        categories.setdefault("🛡️ Proteksi & Ketahanan", []).append(h)
    elif any(x in hl for x in ["sar", "head", "body"]):
        categories.setdefault("☢️ SAR", []).append(h)
    elif any(x in hl for x in ["gps", "glonass", "galileo", "beidou", "satellite", "navigation"]):
        categories.setdefault("🧭 GPS & Navigasi", []).append(h)
    elif any(
        x in hl
        for x in [
            "sensors",
            "accelerometer",
            "gyroscope",
            "compass",
            "ir",
            "microphone",
            "loudspeaker",
            "flash",
        ]
    ):
        categories.setdefault("🎤 Sensor & Hardware Tambahan", []).append(h)
    elif any(
        x in hl for x in ["price", "market", "country", "region", "operator", "mobile operator"]
    ):
        categories.setdefault("💰 Harga & Pasar", []).append(h)
    elif any(
        x in hl
        for x in [
            "ram type",
            "memory interface",
            "battery cells",
            "nominal battery energy",
            "nominal battery voltage",
        ]
    ):
        categories.setdefault("⚙️ Detail Teknis Komponen", []).append(h)
    elif any(
        x in hl
        for x in [
            "talk time",
            "estimated battery life",
            "software extras",
            "complementary",
            "general extras",
        ]
    ):
        categories.setdefault("📦 Fitur & Pengalaman Pengguna", []).append(h)
    else:
        categories.setdefault("📋 Lainnya", []).append(h)

print()
print("=" * 80)
print("KATEGORIZASI UNMAPPED HEADERS:")
print("=" * 80)
for cat, headers in sorted(categories.items()):
    print(f"\n{cat} ({len(headers)} fields):")
    for h in sorted(headers):
        print(f"  - {h}")
