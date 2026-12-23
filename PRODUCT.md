# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Frontend statis di Cloudflare Pages (`web/` → `dist/`), dengan Pages Function
`functions/api/[[path]].ts` sebagai reverse proxy tipis `/api/*` ke backend tencent-3.
Backend Bun + Hono 1.4.7 di VPS tencent-3 (`/home/ubuntu/pelindung-cctv-api`, listen
`0.0.0.0:3012`, systemd `pelindung-cctv-api`): cache daftar CCTV 24 jam di disk, snapshot
JPEG on-demand dengan cooldown 1 jam, peta OSM statis per kamera, seluruh state di disk
`data/` tanpa KV/R2 Cloudflare. Upstream `pelindung.bandung.go.id:8443/api/cek` dipanggil
maksimum sekali per hari.

## Users

Warga Kota Bandung dan petugas (dinas/operator) yang membuka dari ponsel untuk:
- melihat daftar kamera CCTV Kota Bandung per area,
- menemukan kamera di lokasi tertentu dengan cepat,
- mendapatkan tautan stream kamera tersebut.

Inferred: pengguna utama mobile web (ponsel), koneksi seluler biasa; dipakai sesekali, bukan sepanjang hari.

## Product Purpose

Menampilkan 436 kamera CCTV PELINDUNG Kota Bandung dalam list tree yang dikelompokkan
berdasarkan area, dioptimalkan untuk layar ponsel. Pengganti daftar-peta situs lama untuk
kebutuhan "cari kamera di area X → buka stream-nya" tanpa harus memuat peta tile.

## Positioning

Satu-satunya daftar CCTV Kota Bandung yang terkelompok per kecamatan resmi, cepat dibuka di
ponsel (data sudah di-cache backend, bukan ambil ulang dari API situs tiap kunjungan).

## Operating Context

- Data sumber: `GET https://pelindung.bandung.go.id:8443/api/cek` (tanpa auth, 1 request =
  seluruh 436 kamera; field: id, cctv_name, lat, lng, stream_cctv, dinas).
- Urutan data tidak dijamin; nama/koordinat bisa berisi whitespace dan 1 kamera tanpa koordinat.
- Stream video berupa HLS `.m3u8` di host yang sama, tidak di-proxy, hanya ditautkan.
- Pengelompokan area: batas kecamatan resmi Kota Bandung (30 kecamatan, sumber OSM).

## Capabilities and Constraints

Confirmed (brief):
- UI list tree, hierarki berdasarkan area.
- Optimized untuk mobile web.
- Backend menarik daftar CCTV lalu menyimpannya sebagai JSON; hanya refresh bila cache
  kedaluwarsa (1 hari) → maksimum 1 panggilan upstream per hari.
- Bun + Hono 1.4, deploy ke Cloudflare Pages.

Dikonfirmasi (22 Des 2026, revisi):
- Stream inline **dibatalkan** (Bapa tidak mau memakai bandwidth/proxy Cloudflare untuk video).
  Pengganti: **snapshot gambar** per kamera — diambil dari segmen HLS pertama oleh backend
  tencent-3 (ffmpeg), disajikan di `/api/snapshot/:id` dengan cache 10 menit
  (`Cache-Control: max-age=600`). Snapshot on-demand: `POST /api/snapshot/:id/request`
  membalas `ready` / `queued` / `cooldown` (cooldown 1 jam per kamera, antrean in-process ≤3;
  hanya id kamera yang ada di dataset). Di detail kamera gambar ditampilkan; klik gambar →
  buka tab baru (preview ukuran penuh). Tautan "Buka stream" (URL asli) dan "Salin URL" tetap ada.
- **Peta statis OpenStreetMap** per kamera: PNG 640×480 zoom 17 di sekitar lat/lng dengan
  marker kamera, dibuat sekali oleh generator di `tencent-api/scripts/` (cache tile di
  `data/osm-tiles/`, User-Agent sopan, concurrency ≤3), disajikan di `/api/map/:id`
  (`Content-Type: image/png`, `Cache-Control` panjang). Kamera tanpa koordinat / peta belum ada →
  placeholder "Peta tidak tersedia".
- **Carousel media di panel kamera**: dua slide geser (swipe horizontal + tab "Snapshot" |
  "Peta"). Default Snapshot bila punya snapshot, else Peta bila punya koordinat, else Snapshot.
- **Tanpa KV/R2**: Pages Function hanya proxy tipis ke API tencent-3; tidak ada operasi KV/R2
  di path produksi. Resource Cloudflare lama dibiarkan, binding-nya dilepas dari repo.

Undecided / inferred (perlu konfirmasi bila keliru):
- Pencarian nama kamera dan filter instansi (dinas) disertakan karena 436 item.
- Bahasa antarmuka: Indonesia.

## Evidence on Hand

- `data/cctvs.json` — 436 record hasil ekstraksi (lihat `REPORT.md`).
- `data/cctvs.csv` — versi CSV.
- `data/geo/kecamatan_bandung_osm.json` + `area_by_id.json` — batas & pemetaan kecamatan.
- `scripts/pelindung_cctv/api_client.py` — klien Python hasil milestone 1.
- `tencent-api/` — source backend tencent-3 (API, capture, peta OSM statis, systemd).
- `functions/api/[[path]].ts` — proxy tipis Pages ke API tencent-3.

## Product Principles

1. Cepat di ponsel: data dari cache backend, halaman ringan; peta OSM statis per kamera
   (bukan peta tile interaktif).
2. Area dulu: pengguna berpikir "kamera di daerah mana", bukan nomor urut.
3. Data apa adanya dari sumber, dinormalisasi hanya yang perlu (whitespace, URL rusak).
4. Satu panggilan upstream per hari; frontend tidak pernah memanggil API lama.
