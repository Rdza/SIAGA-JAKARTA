/* ==========================================================
   SIAGA JAKARTA: WebGIS Kesiapan Evakuasi Banjir DKI Jakarta
   app.js  (tata letak mengikuti TRACE WebGIS)
   Data: variabel json_* di folder data/ (hasil ekspor QGIS).
========================================================== */
(function () {
'use strict';

// ---------------- helpers ----------------
const $ = (s) => document.querySelector(s);
const blank = (v) => v === null || v === undefined || String(v).trim() === '' || String(v).trim() === '-';
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d });
const data = (n) => (typeof window[n] !== 'undefined' ? window[n] : { type: 'FeatureCollection', features: [] });
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ACR = /^(SD|SDN|SDS|SMP|SMPN|SMA|SMAN|SMK|SMKN|MI|MIN|MTS|MTSN|MA|MAN|TK|PAUD|SLB|STIE|STIKES|STMIK|RS|RSUD|RSIA|RSB|RSPI|PT|KB|RW|RT|PKK|AMC|BCC|II|III|IV|SD-SMA)$/;
const tw = (w) => (ACR.test(w.toUpperCase().replace(/[^A-Z-]/g, '')) ? w.toUpperCase() : w.toLowerCase().replace(/(^|[(.-])\S/g, (m) => m.toUpperCase()));
const title = (s) => String(s || '').trim().split(/\s+/).map((w) => w.split('/').map(tw).join('/')).join(' ');

// ---------------- data ----------------
const D = {
  bahaya: data('json_BahayaBanjir_InaRISK_1'),
  kel: data('json_BatasKelurahan_2'),
  jalan: data('json_Jalan_3'),
  sungai: data('json_Sungai_4'),
  faskes: data('json_FasilitasKesehatan_6'),
  ungsi: data('json_LokasiPengungsian_7'),
  pompa: data('json_PompaAir_8'),
  pintu: data('json_PintuAir_9'),
  status: data('json_StatusPintuAir_10')
};
const TREN = window.json_TrenBanjir_BPBD || { bulan: [], total: [] };
const subFC = (fc, jenis) => ({ type: 'FeatureCollection', features: fc.features.filter((f) => f.properties.JENIS === jenis) });
D.pkm = subFC(D.faskes, 'Puskesmas');
D.rs = subFC(D.faskes, 'Rumah sakit');
const PTS = ['ungsi', 'rs', 'pkm'];
const INFRA = ['pompa', 'pintu'];
const ALLPTS = PTS.concat(INFRA);

// ---------------- loader, jam, abstrak ----------------
window.addEventListener('load', () => setTimeout(() => { const l = $('#loader'); l.style.opacity = 0; setTimeout(() => l.remove(), 600); }, 500));
const tick = () => { $('#clock').textContent = new Date().toLocaleString('id-ID', { weekday: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'; };
tick(); setInterval(tick, 1000);
$('#aboutAbstract').textContent = $('#abstractText').textContent.replace(/\s+/g, ' ').trim();
$('#aboutBtn').addEventListener('click', () => { $('#aboutModal').hidden = false; });
$('#mapTitleClose').addEventListener('click', () => $('#mapTitle').classList.add('hide'));
setTimeout(() => $('#mapTitle').classList.add('hide'), 12000); // tutup otomatis setelah 12 detik
$('#aboutClose').addEventListener('click', () => { $('#aboutModal').hidden = true; });
$('#aboutModal').addEventListener('click', (e) => { if (e.target.id === 'aboutModal') $('#aboutModal').hidden = true; });

// ---------------- map ----------------
const map = L.map('map', { zoomControl: false, minZoom: 10, maxZoom: 19 }).setView([-6.13, 106.84], 12);
window.map = map;
const OSMA = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const basemaps = {
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSMA }),
  hot: L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSMA + ', tiles: Humanitarian OSM Team' }),
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxNativeZoom: 17, maxZoom: 19, attribution: OSMA + ', SRTM | style: &copy; OpenTopoMap (CC-BY-SA)' }),
  cyclosm: L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSMA + ', style: CyclOSM' })
};
let base = basemaps.osm.addTo(map);
document.querySelectorAll('.basemap-swatch').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.basemap-swatch').forEach((x) => x.classList.remove('active'));
  b.classList.add('active'); map.removeLayer(base); base = basemaps[b.dataset.basemap].addTo(map); base.bringToBack();
}));

[['pHaz', 400], ['pChoro', 405], ['pKel', 410], ['pBuf', 420], ['pJalan', 430], ['pSungai', 440], ['pPt', 620]].forEach(([n, z]) => { map.createPane(n); map.getPane(n).style.zIndex = z; });
map.getPane('pKel').style.pointerEvents = 'none';

L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 150 }).addTo(map);
if (L.control.locate) L.control.locate({ position: 'bottomright', flyTo: true, strings: { title: 'Lokasi saya' }, locateOptions: { maxZoom: 16 } }).addTo(map);

// ---------------- info panel + popup ----------------
const infoPanel = $('#infoPanel');
function showInfo(rows) {
  $('#infoTable').innerHTML = rows.map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + v + '</td></tr>').join('');
  if (infoPanel.classList.contains('collapsed')) infoPanel.querySelector('.panel-toggle').click();
}
function buildRows(def, p) {
  const out = [];
  def.forEach(([alias, get]) => { const v = typeof get === 'function' ? get(p) : (blank(p[get]) ? '' : esc(String(p[get]).trim())); if (!blank(v)) out.push([alias, v]); });
  return out;
}
function popup(icon, name, rows) {
  return '<div class="pop"><h4><i class="' + icon + '"></i>' + esc(name) + '</h4><table>' +
    rows.map(([k, v]) => '<tr><th>' + esc(k) + '</th><td>' + v + '</td></tr>').join('') + '</table></div>';
}
function bindInfo(layer, icon, nameFn, def) {
  layer.bindPopup(() => popup(icon, nameFn(layer.feature.properties), buildRows(def, layer.feature.properties)), { maxWidth: 320 });
  layer.on('popupopen', () => showInfo([['Nama', esc(nameFn(layer.feature.properties))], ...buildRows(def, layer.feature.properties)]));
}

