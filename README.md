# PELINDUNG CCTV Kota Bandung

Daftar tree kamera CCTV Kota Bandung per kecamatan (mobile web), data dari API
`pelindung.bandung.go.id` yang di-cache di server 24 jam.

## Milestone 1 — Ekstraksi data

- `REPORT.md` — endpoint, metode, field, catatan kualitas data.
- `data/cctvs.json`, `data/cctvs.csv` — 436 kamera (snapshot ekstraksi).
- `scripts/pelindung_cctv/` — klien Python hasil reverse engineering.
- `data/geo/` — batas kecamatan OSM + pemetaan `area_by_id.json`.

## Milestone 2 — Web app (Bun + Hono 1.4, Cloudflare Pages)

### Arsitektur final: Pages statis + proxy tipis → backend tencent-3

- **Frontend statis** tetap di Cloudflare Pages (`https://pelindung-cctv.pages.dev`):
  `web/` → `dist/` (`index.html`, `src/main.ts`, `src/style.css`, `public/fonts/`).
- **Pages Function `functions/api/[[path]].ts`** hanya reverse proxy tipis `/api/*` →
  `http://43.133.144.82.sslip.io:3012` (hostname yang me-resolve ke IP tencent-3
  `43.133.144.82`; fetch Cloudflare Workers ke IP mentah ditolak dengan error 1003)
  (method, path, query, body, header relevan diteruskan; status,
  body stream, dan header `Content-Type`, `Cache-Control`, `X-Cache`, `X-Data-Age`,
  `X-Snapshot-Time`, `X-Map-Time`, `ETag` dikembalikan). Tidak ada logika bisnis, KV, atau R2.
- **Backend API + capture on-demand + storage** berjalan di VPS **tencent-3**
  (`/home/ubuntu/pelindung-cctv-api/`, Bun + Hono 1.4.7, systemd `pelindung-cctv-api`),
  listen di `0.0.0.0:3012` (port 3012 saja; tidak ada tunnel). Seluruh state di disk:
  - `data/cache/cctvs.json` + `cctvs-last-good.json` — cache daftar CCTV 24 jam (`X-Cache` HIT/MISS/STALE).
  - `data/snap/<id>.jpg` — snapshot JPEG 640w (`GET /api/snapshot/:id`, cache 10 menit).
  - `data/map/<id>.png` — peta statis OSM 640×480 (`GET /api/map/:id`, cache 7 hari, 404 bila belum ada).
  - `data/osm-tiles/{z}/{x}/{y}.png` — cache tile OSM untuk generator peta.
  - `data/cache/cooldown.json` — cermin cooldown 1 jam per kamera (sumber utama di memori Map).
  - `data/tmp/` — file temp segmen HLS/frame ffmpeg.
- **Capture on-demand** (`POST /api/snapshot/:id/request`): `ready` bila file ada, selain itu
  masukkan ke antrean in-process (concurrency ≤3) dan balas `queued`; dalam 1 jam berikutnya
  balas `cooldown`. Request hanya menerima id kamera yang ada di dataset (404 bila tidak dikenal)
  dan tidak pernah mengambil URL sembarang. Capture memakai `/usr/bin/ffmpeg` (apt).
- Endpoint di tencent-3: `/api/health`, `/api/cctvs`, `/api/snapshot/:id`, `/api/map/:id`,
  `POST /api/snapshot/:id/request`. Tidak ada endpoint admin/rahasia. CORS `*` untuk frontend Pages.
- **Peta OSM statis**: generator di `tencent-api/scripts/` (`scripts/lib/map.ts` +
  `scripts/map_agent.ts`) mengambil tile OSM dengan User-Agent `pelindung-cctv-map/1.0`,
  concurrency ≤3, cache `data/osm-tiles/`, mengomposisi PNG 640×480 zoom 17 di sekitar lat/lng
  dengan marker kuning berborder gelap, lalu menulis `data/map/<id>.png`. 435 kamera berkoordinat
  sudah dibuat (1 kamera tanpa koordinat di-skip).
