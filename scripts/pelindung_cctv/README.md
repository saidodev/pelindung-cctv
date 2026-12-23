# Klien API CCTV Kota Bandung — pelindung.bandung.go.id

Klien Python (hanya pustaka standar / stdlib) untuk mengambil daftar lengkap CCTV
yang ditampilkan pada peta situs [PELINDUNG Kota Bandung](https://pelindung.bandung.go.id).

## Base URL

```
https://pelindung.bandung.go.id:8443
```

Halaman peta adalah aplikasi React SPA (`/static/js/bundle.js`) yang memanggil API di
atas langsung dari browser.

## Endpoint

| Metode | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/cek` | Mengembalikan **seluruh** daftar CCTV sekaligus sebagai array JSON (tanpa paginasi, tanpa parameter query). |

URL lengkap: `https://pelindung.bandung.go.id:8443/api/cek`

Contoh panggilan mentah:

```bash
curl -sS 'https://pelindung.bandung.go.id:8443/api/cek'
```

## Autentikasi

**Tidak ada autentikasi** (tanpa API key, token, cookie, atau CSRF). Endpoint mengirim
header CORS yang mengizinkan origin situs. Klien cukup mengirim `Accept: application/json`
dan `User-Agent` yang sopan. Jangan mengakses stream video (`.m3u8`) secara massal —
data yang diekstrak di sini hanya metadata kamera.

## Field

Setiap objek dalam array memiliki 6 field (semuanya string pada respons mentah):

| Field | Tipe | Deskripsi |
| --- | --- | --- |
| `id` | `string` (UUID) | ID unik kamera. |
| `cctv_name` | `string` | Nama / lokasi kamera. |
| `lat` | `string` (desimal) | Lintang (latitude) sebagai string; bisa kosong bagi sebagian record. |
| `lng` | `string` (desimal) | Bujur (longitude) sebagai string; bisa kosong bagi sebagian record. |
| `stream_cctv` | `string` (URL) | URL stream HLS (umumnya `.m3u8`) — **hanya metadata**, tidak diunduh klien. |
| `dinas` | `string` | Dinas/instansi pengelola (mis. `DISKOMINFO`, `DPKP3`, `DISHUB`). |

Catatan: nilai string dipertahankan apa adanya dari API (termasuk spasi di awal/akhir,
`\xa0`, dan koordinat kosong). Properti turunan seperti `cctv_name_clean`, `lat_value`,
`lng_value`, `dinas_clean`, dan `stream_url` tersedia untuk nilai yang sudah dibersihkan.

## Penggunaan

Impor dari `scripts/pelindung_cctv/api_client.py` (stdlib saja):

```python
import sys
sys.path.insert(0, "scripts/pelindung_cctv")

from api_client import fetch_cctvs, write_json, write_csv

# Ambil semua record CCTV
cameras = fetch_cctvs()

print(len(cameras))                 # jumlah record
print(cameras[0].to_dict())         # record mentah sebagai dict
print(cameras[0].cctv_name_clean)   # nama yang sudah dipangkas
print(cameras[0].lat_value)         # float atau None

# Simpan ke JSON/CSV
write_json(cameras, "data/cctvs.json")
write_csv(cameras, "data/cctvs.csv")
```

Atau lewat CLI modul:

```bash
python3 scripts/pelindung_cctv/api_client.py \
  --json-out data/cctvs.json \
  --csv-out data/cctvs.csv
```

Contoh runnable tersedia di `scripts/pelindung_cctv/example_usage.py`:

```bash
python3 scripts/pelindung_cctv/example_usage.py
# tulis ulang data/cctvs.json dan data/cctvs.csv:
python3 scripts/pelindung_cctv/example_usage.py --write
```

## Fungsi utama

- `fetch_cctvs(url=..., timeout=30.0) -> list[CCTV]` — mengambil seluruh record CCTV
  dari `GET /api/cek` (satu permintaan, tanpa paginasi).
- `fetch_all_cctvs(...)` — alias eksplisit untuk `fetch_cctvs`.
- `parse_cctvs(payload)` — memvalidasi dan mengubah payload JSON mentah menjadi
  objek `CCTV`.
- `write_json(records, path)` / `write_csv(records, path)` — menyimpan data.
- Kelas `CCTV` (dataclass, frozen) dengan field `id`, `cctv_name`, `lat`, `lng`,
  `stream_cctv`, `dinas`, serta properti turunan untuk normalisasi.

## Penanganan kesalahan

Kesalahan HTTP, koneksi, timeout, JSON tidak valid, atau struktur record yang tidak
sesuai akan melempar `CCTVAPIError`.
