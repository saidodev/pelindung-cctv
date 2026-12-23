# Laporan Ekstraksi Daftar CCTV Kota Bandung (Milestone 1)

## Ringkasan

Daftar lengkap CCTV pada peta PELINDUNG Kota Bandung berhasil diekstrak dari API
internal situs. Total **436 record kamera**, semuanya unik berdasarkan `id` (UUID),
tanpa duplikat. Data tersimpan di `data/cctvs.json` dan `data/cctvs.csv`; klien
reusable ada di `scripts/pelindung_cctv/api_client.py`.

## Endpoint yang ditemukan

| Metode | URL | Keterangan |
| --- | --- | --- |
| `GET` | `https://pelindung.bandung.go.id:8443/api/cek` | Mengembalikan array JSON berisi seluruh CCTV dalam satu respons. Tanpa paginasi, tanpa parameter query, tanpa autentikasi. |

Tidak ada endpoint lain yang dipanggil halaman peta. Satu-satunya `fetch(...)` pada
aplikasi React adalah pemanggilan di atas; peta hanya memuat tile OpenStreetMap standar
dan metadata kamera. Stream video (`stream_cctv`) **tidak** diakses.

## Metode

1. Mengambil halaman utama `https://pelindung.bandung.go.id/` (HTML React SPA).
2. Mengunduh bundle JS `/static/js/bundle.js` (sekitar 4,3 MB) dan menelusuri
   pemanggilan `fetch`/`XMLHttpRequest` serta literal URL.
3. Menemukan `fetch("https://pelindung.bandung.go.id:8443/api/cek")` di dalam
   komponen peta React Leaflet.
4. Memanggil endpoint sekali untuk memeriksa struktur JSON, lalu memverifikasi field,
   tipe, keunikan, dan anomali data secara offline.
5. Menulis klien Python stdlib (`api_client.py`), README, dan contoh penggunaan, lalu
   menjalankannya untuk menghasilkan `data/cctvs.json` dan `data/cctvs.csv`.
6. Memverifikasi ulang terhadap API live: jumlah record live = 436, identik dengan
   file tersimpan, ID unik = 436, isi CSV = isi JSON.

Jumlah permintaan ke situs sangat kecil: permintaan halaman, bundle, dan beberapa
kali panggilan `/api/cek` untuk ekstraksi/verifikasi.

## Jumlah record

- **436 kamera** (semua record dari respons API).
- ID unik: 436 → tidak ada duplikat.
- Nama unik: 436.

## Daftar field (sesuai respons asli API)

| Field | Tipe mentah | Contoh | Catatan |
| --- | --- | --- | --- |
| `id` | string (UUID) | `6f1065bd-f94a-4730-b44b-1c4896b5fed3` | Unik untuk setiap kamera. |
| `cctv_name` | string | `CCTV ALUN-ALUN 01 - BANCEUY` | Nama/lokasi kamera. |
| `lat` | string | `-6.921062009055424` | Lintang desimal sebagai string; 1 record kosong. |
| `lng` | string | `107.60639444644745` | Bujur desimal sebagai string; 1 record kosong. |
| `stream_cctv` | string (URL) | `https://pelindung.bandung.go.id:3443/video/DAHUA/DepanTo.m3u8` | Metadata URL stream HLS; tidak diunduh. |
| `dinas` | string | `DISKOMINFO` | Instansi pengelola. |

Semua record memiliki tepat 6 field tersebut (tidak ada field yang hilang atau
tambahan). Nilai di JSON/CSV dipertahankan persis seperti dari API.

Distribusi `dinas`: `DISKOMINFO` 322, `DPKP3` 51, `DISHUB` 33, `DSDABM` 15,
`as` 8, `BCH` 2, `DPMPTSP` 2, `POLRESTABES` 2, `PDAM` 1.

## Catatan kualitas data (caveats)

1. **Koordinat kosong**: 1 kamera (`CCTV TPS Tegalega 03`, id
   `4b071a65-4232-44fa-a39f-48fdc18ad1de`) memiliki `lat` dan `lng` berupa string
   kosong `""`, sehingga tidak dapat dipetakan tanpa geocoding manual.
2. **Whitespace pada koordinat**: 5 record memiliki spasi di awal/akhir nilai
   `lat`/`lng` (mis. `" 107.61675354627164"`, `" -6.9022482"`). Perlu di-`strip()`
   sebelum di-parse menjadi float.
3. **Whitespace dan non-breaking space pada nama**: 49 `cctv_name` memiliki spasi
   di awal/akhir, termasuk 44 record dengan karakter non-breaking space (`\xa0`) di
   akhir nama, dan 1 record dengan spasi di awal (`" TM ALUN-ALUN CICENDO_05"`).
4. **Skema URL stream rusak**: 6 record memakai `https:/pelindung.bandung.go.id:3443/...`
   (satu garis miring) alih-alih `https://`.
5. **Port stream tidak konsisten**: 4 record memakai `https://pelindung.bandung.go.id/video/...`
   tanpa port `:3443`, sedangkan 426 record lainnya memakai `:3443`.
6. **Ekstensi stream tidak seragam**: 435 record berakhiran `.m3u8`, 1 record
   (`SP SAMSAT`) berakhiran `.m3u`.
7. **Nilai `dinas` tidak konsisten**: 8 record berlabel `as` (huruf kecil, tampaknya
   placeholder/salah input) alih-alih nama dinas resmi; 1 nama dinas memiliki spasi
   di akhir (`SP PASIR KALIKI `).
8. **Koordinat duplikat / berbagi lokasi**: setelah `strip()`, terdapat 358 pasangan
   koordinat unik untuk 436 kamera; 61 lokasi dipakai lebih dari satu kamera (79
   record berlebih), dengan maksimum 8 kamera pada satu titik
   (`-6.934633, 107.604759`). Ini wajar untuk beberapa kamera di lokasi yang sama,
   tetapi perlu diperhatikan saat menampilkan marker (hindari tumpang tindih).
9. **Tipe data string**: semua field dikirim sebagai string, termasuk angka
   koordinat; klien perlu konversi tipe saat mengonsumsi data.
10. **Presisi koordinat bervariasi**: sebagian koordinat memiliki 6 desimal, sebagian
    belasan desimal, dan tidak ada validasi rentang dari API (seluruh nilai yang
    valid berada di sekitar Bandung, ± -6,9 / 107,6).
11. **Tanpa stempel waktu / status online**: API tidak menyediakan field status
    online/offline maupun waktu pembaruan, meskipun teks UI menampilkan "CCTV ONLINE".
    Label "online" di UI hanyalah jumlah record.

## Berkas deliverables

- `scripts/pelindung_cctv/api_client.py` — klien API bertipe (stdlib).
- `scripts/pelindung_cctv/README.md` — dokumentasi Bahasa Indonesia.
- `scripts/pelindung_cctv/example_usage.py` — contoh runnable.
- `data/cctvs.json` — 436 record lengkap (field asli API).
- `data/cctvs.csv` — 436 baris data + header `id,cctv_name,lat,lng,stream_cctv,dinas`.