// ---------------- styles ----------------
const KELAS = [
  { v: 'Tinggi', color: '#dc2626', cls: 'kelas-tinggi' },
  { v: 'Sedang', color: '#f97316', cls: 'kelas-sedang' },
  { v: 'Rendah', color: '#facc15', cls: 'kelas-rendah' }
];
const kelasOf = (v) => KELAS.find((k) => k.v.toLowerCase() === String(v || '').trim().toLowerCase());
const badge = (v) => { const k = kelasOf(v); return k ? '<span class="badge ' + k.cls + '">' + k.v + '</span>' : (blank(v) ? 'Tidak ada data InaRISK' : esc(v)); };
// Warna jalan mengikuti konvensi peta rupabumi/tata ruang Indonesia:
// merah = jalan utama (tol, nasional, arteri), oranye = kolektor; tol digambar garis ganda (bergaris tepi hitam).
const JALAN = {
  TOL: { color: '#e31a1c', w: 3.2, label: 'Jalan tol', casing: '#000000' },
  NASIONAL: { color: '#e31a1c', w: 3, label: 'Jalan nasional' },
  ARTERI: { color: '#ff3b30', w: 2.3, label: 'Jalan arteri' },
  KOLEKTOR: { color: '#ff9900', w: 1.8, label: 'Jalan kolektor' }
};
const jalanStyle = (f) => { const s = JALAN[String(f.properties.kelas || '').toUpperCase()] || JALAN.KOLEKTOR; return { pane: 'pJalan', color: s.color, weight: s.w, opacity: 0.9 }; };
const isKali = (p) => String(p.jenis || '').trim() === 'Sungai' || !blank(p.nama);
const sungaiStyle = (f) => (isKali(f.properties) ? { pane: 'pSungai', color: '#1d4ed8', weight: 3.2, opacity: 0.95 } : { pane: 'pSungai', color: '#38bdf8', weight: 1.8, opacity: 0.9 });
const hazStyle = (f) => ({ pane: 'pHaz', stroke: false, fillColor: (kelasOf(f.properties.kelas) || { color: '#cbd5e1' }).color, fillOpacity: 0.5 });
const FAC = {
  pkm: { color: '#16a34a', icon: 'fa-solid fa-house-medical', label: 'Puskesmas' },
  rs: { color: '#db2777', icon: 'fa-solid fa-hospital', label: 'Rumah sakit' },
  ungsi: { color: '#9333ea', icon: 'fa-solid fa-people-roof', label: 'Lokasi pengungsian banjir (Jan 2020)' },
  pompa: { color: '#0891b2', icon: 'fa-solid fa-fan', label: 'Pompa air (DSDA)' },
  pintu: { color: '#475569', icon: 'fa-solid fa-door-open', label: 'Pintu air (DSDA)' }
};
const facIcon = (k, hit) => L.divIcon({ className: '', html: '<div class="fac-icon' + (hit ? ' hit' : '') + '" style="background:' + FAC[k].color + '"><i class="' + FAC[k].icon + '"></i></div>', iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -10] });

// ---------------- attribute definitions (alias) ----------------
const jarak = (p) => (blank(p.jarak_sungai_m) ? '' : fmt(p.jarak_sungai_m) + ' m');
const DEF = {
  bahaya: [['Kelas bahaya banjir', (p) => badge(p.kelas)], ['Rentang indeks InaRISK', 'rentang_indeks'], ['Kota', 'kota'], ['Luas', (p) => (blank(p.luas_ha) ? '' : fmt(p.luas_ha, 2) + ' ha')]],
  kel: [['Kelurahan', 'kelurahan'], ['Kecamatan', 'kecamatan'], ['Kota', 'kota'], ['Luas', (p) => fmt(p.luas_ha, 1) + ' ha']],
  jalan: [['Nama jalan', 'nama'], ['Kelas jalan', (p) => esc('Jalan ' + String(p.kelas || '').toLowerCase())], ['Panjang ruas', (p) => fmt(p.panjang_m) + ' m'], ['Sumber', () => 'RBI 1:25.000 BIG (2022)']],
  sungai: [['Nama', 'nama'], ['Jenis', (p) => (p.jenis === 'Sungai' ? 'Sungai (dua garis)' : 'Sungai/saluran satu garis')], ['Panjang ruas', (p) => fmt(p.panjang_m) + ' m'], ['Sumber', () => 'RBI 1:25.000 BIG (2022)']],
  faskes: [['Jenis', (p) => esc(title(p.JENIS))], ['Kelurahan', (p) => esc(title(p.KELURAHAN))], ['Kecamatan', (p) => esc(title(p.KECAMATAN))], ['Kota', 'kota'], ['Alamat', 'ALAMAT'], ['Zona bahaya banjir', (p) => badge(p.zona_bahaya)], ['Jarak ke sungai terdekat', jarak]],
  ungsi: [['Kelurahan', (p) => esc(title(p.KELURAHAN))], ['Kecamatan', (p) => esc(title(p.KECAMATAN))], ['Kota', 'kota'], ['RW / RT', (p) => esc([p.RW, p.RT].filter((x) => !blank(x)).join(' / '))],
    ['Jumlah pengungsi', (p) => [blank(p.JUMLAH_PENGUNGSI__KK_) ? '' : fmt(p.JUMLAH_PENGUNGSI__KK_) + ' KK', blank(p.JUMLAH_PENGUNGSI__JIWA_) ? '' : fmt(p.JUMLAH_PENGUNGSI__JIWA_) + ' jiwa'].filter(Boolean).join(' · ')],
    ['Kebutuhan mendesak', 'KEBUTUHAN_MENDESAK'], ['Zona bahaya banjir', (p) => badge(p.zona_bahaya)], ['Jarak ke sungai terdekat', jarak]]
};
DEF.pkm = DEF.faskes; DEF.rs = DEF.faskes;
DEF.pompa = [['Alamat', 'alamat'], ['Kelurahan', 'kelurahan'], ['Kecamatan', 'kecamatan'], ['Kota', 'kota'], ['Jumlah pompa', (p) => (blank(p.jumlah_pompa) ? '' : fmt(p.jumlah_pompa) + ' unit')],
  ['Kapasitas total', (p) => (blank(p.kapasitas_m3dt) || !Number(p.kapasitas_m3dt) ? '' : fmt(p.kapasitas_m3dt, 2) + ' m³/detik')], ['Pengelola', 'pengelola'], ['Zona bahaya banjir', (p) => badge(p.zona_bahaya)]];
DEF.pintu = [['Kota', 'kota'], ['Jumlah unit', (p) => (blank(p.jumlah_unit) ? '' : fmt(p.jumlah_unit) + ' unit')], ['Sistem aliran', 'sistem_aliran'], ['Inlet', 'inlet'], ['Outlet', 'outlet'], ['Pengelola', 'pengelola'], ['Zona bahaya banjir', (p) => badge(p.zona_bahaya)]];
DEF.risk = [['Kecamatan', 'kecamatan'], ['Kota', 'kota'], ['Penduduk (Des 2023)', (p) => fmt(p.penduduk) + ' jiwa'], ['Kepadatan', (p) => fmt(p.kepadatan) + ' jiwa/km²'],
  ['Anak / lansia (60+)', (p) => fmt(p.anak) + ' / ' + fmt(p.lansia) + ' jiwa'], ['Luas di zona Tinggi', (p) => fmt(p.pct_tinggi, 1) + '%'], ['Luas di zona Sedang', (p) => fmt(p.pct_sedang, 1) + '%'],
  ['Penduduk terpapar (zona Tinggi)', (p) => '<b>' + fmt(p.terpapar) + ' jiwa</b>'], ['Anak + lansia terpapar', (p) => fmt(p.rentan_terpapar) + ' jiwa'],
  ['Laporan RT tergenang 2021–2024', (p) => fmt(p.kejadian_banjir) + ' laporan (' + fmt(p.rt_tergenang) + ' RT)']];
const NAME = {
  pompa: (p) => (blank(p.nama) ? 'Pompa air' : String(p.nama).trim()),
  pintu: (p) => (blank(p.nama) ? 'Pintu air' : 'Pintu Air ' + String(p.nama).trim()),
  risk: (p) => 'Kel. ' + p.kelurahan,
  pkm: (p) => title(p.NAMA) || 'Puskesmas',
  rs: (p) => title(p.NAMA) || 'Rumah sakit',
  faskes: (p) => title(p.NAMA) || 'Fasilitas kesehatan',
  ungsi: (p) => title(p.LOKASI_PENGUNGSIAN) || 'Lokasi pengungsian',
  jalan: (p) => (blank(p.nama) ? 'Jalan tanpa nama' : String(p.nama).trim()),
  sungai: (p) => (blank(p.nama) ? 'Sungai/saluran tanpa nama' : String(p.nama).trim())
};

