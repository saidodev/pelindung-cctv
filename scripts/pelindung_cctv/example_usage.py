#!/usr/bin/env python3
"""Contoh penggunaan klien API CCTV Kota Bandung.

Jalankan dari root proyek:
    python3 scripts/pelindung_cctv/example_usage.py

Atau dari direktori scripts:
    python3 pelindung_cctv/example_usage.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

# Pastikan modul api_client dapat diimpor saat dijalankan langsung.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from api_client import fetch_cctvs, write_csv, write_json  # noqa: E402


def main() -> int:
    records = fetch_cctvs()
    print(f"Total CCTV: {len(records)}")

    unique_ids = {record.id for record in records}
    print(f"ID unik   : {len(unique_ids)}")
    print()

    for record in records[:2]:
        print(json.dumps(record.to_dict(), ensure_ascii=False, indent=2))
        print()

    # Contoh field turunan yang sudah dibersihkan:
    sample = records[0]
    print("Contoh pembersihan:")
    print("  nama bersih   :", sample.cctv_name_clean)
    print("  dinas bersih  :", sample.dinas_clean)
    print("  koordinat     :", sample.lat_value, sample.lng_value)
    print("  stream URL    :", sample.stream_url)
    print()

    # Opsi: tulis ulang data ke folder data/ proyek.
    project_root = Path(__file__).resolve().parents[2]
    data_dir = project_root / "data"
    if "--write" in sys.argv:
        write_json(records, data_dir / "cctvs.json")
        write_csv(records, data_dir / "cctvs.csv")
        print(f"Data ditulis ke {data_dir}")
    else:
        print("Tips: tambahkan --write untuk menulis data/cctvs.json dan data/cctvs.csv")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