- **UI kamera**: panel detail berisi carousel 2 slide (Snapshot ↔ Peta) — swipe horizontal
  (`scroll-snap-type: x mandatory`) dan dua tab/indikator "Snapshot" | "Peta". Slide kosong
  menampilkan placeholder; klik gambar membuka tab baru.
- **Tanpa KV/R2**: binding KV/R2 dan kode server Cloudflare lama sudah dihapus dari repo;
  `wrangler.toml` hanya berisi konfigurasi Pages. Resource Cloudflare lama tidak dihapus.
- 311 snapshot lama dari R2 sudah dimigrasi ke `data/snap/` tencent-3 (dengan mtime asli).

Struktur repo:

- `web/` — frontend statis: `index.html`, `src/main.ts`, `src/style.css`, `public/fonts/`.
- `functions/api/[[path]].ts` — Pages Function reverse proxy tipis ke API tencent-3.
- `tencent-api/` — source backend untuk tencent-3 (salinan sama dengan `/home/ubuntu/pelindung-cctv-api/`):
  - `server/index.ts` — entry Bun server, bind `0.0.0.0:3012` via env `PORT`/`HOST`.
  - `server/app.ts` — route Hono (API + static disk serving + request capture).
  - `server/dataset.ts` — normalisasi upstream, cache 24 jam di disk, scan mtime snapshot/map.
  - `server/capture.ts` — HLS playlist → segmen pertama → ffmpeg JPEG 640w.
  - `server/queue.ts` — antrean capture in-process (≤3) + cooldown 1 jam per kamera.
  - `server/areas.ts` — mapping id → kecamatan (salinan dari repo).
  - `scripts/backfill.ts` — backfill lokal di tencent (`bun run scripts/backfill.ts [--only=ID] [--force]`).
  - `scripts/lib/map.ts` + `scripts/map_agent.ts` — generator peta OSM statis ke `data/map/`.
  - `systemd/pelindung-cctv-api.service` — unit systemd (User=ubuntu, Restart=always, log `api.log`).
- `server/dev.ts` — dev server lokal: `dist/` statis + proxy `/api/*` ke API tencent-3 (tanpa KV/R2).
- `build.ts` — bundler Bun untuk `dist/`.
- `wrangler.toml` — Pages config saja (`pages_build_output_dir`, tanpa binding KV/R2).
- `scripts/enrich_areas.py` — memetakan tiap kamera ke kecamatan (point-in-polygon OSM + fallback)
  dan membangkitkan `tencent-api/server/areas.ts`.

Perintah:

```bash
bun install
bun run build          # web/ → dist/
bun run dev            # http://localhost:8788 (dist + proxy /api → tencent-3)
bun run deploy         # wrangler pages deploy dist --project-name pelindung-cctv
```

Generator peta (di tencent-3, setelah `bun install` di `/home/ubuntu/pelindung-cctv-api`):

```bash
cd /home/ubuntu/pelindung-cctv-api
bun run scripts/map_agent.ts                 # semua kamera berkoordinat
bun run scripts/map_agent.ts --only=<id>     # satu kamera (tes)
```

Cache: `GET /api/cctvs` → `X-Cache: MISS` (sekali sehari, fetch upstream lalu simpan ke disk
dengan TTL 86400 dtk) → `HIT` untuk permintaan berikutnya. Jika upstream gagal dan cache
kedaluwarsa, server menyajikan salinan terakhir (`X-Cache: STALE`).

Produksi frontend: https://pelindung-cctv.pages.dev
Produksi backend: tencent-3 `43.133.144.82:3012` (diakses lewat proxy Pages via
`43.133.144.82.sslip.io:3012`)

## Dokumen desain

- `PRODUCT.md` — product truth.
- `DESIGN.md` + `.impeccable/design.json` — sistem visual "Papan Rambu Kota".
- `.impeccable/surfaces/web-index-html.md` — surface brief + direction contract.