// ---------------- build layers ----------------
const search = [];
const L_ = {};

L_.bahaya = L.geoJSON(D.bahaya, { style: hazStyle, onEachFeature: (f, l) => {
  bindInfo(l, 'fa-solid fa-water', (p) => 'Zona bahaya ' + (p.kelas || ''), DEF.bahaya);
  l.on('mouseover', () => l.setStyle({ fillOpacity: 0.75, stroke: true, color: '#0f172a', weight: 1.5 }));
  l.on('mouseout', () => l.setStyle(hazStyle(f)));
} }).addTo(map);

L_.kel = L.geoJSON(D.kel, { style: { pane: 'pKel', color: '#334155', weight: 1, dashArray: '4 3', fill: false, opacity: 0.8 }, interactive: false,
  onEachFeature: (f, l) => {
    l.bindTooltip(f.properties.kelurahan, { permanent: true, direction: 'center', className: 'lbl lbl-kel' });
    search.push({ text: f.properties.kelurahan + ' ' + f.properties.kecamatan, label: 'Kel. ' + f.properties.kelurahan, sub: 'Kelurahan · Kec. ' + f.properties.kecamatan + ' · ' + f.properties.kota, icon: 'fa-solid fa-draw-polygon', layer: l });
  } }).addTo(map);

const tolOnly = (feats) => ({ type: 'FeatureCollection', features: feats.filter((f) => String(f.properties.kelas).toUpperCase() === 'TOL') });
L_.jalanCase = L.geoJSON(tolOnly(D.jalan.features), { interactive: false, style: { pane: 'pJalan', color: JALAN.TOL.casing, weight: JALAN.TOL.w + 3, opacity: 0.95 } }).addTo(map);
L_.jalan = L.geoJSON(D.jalan, { style: jalanStyle, onEachFeature: (f, l) => {
  bindInfo(l, 'fa-solid fa-road', NAME.jalan, DEF.jalan);
  l.on('mouseover', () => { l.setStyle({ weight: 6, color: '#0f172a' }); l.bringToFront(); });
  l.on('mouseout', () => l.setStyle(jalanStyle(f)));
  if (!blank(f.properties.nama)) search.push({ text: f.properties.nama, label: String(f.properties.nama).trim(), sub: 'Jalan ' + String(f.properties.kelas).toLowerCase(), icon: 'fa-solid fa-road', layer: l, group: 'jalan' });
} }).addTo(map);

let selectedRiver = null;
L_.sungai = L.geoJSON(D.sungai, { style: sungaiStyle, onEachFeature: (f, l) => {
  bindInfo(l, 'fa-solid fa-water', NAME.sungai, DEF.sungai);
  l.on('mouseover', () => { l.setStyle({ weight: 6, color: '#06b6d4' }); l.bringToFront(); });
  l.on('mouseout', () => l.setStyle(sungaiStyle(f)));
  if (!blank(f.properties.nama)) search.push({ text: f.properties.nama, label: String(f.properties.nama).trim(), sub: 'Sungai', icon: 'fa-solid fa-water', layer: l, group: 'sungai' });
} }).addTo(map);

function pointLayer(key, d) {
  const cl = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 40, disableClusteringAtZoom: 16, clusterPane: 'pPt' });
  const markers = [];
  L.geoJSON(d, { pointToLayer: (f, ll) => L.marker(ll, { icon: facIcon(key), pane: 'pPt' }), onEachFeature: (f, l) => {
    bindInfo(l, FAC[key].icon, NAME[key], DEF[key]);
    l.bindTooltip(NAME[key](f.properties), { direction: 'top', offset: [0, -12] });
    markers.push(l);
    search.push({ text: NAME[key](f.properties) + ' ' + (f.properties.KELURAHAN || f.properties.kelurahan || '') + ' ' + (f.properties.KECAMATAN || f.properties.kecamatan || '') + ' ' + (f.properties.ALAMAT || f.properties.alamat || '') + ' ' + (f.properties.kota || ''), label: NAME[key](f.properties), sub: FAC[key].label + ' · ' + title(f.properties.KELURAHAN || f.properties.KECAMATAN || f.properties.kelurahan || '') + (f.properties.kota ? ', ' + f.properties.kota : ''), icon: FAC[key].icon, layer: l, cluster: cl, group: key });
  } });
  cl.addLayers(markers).addTo(map);
  cl._all = markers;
  return cl;
}
L_.rs = pointLayer('rs', D.rs);
L_.pkm = pointLayer('pkm', D.pkm);
L_.ungsi = pointLayer('ungsi', D.ungsi);
L_.ungsi._all.forEach((m) => m.bindTooltip(NAME.ungsi(m.feature.properties), { permanent: true, direction: 'right', offset: [12, 0], className: 'lbl' }));

L_.pompa = pointLayer('pompa', D.pompa);
L_.pintu = pointLayer('pintu', D.pintu); map.removeLayer(L_.pintu);

// Choropleth per kelurahan: penduduk terpapar & frekuensi banjir
const CHORO = {
  terpapar: { field: 'terpapar', title: 'Penduduk terpapar zona Tinggi (jiwa)', breaks: [1, 2000, 8000, 15000, 30000], colors: ['#f8fafc', '#e9d5ff', '#c084fc', '#9333ea', '#6b21a8', '#3b0764'] },
  histori: { field: 'kejadian_banjir', title: 'Laporan RT tergenang 2021–2024', breaks: [1, 6, 21, 51, 100], colors: ['#f8fafc', '#bfdbfe', '#60a5fa', '#2563eb', '#1e40af', '#172554'] }
};
const choroColor = (c, v) => { let i = 0; c.breaks.forEach((b, j) => { if (v >= b) i = j + 1; }); return c.colors[i]; };
const choroLabels = (c) => { const b = c.breaks; const out = [['0', c.colors[0]]]; for (let i = 0; i < b.length; i++) out.push([i < b.length - 1 ? fmt(b[i]) + '–' + fmt(b[i + 1] - 1) : '≥ ' + fmt(b[i]), c.colors[i + 1]]); return out; };
function choroLayer(key) {
  const c = CHORO[key];
  const st = (f) => ({ pane: 'pChoro', fillColor: choroColor(c, Number(f.properties[c.field]) || 0), fillOpacity: 0.72, color: '#64748b', weight: 0.5 });
  return L.geoJSON({ type: 'FeatureCollection', features: [] }, { style: st, onEachFeature: (f, l) => {
    bindInfo(l, 'fa-solid fa-users', NAME.risk, DEF.risk);
    l.on('mouseover', () => { l.setStyle({ weight: 2, color: '#0f172a' }); l.bringToFront(); });
    l.on('mouseout', () => l.setStyle(st(f)));
  } });
}
L_.terpapar = choroLayer('terpapar'); L_.histori = choroLayer('histori');
const refreshChoro = (feats) => ['terpapar', 'histori'].forEach((k) => { L_[k].clearLayers(); L_[k].addData({ type: 'FeatureCollection', features: feats }); });
refreshChoro(D.kel.features);

