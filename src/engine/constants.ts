import type { DifficultyId, HeroId, PlayerStats, SpeciesId } from '../types.ts';

export const ARENA_RADIUS = 15.0;
export const PLAYER_BOUND_RADIUS = 13.85;
export const PLAY_Y = 0.85;
export const CAMPAIGN_FINAL_GEN = 6;
export const FIXED_DT_CAP = 0.05;

export const PILLAR_RADIUS = 1.05;
export const PILLAR_MAX_HP = 120;
export const PILLAR_COORDS: ReadonlyArray<{ x: number; z: number }> = [
  { x: -6.2, z: -5.0 },
  { x: 6.2, z: -5.0 },
  { x: -6.2, z: 5.0 },
  { x: 6.2, z: 5.0 },
];

export const SPECIES_META: Record<
  SpeciesId,
  {
    name: string;
    modelKey: SpeciesId;
    baseColor: number;
    role: string;
  }
> = {
  basilisk: {
    name: 'Pemburu Panah Aether',
    modelKey: 'basilisk',
    baseColor: 0x3ef0c8,
    role: 'Penembak Prediktif',
  },
  spider: {
    name: 'Penyihir Kawah Terkutuk',
    modelKey: 'spider',
    baseColor: 0xc77dff,
    role: 'Pengunci Spiral & Cincin',
  },
  wasp: {
    name: 'Bayang Rangka Kilas',
    modelKey: 'wasp',
    baseColor: 0xff4d6d,
    role: 'Penyerang Samping Cepat',
  },
  wolf: {
    name: 'Ksatria Tulang Baja',
    modelKey: 'wolf',
    baseColor: 0xffbe3d,
    role: 'Pemburu Lapis Baja',
  },
};

export const HERO_META: Record<
  HeroId,
  {
    name: string;
    partnerTitle: string;
    role: string;
    weaponDesc: string;
    focusDesc: string;
    dashDesc: string;
    bombDesc: string;
    invulnSec: number;
    deflectRadius: number;
    baseStats: PlayerStats;
  }
> = {
  knight: {
    name: 'Ksatria Segel',
    partnerTitle: 'Rekan: Ksatria Segel (Pelindung)',
    role: 'Jarak Menengah • Deflect Roll • Tangguh',
    weaponDesc: 'Sabetan Rune (3 sabit lebar)',
    focusDesc: 'Hantaman padat DPS tinggi',
    dashDesc: 'Guling Segel (menghapus peluru di sekitar)',
    bombDesc: 'Kubah Penolak',
    invulnSec: 1.35,
    deflectRadius: 2.8,
    baseStats: {
      maxHp: 5,
      damage: 24,
      fireRate: 4.8,
      moveSpeed: 9.4,
      focusSpeed: 4.7,
      bulletSpeed: 25,
      critChance: 0.15,
      critMultiplier: 1.85,
      grazeRadiusMult: 1.0,
      dashCooldown: 0.65,
      dashDistance: 4.7,
      hitboxRadius: 0.34,
      bombChargeMult: 1.0,
      maxBombs: 3,
      essenceMult: 1.0,
      scoreMult: 1.0,
      focusDamageMult: 1.25,
      companionStaminaMult: 1.0,
      companionDamageMult: 1.0,
      extraVolatility: 0,
      rngLuck: 0,
      aetherDice: false,
      unstableFocus: false,
      grazeCritBoost: false,
      homingEveryThird: false,
      grazeDetonate: false,
      dashMirrorVolley: false,
      corrosionDot: false,
      focusOverclock: false,
      ricochetSigil: false,
      catalystBomb: false,
      pillarBastion: false,
    },
  },
  witch: {
    name: 'Penyihir Kawah',
    partnerTitle: 'Rekan: Penyihir Kawah (Penembak Silang)',
    role: 'Jarak Jauh • Sinar Fokus • Graze Luas',
    weaponDesc: 'Jarum Aether Kembar (cepat & akurat)',
    focusDesc: 'Sinar Bintang 3D Penembus (piercing laser)',
    dashDesc: 'Kilas Aether (jarak jauh)',
    bombDesc: 'Badai Nova Aether',
    invulnSec: 1.1,
    deflectRadius: 0,
    baseStats: {
      maxHp: 4,
      damage: 14,
      fireRate: 6.2,
      moveSpeed: 9.8,
      focusSpeed: 4.9,
      bulletSpeed: 29,
      critChance: 0.18,
      critMultiplier: 1.95,
      grazeRadiusMult: 1.35,
      dashCooldown: 0.75,
      dashDistance: 6.1,
      hitboxRadius: 0.31,
      bombChargeMult: 1.1,
      maxBombs: 3,
      essenceMult: 1.0,
      scoreMult: 1.0,
      focusDamageMult: 1.32,
      companionStaminaMult: 1.0,
      companionDamageMult: 1.0,
      extraVolatility: 0,
      rngLuck: 0,
      aetherDice: false,
      unstableFocus: false,
      grazeCritBoost: false,
      homingEveryThird: false,
      grazeDetonate: false,
      dashMirrorVolley: false,
      corrosionDot: false,
      focusOverclock: false,
      ricochetSigil: false,
      catalystBomb: false,
      pillarBastion: false,
    },
  },
};

