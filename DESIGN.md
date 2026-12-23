---
name: PELINDUNG CCTV Bandung
description: Daftar tree CCTV Kota Bandung per kecamatan, dibaca seperti papan rambu kota.
colors:
  sign-green: "#0f5b45"
  sign-deep: "#0a4032"
  sign-ink: "#f4f6ee"
  paper: "#edefe7"
  plate: "#fbfcf7"
  ink: "#101d18"
  ink-soft: "#4a554e"
  signal-blue: "#164a94"
  signal-blue-deep: "#103976"
  caution-yellow: "#f3c430"
  caution-ink: "#2a2205"
  alert-red: "#b93a2e"
  line: "#c7cec0"
  line-soft: "#dde2d6"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 0.92
    letterSpacing: "0.012em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "0.014em"
  count:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "27px"
    fontWeight: 700
    lineHeight: 1
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "14.5px"
    fontWeight: 500
    lineHeight: 1.28
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.06em"
rounded:
  sm: "2px"
  base: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  area-plate:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.base}"
    padding: "0 0 0 0"
  area-plate-open:
    backgroundColor: "{colors.sign-green}"
    textColor: "{colors.sign-ink}"
    rounded: "{rounded.base}"
  button-primary:
    backgroundColor: "{colors.signal-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.base}"
    padding: "0 14px"
    height: "42px"
  button-secondary:
    backgroundColor: "#ffffff"
    textColor: "{colors.sign-green}"
    rounded: "{rounded.base}"
    padding: "0 14px"
    height: "42px"
  search-input:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    rounded: "{rounded.base}"
    padding: "0 12px 0 38px"
    height: "46px"
  dinas-select:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    rounded: "{rounded.base}"
    padding: "0 26px 0 9px"
    height: "46px"
---

# Design System: PELINDUNG CCTV Bandung

## Overview
**Creative North Star: "Papan Rambu Kota"**

Antarmuka ini meminjam bahasa visual papan rambu dan papan nama jalan Kota Bandung: bidang hijau rambu berbingkai garis putih enamel, angka besar yang langsung terbaca, aksen kuning hanya untuk jumlah/pilihan, dan biru petunjuk khusus untuk aksi membuka stream. Dunia rambu hanya menyumbang tipografi, palet, kepadatan, dan satu gerakan khas; navigasi dan kontrolnya tetap kontrol web standar (input cari, select, accordion `<details>`, tombol).

Halaman ini adalah produk kerja (Operate): pengunjung datang untuk mencari kamera di area tertentu dari ponsel, membuka detailnya, melihat snapshot atau peta lokasi statis, lalu membuka atau menyalin URL stream. Tidak ada peta tile interaktif dan tidak ada pemutar HLS inline.

**Key Characteristics:**
- Bidang hijau rambu `#0f5b45` sebagai shell dan state terbuka; kertas `#edefe7` sebagai ground.
- Papan kecamatan bersudut 4px dengan border 2px dan sel jumlah solid di kiri.
- Tipografi Barlow Condensed kapital untuk judul/angka, Barlow untuk teks dan label.
- Garis pohon 2px di kiri anak area + papan mengambang "Area" sebagai penanda posisi baca.

## Colors
Palet tiga peran yang semuanya melakukan pekerjaan nyata: hijau = struktur & state terbuka, kuning = jumlah/pilih, biru = aksi.

### Primary
- **Sign Green** (`#0f5b45`): masthead, border papan, sel jumlah (tertutup), header area terbuka, papan mengambang.
- **Sign Deep** (`#0a4032`): hover pada header area terbuka.
- **Sign Ink** (`#f4f6ee`): teks di atas hijau.

### Secondary
- **Signal Blue** (`#164a94`): hanya aksi "Buka stream", link, dan fokus input.
- **Caution Yellow** (`#f3c430`): label KAMERA, node aktif, badge jumlah di papan mengambang, ring fokus keyboard.
- **Alert Red** (`#b93a2e`): hanya state error.

### Neutral
- **Paper** (`#edefe7`): ground halaman dan toolbar.
- **Plate** (`#fbfcf7`): papan area tertutup dan header detail panel.
- **Ink** (`#101d18`) / **Ink Soft** (`#4a554e`): teks utama / sekunder.
- **Line** (`#c7cec0`) / **Line Soft** (`#dde2d6`): pemisah toolbar / baris kamera.

## Typography
**Display / Body Fonts:** Barlow Condensed (600, 700) untuk display dan angka; Barlow (400, 500, 600) untuk teks, label, dan input. Keduanya self-hosted woff2 (latin + latin-ext).