// Status pintu air BPBD (live dari Jakarta Satu, cadangan: snapshot QGIS)
const STATUS = [
  { v: 'Siaga 1', color: '#dc2626', r: 4 }, { v: 'Siaga 2', color: '#f97316', r: 3 },
  { v: 'Siaga 3', color: '#eab308', r: 2 }, { v: 'Normal', color: '#16a34a', r: 1 }
];
const statusOf = (s) => STATUS.find((x) => x.v.toLowerCase() === String(s || '').trim().toLowerCase()) || { v: s || '-', color: '#94a3b8', r: 0 };
const liveIcon = (s) => L.divIcon({ className: '', html: '<div class="live-icon" style="background:' + statusOf(s).color + '"><i class="fa-solid fa-gauge-high"></i></div>', iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] });
DEF.live = [['Sungai', 'sungai'], ['Tinggi muka air', (p) => (blank(p.tinggi_cm) ? '' : fmt(p.tinggi_cm) + ' cm')], ['Status', (p) => '<span class="st-badge" style="background:' + statusOf(p.status).color + '">' + esc(statusOf(p.status).v) + '</span>'], ['Pembaruan', (p) => esc((p.tanggal || '') + ' ' + (p.jam || '') + ' WIB')], ['Sumber', () => 'BPBD DKI via Jakarta Satu']];
NAME.live = (p) => String(p.nama || 'Pintu air').trim();
L_.live = L.layerGroup().addTo(map);
function drawLive(fc, isLive) {
  L_.live.clearLayers();
  fc.features.forEach((f) => { if (!f.geometry) return; const m = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], { icon: liveIcon(f.properties.status), pane: 'pPt' }); m.feature = f; bindInfo(m, 'fa-solid fa-gauge-high', NAME.live, DEF.live); m.bindTooltip(NAME.live(f.properties) + ': ' + statusOf(f.properties.status).v, { direction: 'top', offset: [0, -10] }); m.addTo(L_.live); });
  const rows = fc.features.slice().sort((x, y) => statusOf(y.properties.status).r - statusOf(x.properties.status).r || (Number(y.properties.tinggi_cm) || 0) - (Number(x.properties.tinggi_cm) || 0));
  const cnt = {}; rows.forEach((f) => { const s = statusOf(f.properties.status).v; cnt[s] = (cnt[s] || 0) + 1; });
  const last = rows.map((f) => (f.properties.tanggal || '') + ' ' + (f.properties.jam || '')).sort().pop() || '-';
  $('#liveSummary').innerHTML = STATUS.slice().reverse().map((s) => '<span class="st-badge" style="background:' + s.color + '">' + s.v + ': ' + (cnt[s.v] || 0) + '</span>').join(' ');
  $('#liveList').innerHTML = rows.slice(0, 8).map((f, i) => '<div class="stat-row"><span><a href="#" data-i="' + i + '">' + esc(NAME.live(f.properties)) + '</a></span><span>' + fmt(Number(f.properties.tinggi_cm) || 0) + ' cm <span class="st-badge" style="background:' + statusOf(f.properties.status).color + '">' + esc(statusOf(f.properties.status).v) + '</span></span></div>').join('');
  $('#liveList').querySelectorAll('a').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); const f = rows[el.dataset.i]; const ll = [f.geometry.coordinates[1], f.geometry.coordinates[0]]; map.setView(ll, 15); L_.live.eachLayer((m) => { if (m.feature === f) m.openPopup(); }); }));
  $('#liveInfo').textContent = (isLive ? 'Data langsung BPBD, pembaruan terakhir ' : 'Gagal mengambil data langsung; menampilkan snapshot ') + last + ' WIB.';
}
function loadLive() {
  $('#liveInfo').textContent = 'Mengambil data terbaru...';
  const url = 'https://jakartasatu.jakarta.go.id/server/rest/services/BPBD/Data_Pintu_Air/FeatureServer/0/query?where=1%3D1&outFields=PINTU_AIR,SUNGAI,KETINGGIAN_AIR_CM,STATUS_N,TANGGAL,WAKTU&outSR=4326&f=geojson';
  fetch(url).then((r) => r.json()).then((j) => {
    if (!j.features || !j.features.length) throw new Error('kosong');
    drawLive({ type: 'FeatureCollection', features: j.features.map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { nama: f.properties.PINTU_AIR, sungai: f.properties.SUNGAI, tinggi_cm: f.properties.KETINGGIAN_AIR_CM, status: f.properties.STATUS_N, tanggal: f.properties.TANGGAL, jam: f.properties.WAKTU } })) }, true);
  }).catch(() => drawLive(D.status, false));
}

const bufLayer = L.layerGroup().addTo(map);

// Label kelurahan hanya muncul saat zoom >= 14
function syncLabels() {
  const z = map.getZoom();
  L_.kel.eachLayer((l) => { const t = l.getTooltip(); if (t && t.getElement()) t.getElement().style.display = z >= 14 ? '' : 'none'; });
}
map.on('zoomend', syncLabels); setTimeout(syncLabels, 50);

const fitHome = () => { map.invalidateSize(); if (D.kel.features.length) map.fitBounds(L_.kel.getBounds(), { padding: [10, 10] }); };
fitHome(); window.addEventListener('load', () => setTimeout(fitHome, 300));

// ---------------- layer list ----------------
const hazSub = {};
KELAS.forEach((k) => { hazSub[k.v] = true; });
function refreshHazard() {
  L_.bahaya.clearLayers();
  L_.bahaya.addData({ type: 'FeatureCollection', features: D.bahaya.features.filter((f) => hazSub[(kelasOf(f.properties.kelas) || {}).v] && kotaOk(f.properties)) });
}
const LIST = [
  { key: 'ungsi', name: 'Lokasi pengungsian banjir', sym: '<span class="lyr-pt" style="background:' + FAC.ungsi.color + '"></span>', n: D.ungsi.features.length },
  { key: 'rs', name: 'Rumah sakit', sym: '<span class="lyr-pt" style="background:' + FAC.rs.color + '"></span>', n: D.rs.features.length },
  { key: 'live', name: 'Status pintu air (live BPBD)', sym: '<span class="lyr-pt" style="background:#16a34a"></span>', n: D.status.features.length },
  { key: 'pompa', name: 'Pompa air (DSDA)', sym: '<span class="lyr-pt" style="background:' + FAC.pompa.color + '"></span>', n: D.pompa.features.length },
  { key: 'pintu', name: 'Pintu air (DSDA)', sym: '<span class="lyr-pt" style="background:' + FAC.pintu.color + '"></span>', n: D.pintu.features.length, off: true },
  { key: 'pkm', name: 'Puskesmas', sym: '<span class="lyr-pt" style="background:' + FAC.pkm.color + '"></span>', n: D.pkm.features.length },
  { key: 'sungai', name: 'Sungai dan saluran', sym: '<span class="lyr-line" style="border-color:#1d4ed8"></span>', n: D.sungai.features.length },
  { key: 'jalan', name: 'Jaringan jalan', sym: '<span class="lyr-line" style="border-color:#e31a1c"></span>', n: D.jalan.features.length },
  { key: 'kel', name: 'Batas kelurahan', sym: '<span class="lyr-line" style="border-color:#334155;border-top-style:dashed;border-top-width:2px"></span>', n: D.kel.features.length },
  { key: 'terpapar', name: 'Penduduk terpapar per kelurahan', sym: '<span class="lyr-dot" style="background:#9333ea"></span>', n: D.kel.features.length, off: true },
  { key: 'histori', name: 'Riwayat banjir per kelurahan (BPBD)', sym: '<span class="lyr-dot" style="background:#2563eb"></span>', n: D.kel.features.length, off: true },
  { key: 'bahaya', name: 'Zona bahaya banjir (InaRISK)', sym: '<span class="lyr-dot" style="background:#dc2626"></span>', n: D.bahaya.features.length, sub: true }
];
const ll = $('#layerList');
LIST.forEach((o) => {
  const g = document.createElement('div'); g.className = 'lyr-group';
  g.innerHTML = '<label><input type="checkbox" data-k="' + o.key + '"' + (o.off ? '' : ' checked') + '>' + o.sym + esc(o.name) + '<span class="lyr-count">' + fmt(o.n) + '</span></label>' +
    (o.sub ? '<div class="lyr-sub">' + KELAS.map((k) => '<label><input type="checkbox" data-kelas="' + k.v + '" checked><span class="lyr-dot" style="background:' + k.color + '"></span>' + k.v + '</label>').join('') + '</div>' : '');
  ll.appendChild(g);
});
const bl = document.createElement('div'); bl.className = 'lyr-group';
bl.innerHTML = '<label><input type="checkbox" data-k="buf" checked><span class="lyr-dot" style="background:rgba(6,182,212,.35);border:1px dashed #0891b2"></span>Hasil buffer sungai</label>';
ll.appendChild(bl);
L_.buf = bufLayer;
map.on('layeradd layerremove', (e) => { if (e.layer === L_.jalan) { if (map.hasLayer(L_.jalan)) { map.addLayer(L_.jalanCase); L_.jalan.bringToFront(); } else map.removeLayer(L_.jalanCase); } });
ll.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.k) { t.checked ? map.addLayer(L_[t.dataset.k]) : map.removeLayer(L_[t.dataset.k]); renderLegend(); }
  if (t.dataset.kelas) { hazSub[t.dataset.kelas] = t.checked; refreshHazard(); }
});

