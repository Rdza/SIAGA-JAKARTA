# SIAGA JAKARTA: WebGIS Kesiapan Evakuasi Banjir DKI Jakarta

WebGIS ini menilai kesiapan evakuasi banjir di DKI Jakarta (lima kota administrasi daratan). Zona bahaya banjir InaRISK (BNPB) ditumpangkan dengan sungai dan jalan utama (RBI BIG), lokasi pengungsian, puskesmas, rumah sakit, pompa dan pintu air, data penduduk, serta riwayat banjir BPBD (Jakarta Satu). Hasilnya menunjukkan berapa penduduk dan fasilitas evakuasi yang berada di zona bahaya, kecamatan yang paling berisiko, dan status pintu air terkini.

Dibuat dengan QGIS 3.40 + qgis2web (Leaflet), tampilan dikustomisasi mengikuti template TRACE WebGIS.

## Sumber data (diakses 12 Desember 2026)

| Layer | Tipe | Sumber | Pengolahan di QGIS |
|---|---|---|---|
| Zona Bahaya Banjir | Poligon | InaRISK BNPB, `layer_bahaya_banjir` ImageServer (indeks 0–1, piksel 100 m) – https://gis.bnpb.go.id/server/rest/services/inarisk/layer_bahaya_banjir/ImageServer | Clip ke batas daratan DKI → Reclassify (0–0,333 Rendah; 0,333–0,666 Sedang; 0,666–1 Tinggi) → Polygonize → Intersection dengan batas kota → Dissolve per kelas & kota |
| Jalan utama | Garis | RBI 1:25.000 2022 lima kota (Jakpus, Jakut, Jakbar, Jaksel, Jaktim), BIG (Ina-Geoportal), layer `JALAN_LN_25K` | Filter `REMARK` = Jalan Tol/Nasional/Arteri/Kolektor → Clip per kota → Merge |
| Sungai | Garis | RBI 1:25.000 2022 lima kota, BIG, layer `SUNGAI_LN_25K` | Clip per kota → Merge |
| Batas kota & kelurahan | Poligon | RBI 1:25.000 BIG, `ADMINISTRASI_AR_KABKOTA` dan `ADMINISTRASI_AR_DESAKEL` | Filter per kota → Merge |
| Puskesmas & rumah sakit | Titik | Jakarta Satu, `JakartaSatu/Fasilitas_Kesehatan` FeatureServer | Clip daratan DKI → kolom `JENIS` dari nama, ambil Puskesmas & Rumah sakit saja → Join zona bahaya → Jarak ke sungai terdekat |
| Penduduk per kelurahan | Atribut poligon | Jakarta Satu, `kependudukan/Kependudukan_Jakarta_Tingkat_Kelurahan` (Dukcapil, periode 31 Des 2023) | Join ke kelurahan BIG berdasarkan nama → Intersection dengan zona Tinggi → penduduk terpapar = penduduk × porsi luas di zona Tinggi |
| Riwayat banjir | Atribut poligon + tren | BPBD DKI via Jakarta Satu, `BPBD/Histori_Banjir_BPBD_Time_Aware` (RT tergenang, Feb 2021 – Nov 2024) | Filter `FLOOD = 'YES'` → satu laporan per RT per hari → Join ke kelurahan → hitung per kelurahan & per bulan |
| Pompa air & pintu air | Titik | Dinas SDA DKI via Jakarta Satu, `DSDA/Pompa__Pintu__Sistem_Polder_View` (layer 0 & 1) | Clip daratan DKI → Join zona bahaya |
| Status pintu air | Titik (live) | BPBD DKI via Jakarta Satu, `BPBD/Data_Pintu_Air` | Diambil langsung oleh halaman web; snapshot 12 Des 2026 sebagai cadangan |
| Lokasi pengungsian banjir | Titik | Jakarta Smart City via Jakarta Satu, `JSC/Titik_Lokasi_Pengungsian_Banjir_Update_4_Januari_2020_Pukul_12_00` | Clip → Join zona bahaya → Jarak ke sungai |
| Basemap | Tile | Terbuka tanpa API key: OpenStreetMap Standard, OSM Humanitarian (HOT), OpenTopoMap, CyclOSM (© OpenStreetMap contributors) | – |

Catatan keterbatasan:
- Layanan REST RBI di geoservices.big.go.id gagal melayani query (12 Des 2026), sehingga data BIG diambil dari unduhan RBI per kota di Ina-Geoportal (5 zip kota).
- Cakupan hanya daratan DKI Jakarta (5 kota); Kabupaten Kepulauan Seribu tidak dimasukkan.
- Data lokasi pengungsian adalah kondisi 4 Januari 2020 (35 titik).
- Penduduk terpapar adalah perkiraan: penduduk dianggap tersebar merata di kelurahan. Data penduduk periode 2024 di Jakarta Satu belum memuat rincian umur, jadi dipakai periode Des 2023.
- Riwayat banjir hanya mencatat hari-hari yang dilaporkan BPBD; bulan tanpa laporan bernilai 0.
- Status pintu air bergantung pada layanan Jakarta Satu; jika gagal, halaman memakai snapshot.
- Data RBI 25K memuat 42 kecamatan dan 261 kelurahan; angka ini bisa berbeda dari data administrasi Pemprov terbaru.
- Sebagian titik berada di piksel tanpa nilai InaRISK (ditampilkan "Tidak ada data InaRISK").
- Indeks InaRISK beresolusi 100 m sehingga hanya cocok untuk gambaran tingkat kota/kelurahan.

## Fitur

Judul & abstrak (header, judul di peta, tab browser, tombol *Tentang*), daftar layer + legenda, alat ukur jarak & luas, popup dengan alias, pencarian (pengungsian, puskesmas, RS, pompa, pintu air, jalan, sungai, kelurahan), skala, 4 basemap terbuka berbasis OSM, highlight saat hover, geolokasi, label, cluster titik.

Analisis: dashboard risiko (wilayah bahaya Tinggi, penduduk terpapar, anak + lansia terpapar, fasilitas evakuasi di zona Tinggi, pompa air, laporan RT tergenang), grafik tren banjir per bulan, 5 kecamatan paling berisiko, peta tematik penduduk terpapar & riwayat banjir per kelurahan, panel status pintu air live, filter kota/kecamatan/kelas jalan, dan analisis buffer sungai (100–1000 m) yang menghitung fasilitas terdampak.

## Struktur folder

```
index.html          halaman utama (harus di root repositori)
css/style.css       gaya dasar TRACE
css/banjir.css      gaya tambahan
js/app.js           logika peta
data/*.js           data hasil ekspor QGIS (var json_...)
lib/                Leaflet, MarkerCluster, LocateControl, Turf
```
