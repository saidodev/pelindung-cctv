"""Klien API untuk daftar CCTV Kota Bandung (pelindung.bandung.go.id).

Endpoint ditemukan dari bundle JavaScript situs:
    GET https://pelindung.bandung.go.id:8443/api/cek

Hanya menggunakan pustaka standar Python (stdlib).
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE_URL = "https://pelindung.bandung.go.id:8443"
CCTV_ENDPOINT = f"{BASE_URL}/api/cek"
DEFAULT_TIMEOUT = 30.0
USER_AGENT = "pelindung-cctv-client/1.0 (Milestone 1 data extraction)"

FIELD_NAMES: tuple[str, ...] = (
    "id",
    "cctv_name",
    "lat",
    "lng",
    "stream_cctv",
    "dinas",
)


class CCTVAPIError(RuntimeError):
    """Kesalahan saat mengambil atau memvalidasi data dari API CCTV."""


@dataclass(frozen=True)
class CCTV:
    """Satu kamera CCTV seperti dikembalikan oleh endpoint /api/cek.

    Nilai disimpan persis seperti yang diberikan API (termasuk whitespace dan
    koordinat kosong). Gunakan properti pembantu untuk nilai yang sudah
    dibersihkan/dinormalisasi.
    """

    id: str
    cctv_name: str
    lat: str
    lng: str
    stream_cctv: str
    dinas: str

    # Properti turunan (tidak ikut diserialisasi ke JSON/CSV mentah)
    @property
    def cctv_name_clean(self) -> str:
        return self.cctv_name.replace("\xa0", " ").strip()

    @property
    def dinas_clean(self) -> str:
        return self.dinas.strip()

    @property
    def lat_value(self) -> float | None:
        return _parse_coordinate(self.lat)

    @property
    def lng_value(self) -> float | None:
        return _parse_coordinate(self.lng)

    @property
    def has_valid_coordinates(self) -> bool:
        return self.lat_value is not None and self.lng_value is not None

    @property
    def stream_url(self) -> str:
        """URL stream yang diperbaiki (mis. `https:/` -> `https://`)."""
        url = self.stream_cctv.strip()
        if url.startswith("https:/") and not url.startswith("https://"):
            return "https://" + url[len("https:/"):]
        return url

    def to_dict(self) -> dict[str, str]:
        """Representasi dict dengan field asli API (tanpa normalisasi)."""
        return {name: getattr(self, name) for name in FIELD_NAMES}


def _parse_coordinate(value: str) -> float | None:
    try:
        text = value.strip()
        if not text:
            return None
        return float(text)
    except (AttributeError, TypeError, ValueError):
        return None


def _validate_record(raw: Any, index: int) -> CCTV:
    if not isinstance(raw, dict):
        raise CCTVAPIError(f"Record #{index} bukan object JSON: {type(raw).__name__}")
    missing = [name for name in FIELD_NAMES if name not in raw]
    extra = sorted(set(raw) - set(FIELD_NAMES))
    if missing:
        raise CCTVAPIError(f"Record #{index} tidak memiliki field: {missing}")
    if extra:
        # Tetap simpan data; laporkan lewat pesan agar field baru tidak hilang diam-diam.
        raise CCTVAPIError(f"Record #{index} memiliki field tak dikenal: {extra}")
    values: dict[str, str] = {}
    for name in FIELD_NAMES:
        value = raw[name]
        values[name] = "" if value is None else str(value)
    return CCTV(**values)


def parse_cctvs(payload: Any) -> list[CCTV]:
    """Ubah payload mentah API (list of dict) menjadi daftar `CCTV`."""
    if not isinstance(payload, list):
        raise CCTVAPIError(
            f"Respons API harus berupa list JSON, bukan {type(payload).__name__}"
        )
    return [_validate_record(item, i) for i, item in enumerate(payload)]


def fetch_cctvs(
    *,
    url: str = CCTV_ENDPOINT,
    timeout: float = DEFAULT_TIMEOUT,
    user_agent: str = USER_AGENT,
) -> list[CCTV]:
    """Ambil SEMUA record CCTV dari endpoint `/api/cek`.

    Endpoint mengembalikan seluruh daftar dalam satu respons (tanpa paginasi).
    Tidak ada autentikasi yang diperlukan; cukup header `User-Agent` yang sopan.
    """
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": user_agent,
        },
        method="GET",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            body = response.read().decode(charset)
    except HTTPError as exc:
        raise CCTVAPIError(f"HTTP {exc.code} saat mengakses {url}: {exc.reason}") from exc
    except URLError as exc:
        raise CCTVAPIError(f"Gagal terhubung ke {url}: {exc.reason}") from exc
    except TimeoutError as exc:
        raise CCTVAPIError(f"Timeout saat mengakses {url}") from exc

    try:
        payload = json.loads(body)
    except json.JSONDecodeError as exc:
        raise CCTVAPIError(f"Respons dari {url} bukan JSON valid: {exc}") from exc
    return parse_cctvs(payload)


def fetch_all_cctvs(**kwargs: Any) -> list[CCTV]:
    """Alias eksplisit untuk `fetch_cctvs` (mengambil seluruh daftar CCTV)."""
    return fetch_cctvs(**kwargs)


def write_json(cctvs: Iterable[CCTV], path: str | Path) -> Path:
    """Tulis daftar CCTV ke JSON (array objek dengan field asli API)."""
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    rows = [cctv.to_dict() for cctv in cctvs]
    destination.write_text(
        json.dumps(rows, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return destination


def write_csv(cctvs: Iterable[CCTV], path: str | Path) -> Path:
    """Tulis daftar CCTV ke CSV, satu baris per kamera, header = field API."""
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(FIELD_NAMES))
        writer.writeheader()
        for cctv in cctvs:
            writer.writerow(cctv.to_dict())
    return destination


if __name__ == "__main__":  # pragma: no cover
    import argparse

    parser = argparse.ArgumentParser(description="Ambil daftar CCTV Kota Bandung")
    parser.add_argument("--url", default=CCTV_ENDPOINT, help="URL endpoint API")
    parser.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT)
    parser.add_argument("--json-out", dest="json_out", help="Path file JSON keluaran")
    parser.add_argument("--csv-out", dest="csv_out", help="Path file CSV keluaran")
    parser.add_argument(
        "--count-only",
        action="store_true",
        help="Hanya cetak jumlah record",
    )
    args = parser.parse_args()

    records = fetch_cctvs(url=args.url, timeout=args.timeout)
    if args.json_out:
        write_json(records, args.json_out)
    if args.csv_out:
        write_csv(records, args.csv_out)
    if args.count_only:
        print(len(records))
    else:
        print(f"Total CCTV: {len(records)}")
        for record in records[:2]:
            print(json.dumps(record.to_dict(), ensure_ascii=False, indent=2))