// ---------------- legend (otomatis mengikuti layer aktif) ----------------
function renderLegend() {
  const h = [];
  const on = (k) => map.hasLayer(L_[k]);
  if (on('bahaya')) h.push('<span class="legend-group">Zona bahaya banjir (InaRISK BNPB)</span>' + KELAS.map((k) => '<div class="lg-item"><span class="lg-fill" style="background:' + k.color + ';opacity:.7"></span>' + k.v + '</div>').join(''));
  if (on('jalan')) h.push('<span class="legend-group">Jaringan jalan</span>' + Object.values(JALAN).filter((s) => D.jalan.features.some((f) => JALAN[String(f.properties.kelas).toUpperCase()] === s)).map((s) => '<div class="lg-item"><span class="lg-line" style="border-color:' + s.color + ';border-top-width:' + Math.max(2, Math.round(s.w)) + 'px' + (s.casing ? ';box-shadow:0 0 0 1.5px ' + s.casing : '') + '"></span>' + s.label + '</div>').join(''));
  if (on('sungai')) h.push('<span class="legend-group">Sungai</span><div class="lg-item"><span class="lg-line" style="border-color:#1d4ed8;border-top-width:4px"></span>Sungai utama / bernama</div><div class="lg-item"><span class="lg-line" style="border-color:#38bdf8"></span>Sungai/saluran lain</div>');
  ['terpapar', 'histori'].filter(on).forEach((k) => h.push('<span class="legend-group">' + CHORO[k].title + '</span>' + choroLabels(CHORO[k]).map(([t, c]) => '<div class="lg-item"><span class="lg-fill" style="background:' + c + ';border:1px solid #cbd5e1"></span>' + t + '</div>').join('')));
  if (on('live')) h.push('<span class="legend-group">Status pintu air (BPBD)</span>' + STATUS.map((s) => '<div class="lg-item"><span class="lg-pt" style="background:' + s.color + '"><i class="fa-solid fa-gauge-high"></i></span>' + s.v + '</div>').join(''));
  const inf = INFRA.filter(on);
  if (inf.length) h.push('<span class="legend-group">Pengendali banjir</span>' + inf.map((k) => '<div class="lg-item"><span class="lg-pt" style="background:' + FAC[k].color + '"><i class="' + FAC[k].icon + '"></i></span>' + FAC[k].label + '</div>').join(''));
  const pts = PTS.filter(on);
  if (pts.length) h.push('<span class="legend-group">Fasilitas</span>' + pts.map((k) => '<div class="lg-item"><span class="lg-pt" style="background:' + FAC[k].color + '"><i class="' + FAC[k].icon + '"></i></span>' + FAC[k].label + '</div>').join(''));
  if (on('kel')) h.push('<div class="lg-item"><span class="lg-line" style="border-color:#334155;border-top-style:dashed;border-top-width:2px"></span>Batas kelurahan</div>');
  if (bufLayer.getLayers().length && on('buf')) h.push('<div class="lg-item"><span class="lg-fill" style="background:rgba(6,182,212,.35);border:1px dashed #0891b2"></span>Buffer sungai</div>');
  $('#legendContent').innerHTML = h.join('') || 'Tidak ada layer aktif';
}
renderLegend();

// ---------------- dashboard ----------------
(function hazardSummary() {
  const sum = {}; let tot = 0;
  D.bahaya.features.forEach((f) => { const k = (kelasOf(f.properties.kelas) || {}).v; if (!k) return; const a = Number(f.properties.luas_ha) || turf.area(f) / 1e4; sum[k] = (sum[k] || 0) + a; tot += a; });
  $('#hazardSummary').innerHTML += KELAS.map((k) => '<tr><td>' + k.v + '</td><td class="mini-badge ' + k.cls + '">' + fmt(sum[k.v] || 0) + '</td><td>' + (tot ? fmt(100 * (sum[k.v] || 0) / tot, 1) : 0) + '</td></tr>').join('');
  const kt = {};
  D.bahaya.features.forEach((f) => { const p = f.properties; const k = (kelasOf(p.kelas) || {}).v; if (!k || !p.kota) return; kt[p.kota] = kt[p.kota] || {}; kt[p.kota][k] = (kt[p.kota][k] || 0) + (Number(p.luas_ha) || 0); });
  $('#hazardKota').innerHTML += Object.keys(kt).sort().map((k) => '<tr><td>' + esc(k.replace('Jakarta ', 'Jak. ')) + '</td><td>' + fmt(kt[k].Tinggi || 0) + '</td><td>' + fmt(kt[k].Sedang || 0) + '</td></tr>').join('');
})();
(function facilityStats() {
  const c = (d) => d.features.filter((f) => String(f.properties.zona_bahaya || '').toLowerCase() === 'tinggi').length;
  $('#facilityStats').innerHTML = PTS.map((k) => '<div class="stat-row"><span><i class="' + FAC[k].icon + '" style="color:' + FAC[k].color + '"></i>' + FAC[k].label + '</span><span><b>' + fmt(c(D[k])) + '</b> / ' + fmt(D[k].features.length) + '</span></div>').join('');
})();

