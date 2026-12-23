---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: []
---

# Surface: `/` — Daftar CCTV Kota Bandung (list tree per kecamatan)

- **Scope:** satu halaman web mobile: daftar tree kamera CCTV Kota Bandung per kecamatan, pencarian nama/jalan, filter dinas, detail kamera + buka/salin stream. Data dari `/api/cctvs` (cache KV 24 jam).
- **Mode:** Operate. Pengguna datang untuk mencari kamera di area tertentu lalu membuka stream-nya dari ponsel.
- **Audience:** warga & petugas Kota Bandung di ponsel, koneksi seluler.
- **Job:** "kamera di daerah X apa saja, dan bagaimana membukanya" dalam hitungan detik.
- **Proof:** 436 kamera, 28 kecamatan (batas OSM), dinas pengelola, koordinat, URL stream; status cache/umur data di masthead.
- **Constraints:** mobile-first (390 px), Bun + Hono 1.4 di Cloudflare Pages, KV cache 1 hari, tanpa peta tile, tanpa pemutar HLS inline (CORS stream hanya origin lama), bahasa Indonesia.

## Direction contract

- **THESIS:** Direktori CCTV yang terbaca seperti papan rambu dan papan nama jalan Kota Bandung — bukan grid kartu peta atau daftar aplikasi konsumer. Warna kota (hijau rambu, kuning peringatan, biru petunjuk) melakukan pekerjaan nyata: hierarki area, status, aksi.
- **OWN-WORLD:** Hijau rambu `#0f5b45` sebagai bidang shell/paham utama dengan garis putih enamel, kertas `#edefe7`, papan `#fbfcf7`, aksen kuning `#f3c430` untuk jumlah/pilih, biru `#164a94` khusus aksi stream. Tipografi Barlow Condensed 700 kapital untuk judul & angka tabular, Barlow untuk teks. Sudut 4px, border 2px tegas, garis pohon 2px di kiri anak area.
- **STORY:** Pengunjung langsung melihat total 436 kamera & 28 kecamatan → mengetik atau membuka papan kecamatan → memindai baris kamera dengan tag dinas → membuka detail untuk koordinat, URL stream, tombol Buka stream / Salin URL.
- **FIRST VIEWPORT:** 390×844: masthead hijau berbingkai putih berisi baris organisasi, judul "CCTV BANDUNG" 34px, angka 436 besar di kanan + label KAMERA kuning; baris meta "Diperbarui … · data di-cache 24 jam"; toolbar sticky berisi input cari 46px + select dinas; baris status "436 kamera · 28 kecamatan"; lalu papan-papan kecamatan (Andir 21, Antapani 5, Arcamanik 8 …) yang langsung terlihat sebagai daftar tree.
- **FORM:** Papan rambu akordeon bertingkat + papan area mengambang di bawah sebagai tanda area yang sedang dibaca; urutan ke-4 dari daftar grounded; `seed:2f07695615e53239`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance".

## Open decisions

- Tap kamera = detail + tautan stream + salin URL (bukan pemutar inline; CORS stream hanya origin situs lama). Diasumsikan karena pengguna tidak menjawab pertanyaan.
- Telemetry Impeccable: tidak dijawab → di-set `off`.
