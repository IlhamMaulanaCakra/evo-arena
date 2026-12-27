# EvoArena: Kawah Ouroboros

**EvoArena: Kawah Ouroboros** adalah game web **3D Isometric Bullet-Hell** bertema *Dark Alchemy Sanctum* (*Hades* × *Touhou* × *Darwin's Demons* × *Warning Forever*) di mana monster dan boss benar-benar berevolusi menggunakan **Algoritma Genetika (Genetic Algorithm)** untuk meng-counter gaya bermainmu.

Seluruh antarmuka, lore, kartu peningkatan, relik, *Spell Card* boss, serta analisis adaptasi ditulis dalam **Bahasa Indonesia**.

---

## Fitur Utama

### 1. Algoritma Genetika Nyata + *Hukum Pertukaran Setara*
- **Kromosom 11 Gen (`src/ga/genome.ts`):** `patternType` (`aimed`, `predictive`, `spiral`, `fan`, `ring`, `cross`), kecepatan peluru, laju tembak, jumlah burst, sudut sebar, *lead prediction*, kecepatan gerak, radius orbit, bias putar CW/CCW, refleks menghindar, dan vitalitas.
- **Hukum Pertukaran Setara (*Prima Materia Cap*):** Total biaya stat tiap monster dinormalisasi ke anggaran *wave* agar evolusi melahirkan spesialisasi taktis (*Basilisk Racun*, *Penjaring Sihir*, *Tawon Wabah*, *Serigala Terkutuk*), bukan sekadar menaikkan semua stat.
- **Fitness Anti-Pengecut & *Player Habit Profiler* (`src/ga/fitness.ts`):** Menghargai tekanan tempur aktif, *damage*, *graze*, dan *cover flushing*, sekaligus merekam kebiasaan arah putar, jarak tempur, *focus*, dan perlindungan pilar pemain.
- **Evolusi Antar-Wave (`src/ga/evolution.ts`):** Top-2 *Elitism* bermahkota emas, *Tournament Selection (k=3)*, *BLX-α Crossover* dengan pelacakan silsilah induk (`parentIds`), serta **Volatilitas Aether Adaptif** + suntikan mutan liar bila keragaman populasi menurun.
- **Kitab Evolusi Langsung (*Live Evolution Grimoire*):** Kurva Fitness (Max/Avg/Min), *Trait Drift*, analisis adaptasi otomatis, Inspektor DNA & silsilah, slider eksperimen GA live, dan ekspor laporan **JSON / CSV**.

### 2. Kampanye 6 Generasi + *Jurang Tanpa Akhir*
- **Gen 1–2:** Pengenalan pola dasar, 4 pilar pelindung, dan generasi seleksi pertama.
- **Gen 3 — *Magnum Opus I: Chimera Pengintai*** (`boss_chimera.glb`, 2 fase *Spell Card* + *ground slam* penghancur pilar).
- **Gen 4–5:** Mutasi lanjutan & adaptasi terhadap build pemain.
- **Gen 6 — *Magnum Opus II: Behemoth Ouroboros*** (`boss_behemoth.glb`, 2 fase *Spell Card*).
- **Jurang Tanpa Akhir (*Endless Abyss*):** Lanjut ke Gen 7+ setelah menang dengan Boss baru setiap 3 generasi.
- Tersedia 2 tingkat kesulitan: **Normal (Seimbang)** dan **Ahli (Danmaku Padat)**.

### 3. Duo Pahlawan Permanen & Rekan AI Adaptif
Pilih **Ksatria Segel** (5 Hati, *Deflect Roll* penghapus peluru) atau **Penyihir Kawah** (4 Hati, *Sinar Fokus* penembus & *Graze* luas). Hero yang **tidak kamu pilih** otomatis menjadi **Rekan AI Permanen** yang:
- Menyesuaikan sikapnya terhadap kondisi bahaya pemain dan ancaman spesies hasil evolusi GA (bisa diganti manual via `Q`: *Adaptif / Lindungi / Buru Elite*).
- Menandai target prioritas dengan **Tanda Tandem** (100% *Critical Hit* untuk tembakanmu).
- Tidak menyebabkan *Game Over* — bila kehabisan daya tahan, masuk *Pemulihan Aether* selama 4 detik (2× lebih cepat jika kamu mendekatinya).

### 4. Sistem Dopamin, RNG & *High Risk-Reward*
- **Floating Damage Numbers:** Normal, *Crit* `✦`, *Overcrit/Jackpot* `✦✦`, *Korosi DoT*, dan *Tandem* dengan *coalescing* agar tetap rapi di layar.
- **Resonansi Combo (`×1.0` → `×5.0 OVERDRIVE`):** Naik dari *Graze* dan *kill* beruntun.
- **Draft 3 Kartu Transmutasi Tiap Wave:** 18 kartu (*Biasa*, *Langka*, *Mitos*, dan **6 Kartu Terkutuk / Volatil** dengan untung-rugi nyata seperti *Kawah Kaca*, *Dadu Aether*, dan *Darah Mutasi*) + **Kocok Ulang (*Reroll*)** memakai Esensi.
- **Altar Taruhan Kawah:** Taruhkan Esensi atau 1 Hati (**45% Jackpot**, **35% Campuran**, **20% Murka** memunculkan Alpha Bonus yang menjatuhkan Peti Emas `chest_gold.glb`).
- **9 Relik Magnum Opus:** Hadiah pasca-Boss yang mengubah mekanik tembakan, *dash*, *graze*, atau pilar.

### 5. Arena 3D Sanctum & Aset CC0 Offline
- Dibangun dengan **Three.js** (`InstancedMesh` untuk ratusan peluru & partikel, raycast bidikan `y = 0.85`, *ground telegraph* merah 0,55–0,65 dtk, serta *bloom* ringan dengan fallback aman).
- **4 Pilar Pelindung** (*Utuh → Retak → Runtuh* oleh serangan berat Boss, pulih kembali setelah Boss tumbang).
- 13 model 3D **CC0-1.0** dari **Quaternius** (~3,7 MB) dan dekoder **Draco** dibundel lokal di `public/draco/` (lihat [CREDITS.md](./CREDITS.md)).

---

## Kontrol

| Tombol | Fungsi |
| :--- | :--- |
| `WASD` / Panah | Bergerak |
| Mouse / `F` (`Z`) | Bidik & toggle Tembak Otomatis |
| `Shift` | **Mode Fokus** (gerak presisi, inti hitbox terlihat, DPS fokus) |
| `Space` / `X` | **Dash** (*i-frames*; Ksatria memantulkan peluru kecil) |
| `C` / Klik Kanan | **Ledakan Segel** (terisi dari *Graze*) |
| `Q` | Ganti sikap Rekan AI (*Adaptif / Lindungi / Buru Elite*) |
| `P` / `Esc` | Jeda & inspeksi DNA monster |

---

## Pengembangan Lokal & Pengujian

```bash
npm install
npm run dev      # Jalankan server pengembangan Vite
npm test         # Jalankan suite unit & simulasi GA (Vitest)
npm run build    # Type-check ketat (tsc --noEmit) + build produksi ke dist/
npm run preview  # Pratinjau hasil build produksi
```

## Tech Stack & Deployment
- **Stack:** TypeScript (strict), Vite, Three.js, Vitest, HTML5 Canvas, Web Audio API.
- **Deploy:** Siap deploy langsung sebagai situs statis SPA ke Vercel melalui [vercel.json](./vercel.json).
- **Kredit Aset 3D:** [CREDITS.md](./CREDITS.md) (Quaternius CC0-1.0).