// ---------------- dashboard risiko (ikut filter kota/kecamatan) ----------------
function renderRisk() {
  const kt = $('#fKota').value; const kec = $('#fKec').value;
  const ok = (p) => (!kt || p.kota === kt) && (!kec || title(p.KECAMATAN || p.kecamatan) === kec);
  const kels = D.kel.features.map((f) => f.properties).filter(ok);
  const sum = (arr, k) => arr.reduce((a, p) => a + (Number(p[k]) || 0), 0);
  const pop = sum(kels, 'penduduk'); const terp = sum(kels, 'terpapar'); const ren = sum(kels, 'rentan_terpapar');
  const haTinggi = kec ? kels.reduce((a, p) => a + p.luas_ha * p.pct_tinggi / 100, 0) : D.bahaya.features.filter((f) => f.properties.kelas === 'Tinggi' && (!kt || f.properties.kota === kt)).reduce((a, f) => a + Number(f.properties.luas_ha), 0);
  const inT = (k) => D[k].features.filter((f) => ok(f.properties) && f.properties.zona_bahaya === 'Tinggi').length;
  const fasT = PTS.reduce((a, k) => a + inT(k), 0); const fasAll = PTS.reduce((a, k) => a + D[k].features.filter((f) => ok(f.properties)).length, 0);
  const pomp = D.pompa.features.filter((f) => ok(f.properties)); const kap = pomp.reduce((a, f) => a + (Number(f.properties.kapasitas_m3dt) || 0), 0);
  const kej = sum(kels, 'kejadian_banjir');
  const tile = (icon, val, lab, sub) => '<div class="kpi"><i class="' + icon + '"></i><b>' + val + '</b><span>' + lab + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
  $('#riskScope').textContent = kec ? 'Kec. ' + kec + (kt ? ', ' + kt : '') : (kt || 'Seluruh DKI Jakarta (daratan)');
  $('#riskKpi').innerHTML =
    tile('fa-solid fa-water', fmt(haTinggi) + ' ha', 'Wilayah bahaya Tinggi', 'InaRISK BNPB') +
    tile('fa-solid fa-users', fmt(terp), 'Penduduk terpapar', pop ? fmt(100 * terp / pop, 1) + '% dari ' + fmt(pop) + ' jiwa' : '') +
    tile('fa-solid fa-person-cane', fmt(ren), 'Anak + lansia terpapar', 'kelompok rentan') +
    tile('fa-solid fa-hospital', fmt(fasT) + ' / ' + fmt(fasAll), 'Fasilitas evakuasi di zona Tinggi', 'pengungsian, RS, puskesmas') +
    tile('fa-solid fa-fan', fmt(pomp.length), 'Pompa air', fmt(kap, 1) + ' m³/detik') +
    tile('fa-solid fa-clock-rotate-left', fmt(kej), 'Laporan RT tergenang', 'Feb 2021 – Nov 2024');
  // tren bulanan
  const ser = (kt && TREN[kt]) ? TREN[kt] : TREN.total; const mx = Math.max(1, ...ser);
  const W = 300, H = 110, bw = W / Math.max(1, ser.length);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + (H + 18) + '" class="trend-svg" role="img" aria-label="Tren laporan banjir per bulan">';
  ser.forEach((v, i) => { const h = Math.round(H * v / mx); svg += '<rect x="' + (i * bw + 0.5).toFixed(1) + '" y="' + (H - h) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + h + '" fill="#2563eb"><title>' + TREN.bulan[i] + ': ' + v + ' laporan</title></rect>'; });
  TREN.bulan.forEach((b, i) => { if (b.endsWith('-01')) svg += '<text x="' + (i * bw).toFixed(1) + '" y="' + (H + 13) + '" font-size="9" fill="#64748b">' + b.slice(0, 4) + '</text>'; });
  svg += '</svg>';
  const pk = ser.indexOf(Math.max(...ser));
  $('#riskTrend').innerHTML = svg + '<p class="card-source">Puncak: ' + (TREN.bulan[pk] || '-') + ' (' + fmt(ser[pk] || 0) + ' laporan RT)' + (kt ? ' di ' + esc(kt) : '') + '. Arahkan kursor ke batang untuk detail.</p>';
  // kecamatan paling berisiko
  const kc = {}; kels.forEach((p) => { const k = p.kecamatan + '|' + p.kota; kc[k] = kc[k] || { kec: p.kecamatan, kota: p.kota, t: 0, j: 0, pop: 0 }; kc[k].t += p.terpapar; kc[k].j += p.kejadian_banjir; kc[k].pop += p.penduduk; });
  const top = Object.values(kc).sort((x, y) => y.t - x.t).slice(0, 5);
  $('#riskTop').innerHTML = '<tr><th>Kecamatan</th><th>Terpapar</th><th>Lap. RT</th></tr>' + top.map((x) => '<tr><td>' + esc(x.kec) + '<small> ' + esc(x.kota.replace('Jakarta ', 'Jak. ')) + '</small></td><td>' + fmt(x.t) + '</td><td>' + fmt(x.j) + '</td></tr>').join('');
}

// ---------------- attribute filter ----------------
const kotas = [...new Set(D.kel.features.map((f) => f.properties.kota).filter(Boolean))].sort();
kotas.forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = k; $('#fKota').appendChild(o); });
function fillKec() {
  const kt = $('#fKota').value; const sel = $('#fKec');
  sel.innerHTML = '<option value="">Semua kecamatan</option>';
  [...new Set(D.kel.features.filter((f) => !kt || f.properties.kota === kt).map((f) => title(f.properties.kecamatan)).filter(Boolean))].sort()
    .forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = k; sel.appendChild(o); });
}
fillKec();
[...new Set(D.jalan.features.map((f) => String(f.properties.kelas || '').toUpperCase()))].filter((k) => JALAN[k]).forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = JALAN[k].label; $('#fJalan').appendChild(o); });
const kotaOk = (p) => { const kt = $('#fKota').value; return !kt || p.kota === kt; };
function applyFilter() {
  const kec = $('#fKec').value; const kj = $('#fJalan').value; const kt = $('#fKota').value;
  const ok = (p) => kotaOk(p) && (!kec || title(p.KECAMATAN || p.kecamatan) === kec);
  let shown = 0;
  ALLPTS.forEach((k) => { const ms = L_[k]._all.filter((m) => ok(m.feature.properties)); if (PTS.includes(k)) shown += ms.length; L_[k].clearLayers(); L_[k].addLayers(ms); });
  refreshChoro(D.kel.features.filter((f) => ok(f.properties)));
  renderRisk();
  L_.kel.clearLayers(); L_.kel.addData({ type: 'FeatureCollection', features: D.kel.features.filter((f) => ok(f.properties)) }); syncLabels();
  refreshHazard();
  const jf = D.jalan.features.filter((f) => !kj || String(f.properties.kelas).toUpperCase() === kj);
  L_.jalan.clearLayers(); L_.jalan.addData({ type: 'FeatureCollection', features: jf });
  L_.jalanCase.clearLayers(); L_.jalanCase.addData(tolOnly(jf)); L_.jalan.bringToFront();
  $('#filterInfo').textContent = fmt(shown) + ' fasilitas ditampilkan' + (kec ? ' di Kec. ' + kec : '') + (kt ? (kec ? ', ' : ' di ') + kt : '') + '.';
  if ((kec || kt) && L_.kel.getLayers().length) map.fitBounds(L_.kel.getBounds(), { padding: [20, 20] });
  else if (!kec && !kt) fitHome();
}
$('#fKota').addEventListener('change', () => { fillKec(); applyFilter(); });
$('#fKec').addEventListener('change', applyFilter); $('#fJalan').addEventListener('change', applyFilter);
renderRisk(); loadLive();
$('#liveRefresh').addEventListener('click', loadLive);
$('#filterInfo').textContent = fmt(D.pkm.features.length + D.rs.features.length + D.ungsi.features.length) + ' fasilitas ditampilkan.';