export const DIFFICULTY_META: Record<
  DifficultyId,
  {
    label: string;
    enemyHpMult: number;
    bulletSpeedMult: number;
    fireRateMult: number;
    scoreMult: number;
    essenceMult: number;
    desc: string;
  }
> = {
  normal: {
    label: 'Normal (Seimbang)',
    enemyHpMult: 1.0,
    bulletSpeedMult: 1.0,
    fireRateMult: 1.0,
    scoreMult: 1.0,
    essenceMult: 1.0,
    desc: 'Ritme ideal untuk menikmati adaptasi GA & pola danmaku.',
  },
  expert: {
    label: 'Ahli (Danmaku Padat)',
    enemyHpMult: 1.25,
    bulletSpeedMult: 1.18,
    fireRateMult: 1.22,
    scoreMult: 1.45,
    essenceMult: 1.25,
    desc: 'Peluru lebih cepat & rapat, skor dan Esensi melimpah.',
  },
};

export function isBossGeneration(gen: number): boolean {
  return gen > 0 && gen % 3 === 0;
}

export function getWaveBudget(gen: number): number {
  return Math.min(5.8, 3.6 + Math.max(0, gen - 1) * 0.34);
}

export function getBasePopulationCount(gen: number): number {
  if (isBossGeneration(gen)) return 1;
  const table: Record<number, number> = { 1: 8, 2: 10, 4: 12, 5: 14 };
  if (table[gen]) return table[gen];
  return Math.min(18, 12 + Math.floor((gen - 4) * 0.6));
}

export const COMBO_TIERS: ReadonlyArray<{ minCombo: number; mult: number; label: string }> = [
  { minCombo: 0, mult: 1.0, label: 'Tenang' },
  { minCombo: 8, mult: 1.5, label: 'Selaras' },
  { minCombo: 20, mult: 2.0, label: 'Resonansi' },
  { minCombo: 38, mult: 3.0, label: 'Amuk Aether' },
  { minCombo: 60, mult: 5.0, label: 'OVERDRIVE' },
];

export function getComboTier(comboPoints: number): { mult: number; label: string } {
  let active = COMBO_TIERS[0];
  for (const tier of COMBO_TIERS) {
    if (comboPoints >= tier.minCombo) active = tier;
  }
  return { mult: active.mult, label: active.label };
}

export const LOCAL_STORAGE_KEY = 'evoarena_kawah_ouroboros_v1';
export const COMPANION_RECOVERY_SEC = 4.0;
export const TANDEM_DURATION_SEC = 6.0;
export const TANDEM_COOLDOWN_SEC = 7.5;
export const GRAZE_BASE_RADIUS = 1.45;
export const ENEMY_BULLET_RADIUS_ORB = 0.28;
export const ENEMY_BULLET_RADIUS_NEEDLE = 0.22;
export const ENEMY_BULLET_RADIUS_CRESCENT = 0.34;
export const WOLF_LUNGE_TELEGRAPH_SEC = 0.55;
export const BOSS_SLAM_TELEGRAPH_SEC = 0.65;
