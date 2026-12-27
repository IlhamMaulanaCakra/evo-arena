# Kredit Aset 3D — EvoArena: Kawah Ouroboros (v2)

Seluruh model 3D (`.glb`) yang digunakan pada proyek ini berasal dari keluarga aset **KayKit** yang seragam dengan lisensi **Creative Commons Zero (CC0-1.0 / Public Domain)** oleh **Kay Lousberg** (`https://github.com/KayKit-Game-Assets`). Karakter dan kerangka telah dioptimasi (pemangkasan klip animasi yang tidak digunakan agar ukuran unduhan web lebih ringan), dan senjata kerangka dikemas ulang menjadi `.glb` mandiri dengan tekstur tertanam.

| File Lokal (`public/models/`) | Paket Sumber KayKit | Model Asli | Lisensi |
| :--- | :--- | :--- | :--- |
| `knight.glb` | `KayKit-Character-Pack-Adventures-1.0` | `Knight.glb` | CC0-1.0 |
| `witch.glb` | `KayKit-Character-Pack-Adventures-1.0` | `Mage.glb` | CC0-1.0 |
| `basilisk.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Rogue.glb` | CC0-1.0 |
| `spider.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Mage.glb` | CC0-1.0 |
| `wasp.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Minion.glb` | CC0-1.0 |
| `wolf.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Warrior.glb` | CC0-1.0 |
| `boss_chimera.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Mage.glb` (Arch-Lich) | CC0-1.0 |
| `boss_behemoth.glb` | `KayKit-Character-Pack-Adventures-1.0` | `Barbarian.glb` (Titan Ouroboros) | CC0-1.0 |
| `weapon_crossbow.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Crossbow.gltf` | CC0-1.0 |
| `weapon_staff.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Staff.gltf` | CC0-1.0 |
| `weapon_blade.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Blade.gltf` | CC0-1.0 |
| `weapon_axe.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Axe.gltf` | CC0-1.0 |
| `weapon_shield.glb` | `KayKit-Character-Pack-Skeletons-1.0` | `Skeleton_Shield_Large_A.gltf` | CC0-1.0 |
| `column.glb` | `KayKit-Dungeon-Remastered-1.0` | `pillar_decorated.gltf.glb` | CC0-1.0 |
| `column_broken.glb` | `KayKit-Dungeon-Remastered-1.0` | `rubble_large.gltf.glb` | CC0-1.0 |
| `candelabrum.glb` | `KayKit-Dungeon-Remastered-1.0` | `torch_lit.gltf.glb` | CC0-1.0 |
| `book.glb` | `KayKit-Dungeon-Remastered-1.0` | `candle_triple.gltf.glb` | CC0-1.0 |
| `chest_gold.glb` | `KayKit-Dungeon-Remastered-1.0` | `chest_gold.glb` | CC0-1.0 |
| `wall_arched.glb` | `KayKit-Dungeon-Remastered-1.0` | `wall_arched.gltf.glb` | CC0-1.0 |
| `banner_red.glb` | `KayKit-Dungeon-Remastered-1.0` | `banner_patternA_red.gltf.glb` | CC0-1.0 |

## Dekoder & Audio
- **Draco glTF Decoder** (`public/draco/`): dibundel lokal dari paket `three` (MIT License) agar pemuatan model berjalan 100% offline.
- **Tekstur Rune Arena, VFX & Audio Sintetis**: seluruhnya dibuat secara prosedural menggunakan HTML5 Canvas API dan Web Audio API tanpa aset pihak ketiga tambahan.