### Hierarchy
- **Display** (700, 34px, 0.92, +0.012em, kapital): judul "CCTV BANDUNG".
- **Count** (700, 27–42px, tabular-nums): total kamera dan jumlah per kecamatan.
- **Headline** (700, 22px, 1.04, kapital): nama kecamatan pada papan.
- **Body** (500, 14.5px, 1.28): nama kamera; URL detail 12px.
- **Label** (600, 11px, +0.06em, kapital): nama organisasi, status, caption field, tag dinas 9.5px.

## Layout
Satu kolom maksimum 640px di tengah (desktop memakai ground lebih gelap `#e4e8dc`). Mobile 390px: masthead penuh, toolbar sticky (search 46px + select 118px, status line di bawah), daftar papan 8px gap, padding halaman 12px. Baris kamera min 50px, papan area min 58px. Scroll-margin papan 116px agar tidak tertutup toolbar.

## Elevation & Depth
Mayoritas datar dengan border 2px. Satu-satunya shadow adalah papan mengambang (`0 10px 24px rgba(10,40,30,0.28)`) karena ia benar-benar mengambang di atas konten.

## Shapes
Sudut kecil 4px untuk semua papan, input, tombol; 2px untuk tag. Border 2px tegas warna `sign-green` (atau biru untuk tombol primer). Lingkaran node 8px dengan border 2.5px.

## Components
- **Papan Area (accordion `<details>`)**: grid 60px / 1fr / 34px; sel jumlah solid hijau; state terbuka membalik (header hijau, sel jumlah putih); chevron berputar 180°.
- **Baris Kamera**: `<details>` di dalam daftar berel pohon; node lingkaran di rel; terbuka = node kuning; panel detail dimuat malas dengan koordinat, URL stream, tombol.
- **Tombol**: primer biru 42px, sekunder putih berborder hijau; feedback "Tersalin" 1.8 detik.
- **Papan Mengambang "Area"**: fixed bawah, muncul saat papan area terbuka melewati toolbar; klik menggulir ke papan area tersebut.
- **Media Kamera (carousel 2 slide)**: di panel detail, `.cam__media` berisi dua tab kecil "Snapshot" | "Peta" (target ≥42px, `role="tablist"`, aktif = hijau solid) di atas track `.cam__slides` yang bisa digeser horizontal (`scroll-snap-type: x mandatory`, tiap slide `scroll-snap-align: start`). Indikator tab selalu sinkron dengan slide aktif; keyboard panah/Home/End berpindah slide. Default: Snapshot bila punya snapshot, else Peta bila berkoordinat, else Snapshot.
- **Snapshot Kamera**: `<a class="cam__snap">` berborder 2px hijau (hover biru) membungkus `<img>` JPEG dari `/api/snapshot/:id` (lazy, klik → tab baru); caption kecil "Snapshot <waktu> · klik untuk lihat penuh". Jika belum ada → kotak putus-putus "Belum ada snapshot untuk kamera ini" dan trigger on-demand berjalan seperti biasa.
- **Peta Kamera**: `<a class="cam__snap cam__snap--map">` membungkus `<img>` PNG 640×480 dari `/api/map/:id` (lazy, klik → tab baru); latar netral `#e8e6df`; caption kecil "© OpenStreetMap contributors · klik untuk lihat penuh". Jika kamera tanpa koordinat atau peta 404 → kotak putus-putus "Peta tidak tersedia".
- **Tag Dinas**: outline 1.5px; DISKOMINFO biru, DPKP3 hijau, DISHUB kuning, lainnya netral; tag peringatan "Tanpa koordinat".
- **State**: skeleton loading, error berbingkai merah + "Coba lagi", empty + "Bersihkan filter".

## Do's and Don'ts
### Do:
- **Do** gunakan `--sign-green` untuk kerangka papan dan state terbuka; simpan `--signal-blue` hanya untuk aksi stream/link.
- **Do** pakai angka tabular Barlow Condensed untuk semua jumlah.
- **Do** pertahankan target sentuh ≥42px dan border 2px.
### Don't:
- **Don't** memakai kuning untuk dekorasi; kuning hanya jumlah/pilih/fokus.
- **Don't** menambah shadow atau radius besar di luar papan mengambang.
- **Don't** menyematkan pemutar video/HLS inline di permukaan ini; media kamera berupa snapshot gambar.
- **Don't** menambah peta tile interaktif / pemutar peta di permukaan ini; media peta hanya gambar statis per kamera.