// ---------------- buffer analysis ----------------
const rivers = [...new Set(D.sungai.features.map((f) => String(f.properties.nama || '').trim()).filter(Boolean))].sort();
rivers.forEach((r) => { const o = document.createElement('option'); o.value = r; o.textContent = r; $('#bufRiver').appendChild(o); });
$('#bufRiver').options[0].textContent = 'Semua sungai (±5 detik, klik Jalankan)';
if (rivers.includes('Ci Liwung')) $('#bufRiver').value = 'Ci Liwung';
// Sorot sungai terpilih di peta
const riverHi = L.layerGroup().addTo(map);
function highlightRiver() {
  riverHi.clearLayers(); const r = $('#bufRiver').value; if (r === '__ALL__') return;
  const segs = D.sungai.features.filter((f) => String(f.properties.nama || '').trim() === r);
  const g = L.geoJSON({ type: 'FeatureCollection', features: segs }, { pane: 'pSungai', interactive: false, style: { color: '#06b6d4', weight: 7, opacity: 0.85 } }).addTo(riverHi);
  if (segs.length) map.fitBounds(g.getBounds(), { padding: [30, 30], maxZoom: 14 });
}
// Hitung otomatis saat sungai/jarak diganti (kecuali "Semua sungai" yang berat)
const autoBuf = () => { highlightRiver(); if ($('#bufRiver').value !== '__ALL__') $('#bufRun').click(); };
$('#bufRiver').addEventListener('change', autoBuf);
$('#bufDist').addEventListener('change', () => { if ($('#bufRiver').value !== '__ALL__' || bufLayer.getLayers().length) $('#bufRun').click(); });
$('#bufDist').addEventListener('input', () => { $('#bufVal').textContent = $('#bufDist').value; });
function resetIcons() { PTS.forEach((k) => L_[k]._all.forEach((m) => m.setIcon(facIcon(k)))); }
// Union bertahap (per 8 poligon) agar stabil untuk ribuan ruas sungai se-DKI
function safeUnion(parts) {
  let lvl = parts;
  while (lvl.length > 1) {
    const nx = [];
    for (let i = 0; i < lvl.length; i += 8) {
      const g = lvl.slice(i, i + 8);
      if (g.length === 1) { nx.push(g[0]); continue; }
      try { nx.push(turf.union(turf.featureCollection(g)) || g[0]); }
      catch (e) { let acc = g[0]; for (let k = 1; k < g.length; k++) { try { acc = turf.union(turf.featureCollection([acc, g[k]])) || acc; } catch (e2) { nx.push(g[k]); } } nx.push(acc); }
    }
    if (nx.length === lvl.length) break;
    lvl = nx;
  }
  return lvl.length === 1 ? lvl[0] : turf.featureCollection(lvl);
}
const inBuf = (pt, buf) => (buf.type === 'FeatureCollection' ? buf.features.some((f) => turf.booleanPointInPolygon(pt, f)) : turf.booleanPointInPolygon(pt, buf));
const bufArea = (buf) => (buf.type === 'FeatureCollection' ? buf.features.reduce((a, f) => a + turf.area(f), 0) : turf.area(buf));
$('#bufRun').addEventListener('click', () => {
  const dist = Number($('#bufDist').value); const r = $('#bufRiver').value;
  let segs = D.sungai.features.filter((f) => r === '__ALL__' || String(f.properties.nama || '').trim() === r);
  const kt = $('#fKota').value;
  if (r === '__ALL__' && kt) {
    const bb = L.geoJSON({ type: 'FeatureCollection', features: D.kel.features.filter((f) => f.properties.kota === kt) }).getBounds();
    segs = segs.filter((f) => { const c = f.geometry.coordinates; return c.some((x) => bb.contains([x[1], x[0]])); });
  }
  if (!segs.length) return;
  $('#bufOut').textContent = 'Menghitung buffer ' + fmt(segs.length) + ' ruas sungai' + (segs.length > 300 ? ' (bisa 5–15 detik)...' : '...');
  setTimeout(() => {
    let buf;
    try {
      const parts = segs.map((s) => turf.buffer(s, dist, { units: 'meters', steps: segs.length > 300 ? 4 : 6 })).filter(Boolean);
      buf = parts.length > 1 ? safeUnion(parts) : parts[0];
    } catch (e) { $('#bufOut').textContent = 'Buffer gagal: ' + e.message; return; }
    bufLayer.clearLayers(); resetIcons();
    L.geoJSON(buf, { pane: 'pBuf', interactive: false, style: { color: '#0891b2', weight: 1.5, dashArray: '6 4', fillColor: '#06b6d4', fillOpacity: 0.18 } }).addTo(bufLayer);
    const res = {}; const list = []; const bb = turf.bbox(buf);
    PTS.forEach((k) => {
      res[k] = 0;
      L_[k]._all.forEach((m) => {
        const g = m.getLatLng(); if (g.lng < bb[0] || g.lng > bb[2] || g.lat < bb[1] || g.lat > bb[3]) return;
        const pt = turf.point([g.lng, g.lat]);
        if (inBuf(pt, buf)) { res[k]++; m.setIcon(facIcon(k, true)); list.push({ k, m }); }
      });
    });
    map.fitBounds(L.geoJSON(buf).getBounds(), { padding: [20, 20] });
    const inHigh = list.filter((x) => String(x.m.feature.properties.zona_bahaya || '').toLowerCase() === 'tinggi').length;
    $('#bufOut').innerHTML = '<b>' + esc(r === '__ALL__' ? 'Semua sungai' + (kt ? ' (sekitar ' + kt + ')' : ' DKI Jakarta') : r) + '</b>, buffer ' + fmt(dist) + ' m (' + fmt(bufArea(buf) / 1e4) + ' ha)' +
      PTS.map((k) => '<div class="stat-row"><span><i class="' + FAC[k].icon + '" style="color:' + FAC[k].color + '"></i>' + FAC[k].label + '</span><b>' + fmt(res[k]) + '</b></div>').join('') +
      '<p class="card-source">' + fmt(inHigh) + ' di antaranya juga berada di zona bahaya Tinggi. Fasilitas terdampak diberi lingkaran merah.</p>' +
      '<ul>' + list.slice(0, 60).map((x, i) => '<li><a href="#" data-i="' + i + '"><i class="' + FAC[x.k].icon + '" style="color:' + FAC[x.k].color + '"></i> ' + esc(NAME[x.k](x.m.feature.properties)) + '</a></li>').join('') + '</ul>' +
      (list.length > 60 ? '<p class="card-source">+' + fmt(list.length - 60) + ' lainnya</p>' : '');
    $('#bufOut').querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const x = list[a.dataset.i]; x.m.__cl = L_[x.k]; goTo({ layer: x.m, cluster: L_[x.k] }); }));
    renderLegend();
  }, 30);
});
$('#bufClear').addEventListener('click', () => { bufLayer.clearLayers(); riverHi.clearLayers(); resetIcons(); $('#bufOut').innerHTML = ''; renderLegend(); });

