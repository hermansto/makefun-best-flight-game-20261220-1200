# Strategy — Vespera Nightwing: Ashline Courier Sim (best-flight-game-20261220-1200 v2)

## Diagnosa v1 (Ronde 1: rank 3152/8650, skor judge 542.328)
- Mekanik v1 hanya 2 misi generik ("lewati 8 ring lalu landing") tanpa sistem penerbangan yang saling terkait (tanpa kargo/berat dinamis, tanpa kerusakan 5-part yang memengaruhi aerodinamika, tanpa kartu keputusan taktis push-vs-divert, tanpa radar/cuaca abu vulkanik dinamis).
- Contact sheet v1 kehilangan keterbacaan di ukuran kecil karena pesawat terlalu gelap/kecil, angka jarak target tidak konsisten antara panel atas dan bawah, dan teks HUD 10–12 px hilang saat diperkecil.
- Entry top-5 flight game (contoh Rank 3 FELLDROP 878k, Rank 1 TINKERWING 904k, Rank 2 WHISTLESTRIP 884k) memenangkan pairwise berkat sistem sebab-akibat nyata yang langsung terbaca di screenshot + kedalaman simulasi di source outline.

## Perubahan Sekelas Revisi v2
1. **Kedalaman Simulasi Penerbangan (campaign.js + flight-model.js)**: 3 airframe berbeda (`NW-7 KESTREL`, `NW-9 PETREL`, `NX-4 ALBATROSS`), 6 sortie malam, 3 kondisi cuaca (`Moonlit`, `Ash Squall`, `Harbor Crosswind`), sistem berat kargo dinamis + emergency ballast drop (`SPACE` menurunkan stall speed & menambah climb), `FLAPS` (`F`: UP/15°/30°), sistem kerusakan 5-part airframe (`ENG`, `L WNG`, `R WNG`, `TAIL`, `GEAR`) yang mengubah gaya angkat & tarikan haluan, serta Kartu Keputusan Taktis (`1` Push Caldera RWY 27 vs `2` Divert Beacon Reef RWY 01).
2. **Lompatan Visual & Keterbacaan Contact Sheet (renderer.js + terrain.js + instruments.js)**:
   - Pesawat jauh lebih besar dengan livery kontras krem-merah/emas, sayap tinggi ber-strut, 2 baling-baling berputar, flap bergerak, gear jelas, serta lampu navigasi/strobe memantul di malam.
   - Dunia kepulauan malam lebih kaya & terang terbaca: 3 runway (RWY 09 Port Vespera, RWY 27 Caldera Bay, RWY 01/19 Beacon Reef), mercusuar berputar, menara ATC, kapal malam, front abu vulkanik bergerak, dan kaldera Mount Vespera membara.
   - HUD satu sumber target (memperbaiki bug beda jarak), angka utama super besar, 6-dial analog + gauge mesin RPM/EGT/OIL/FUEL, panel kerusakan & kargo, Radar Kepulauan, Radio Calls, dan Kartu Keputusan Taktis.
3. **Outline Source & Gate Transkrip**: Modular ES files (`math3d.js`, `campaign.js`, `flight-model.js`, `terrain.js`, `renderer.js`, `instruments.js`, `audio.js`, `main.js`, `style.css`), 4 screenshot baru yang memamerkan semua sistem, link bounty di README.md, About GitHub menyebut `make.fun`, dan bundle sesi revisi murni (>95% authored lines).