// ---------------- search ----------------
const sBox = $('#searchBox'); const sIn = $('#searchInput'); const sRes = $('#searchResults'); const sClr = $('#searchClearBtn');
$('#searchToggleBtn').addEventListener('click', () => { sBox.classList.toggle('collapsed'); if (!sBox.classList.contains('collapsed')) sIn.focus(); });
sClr.addEventListener('click', () => { sIn.value = ''; sRes.classList.remove('show'); sRes.innerHTML = ''; sClr.style.display = 'none'; });
sIn.addEventListener('input', () => {
  const q = norm(sIn.value.trim()); sClr.style.display = q ? '' : 'none';
  if (q.length < 2) { sRes.classList.remove('show'); sRes.innerHTML = ''; return; }
  const w = q.split(/\s+/); const seen = new Set();
  const hits = search.filter((it) => { const t = norm(it.text); if (!w.every((x) => t.includes(x))) return false; const key = it.label + '|' + it.sub; if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 30);
  sRes.innerHTML = hits.length ? hits.map((it, i) => '<div class="search-result-item" data-i="' + i + '"><i class="' + it.icon + '"></i><div><div class="search-result-main">' + esc(it.label) + '</div><div class="search-result-sub">' + esc(it.sub) + '</div></div></div>').join('') : '<div class="search-result-loading">Tidak ditemukan</div>';
  sRes.classList.add('show');
  sRes.querySelectorAll('.search-result-item').forEach((el) => el.addEventListener('click', () => { goTo(hits[el.dataset.i]); sRes.classList.remove('show'); }));
});
function goTo(it) {
  const l = it.layer;
  const open = () => { if (l.openPopup) l.openPopup(); };
  if (it.group === 'jalan' && !map.hasLayer(L_.jalan)) map.addLayer(L_.jalan);
  if (it.cluster) { if (!map.hasLayer(it.cluster)) map.addLayer(it.cluster); it.cluster.zoomToShowLayer(l, open); }
  else if (l.getBounds) { map.fitBounds(l.getBounds(), { maxZoom: 16 }); if (l.feature && l.getPopup) setTimeout(open, 400); }
  else { map.setView(l.getLatLng(), 17); setTimeout(open, 400); }
}

// ---------------- measure tool (jarak & luas) ----------------
const Measure = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd(m) {
    const wrap = L.DomUtil.create('div', 'leaflet-bar measure-ctl');
    const a = L.DomUtil.create('a', '', wrap); a.href = '#'; a.title = 'Ukur jarak dan luas'; a.innerHTML = '<i class="fa-solid fa-ruler-combined"></i>';
    const box = L.DomUtil.create('div', 'measure-box', wrap); box.style.display = 'none';
    box.innerHTML = '<b>Alat ukur</b><div class="card-source" style="margin-top:2px">Klik titik-titik di peta, klik dua kali untuk selesai.</div>' +
      '<div class="btn-row"><button data-m="line">Jarak</button><button data-m="area">Luas</button><button data-m="clear" class="btn-secondary">Hapus</button></div><div class="mres" style="margin-top:8px"></div>';
    L.DomEvent.disableClickPropagation(wrap); L.DomEvent.disableScrollPropagation(wrap);
    const grp = L.layerGroup().addTo(m); const res = box.querySelector('.mres');
    let mode = null; let pts = []; let shape = null; let tip = null;
    const fl = (km) => (km < 1 ? fmt(km * 1000) + ' m' : fmt(km, 2) + ' km');
    const fa = (m2) => (m2 < 1e4 ? fmt(m2) + ' m²' : fmt(m2 / 1e4, 2) + ' ha (' + fmt(m2 / 1e6, 3) + ' km²)');
    const len = (p) => { let d = 0; for (let i = 1; i < p.length; i++) d += m.distance(p[i - 1], p[i]); return d / 1000; };
    const area = (p) => (p.length < 3 ? 0 : turf.area(turf.polygon([[...p, p[0]].map((x) => [x.lng, x.lat])])));
    function draw(tmp) {
      const p = tmp ? [...pts, tmp] : pts; if (shape) grp.removeLayer(shape); if (!p.length) return;
      shape = mode === 'area' && p.length > 2 ? L.polygon(p, { color: '#ea580c', weight: 2, dashArray: '5 4', fillOpacity: 0.15, interactive: false }) : L.polyline(p, { color: '#ea580c', weight: 3, dashArray: '5 4', interactive: false });
      grp.addLayer(shape);
      const t = mode === 'area' ? 'Luas: ' + fa(area(p)) + '<br>Keliling: ' + fl(len([...p, p[0]])) : 'Jarak: ' + fl(len(p));
      res.innerHTML = t;
      if (tmp) { tip = tip || L.tooltip({ className: 'measure-tip', direction: 'right', offset: [12, 0] }); tip.setLatLng(tmp).setContent(t.replace('<br>', ' · ')); if (!m.hasLayer(tip)) tip.addTo(m); }
    }
    const onClick = (e) => { pts.push(e.latlng); grp.addLayer(L.circleMarker(e.latlng, { radius: 3, color: '#ea580c', interactive: false })); draw(); };
    const onMove = (e) => { if (pts.length) draw(e.latlng); };
    function stop() { if (tip) m.removeLayer(tip); m.off('click', onClick); m.off('mousemove', onMove); m.off('dblclick', stop); m.doubleClickZoom.enable(); m.getContainer().style.cursor = ''; if (mode) draw(); mode = null; m._measuring = false; }
    function start(md) { stop(); pts = []; shape = null; mode = md; m._measuring = true; m.doubleClickZoom.disable(); m.getContainer().style.cursor = 'crosshair'; m.on('click', onClick); m.on('mousemove', onMove); m.on('dblclick', stop); res.textContent = md === 'area' ? 'Klik minimal 3 titik.' : 'Klik minimal 2 titik.'; }
    box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m === 'clear') { stop(); grp.clearLayers(); res.textContent = ''; } else start(b.dataset.m); });
    L.DomEvent.on(a, 'click', (e) => { L.DomEvent.preventDefault(e); const show = box.style.display === 'none'; box.style.display = show ? 'block' : 'none'; a.classList.toggle('on', show); if (!show) stop(); });
    return wrap;
  }
});
new Measure().addTo(map);
map.on('popupopen', (e) => { if (map._measuring) map.closePopup(e.popup); });

// ---------------- sidebar & panel toggles (dari TRACE ui.js) ----------------
const sb = $('#sidebar'); const st = $('#sidebarToggle'); const bd = $('#sidebarBackdrop');
const mobile = () => window.innerWidth <= 900;
const syncBd = () => bd.classList.toggle('show', mobile() && !sb.classList.contains('collapsed'));
const setIcon = () => { st.innerHTML = sb.classList.contains('collapsed') ? '<i class="fa-solid fa-chevron-right"></i>' : '<i class="fa-solid fa-chevron-left"></i>'; };
if (mobile()) { sb.classList.add('collapsed'); setIcon(); }
st.addEventListener('click', () => { sb.classList.toggle('collapsed'); setIcon(); syncBd(); setTimeout(() => map.invalidateSize(), 400); });
bd.addEventListener('click', () => { sb.classList.add('collapsed'); setIcon(); syncBd(); setTimeout(() => map.invalidateSize(), 400); });
window.addEventListener('resize', () => { map.invalidateSize(); syncBd(); });
document.querySelectorAll('.panel-toggle').forEach((btn) => btn.addEventListener('click', function () {
  const p = this.closest('.layer-panel, #legend, .info-panel'); if (!p) return;
  p.classList.toggle('collapsed'); const c = p.classList.contains('collapsed');
  const i = this.querySelector('i'); i.classList.toggle('fa-chevron-up', !c); i.classList.toggle('fa-chevron-down', c);
}));
})();
