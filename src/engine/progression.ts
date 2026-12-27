import type {
  CardRarity,
  DamageCalcContext,
  DamageCalcResult,
  PlayerStats,
  RelicDef,
  ShrineOutcomeType,
  ShrineResult,
  UpgradeCard,
} from '../types.ts';
import type { SeededRng } from '../ga/seededRng.ts';

export const RARITY_LABELS_ID: Record<CardRarity, string> = {
  common: 'BIASA',
  rare: 'LANGKA',
  mythic: 'MITOS',
  cursed: 'TERKUTUK',
};

export const TRANSMUTATION_CARDS: readonly UpgradeCard[] = [
  // ---- BIASA (Common) ----
  {
    id: 'c_sharp_rune',
    title: 'Rune Tajam',
    rarity: 'common',
    prosText: '+18% Kerusakan Dasar',
    lore: 'Goresan alkimia sederhana pada proyektil.',
    apply: (s) => {
      s.damage *= 1.18;
    },
  },
  {
    id: 'c_swift_cast',
    title: 'Aliran Cepat',
    rarity: 'common',
    prosText: '+16% Kecepatan Tembak',
    lore: 'Aether mengalir lebih deras di urat tangan.',
    apply: (s) => {
      s.fireRate *= 1.16;
    },
  },
  {
    id: 'c_keen_eye',
    title: 'Mata Elang Kawah',
    rarity: 'common',
    prosText: '+10% Peluang Crit • +15% Crit Damage',
    lore: 'Membaca celah pada cangkang chimera.',
    apply: (s) => {
      s.critChance = Math.min(0.85, s.critChance + 0.1);
      s.critMultiplier += 0.15;
    },
  },
  {
    id: 'c_light_step',
    title: 'Langkah Bayang',
    rarity: 'common',
    prosText: '+14% Kecepatan Gerak • -12% Cooldown Dash',
    lore: 'Debu Sanctum tak sempat menahan jejakmu.',
    apply: (s) => {
      s.moveSpeed *= 1.14;
      s.focusSpeed *= 1.1;
      s.dashCooldown *= 0.88;
    },
  },
  {
    id: 'c_essence_siphon',
    title: 'Cawan Pengumpul',
    rarity: 'common',
    prosText: '+35% Drop Esensi • +20% Pengisian Ledakan Segel',
    lore: 'Residu mutan terkumpul lebih murni.',
    apply: (s) => {
      s.essenceMult += 0.35;
      s.bombChargeMult += 0.2;
    },
  },
  // ---- LANGKA (Rare) ----
  {
    id: 'r_twin_harmony',
    title: 'Harmoni Rekanan',
    rarity: 'rare',
    prosText: '+35% Kerusakan Rekan AI • +25% Daya Tahan Rekan AI',
    lore: 'Dua penjaga, satu detak lingkaran transmutasi.',
    apply: (s) => {
      s.companionDamageMult += 0.35;
      s.companionStaminaMult += 0.25;
    },
  },
  {
    id: 'r_razor_graze',
    title: 'Tepian Berduri',
    rarity: 'rare',
    prosText: '+30% Radius Graze • +30% Skor & +12% Crit',
    lore: 'Menyerempet maut memperuncing naluri tempur.',
    apply: (s) => {
      s.grazeRadiusMult += 0.3;
      s.scoreMult += 0.3;
      s.critChance = Math.min(0.88, s.critChance + 0.12);
    },
  },
  {
    id: 'r_golden_vein',
    title: 'Urat Emas',
    rarity: 'rare',
    prosText: '+28% Kerusakan Dasar • +25% Crit Damage',
    lore: 'Alkimia mengubah proyektil menjadi tombak emas.',
    apply: (s) => {
      s.damage *= 1.28;
      s.critMultiplier += 0.25;
    },
  },
  {
    id: 'r_vital_flask',
    title: 'Ramuan Prima',
    rarity: 'rare',
    prosText: '+1 Hati Maksimal & Pulihkan +2 Hati',
    lore: 'Sulaman kehidupan yang lolos dari Kawah.',
    apply: (s, state) => {
      s.maxHp += 1;
      state.maxHpDelta += 1;
      state.hp = Math.min(s.maxHp, state.hp + 2);
    },
  },
  // ---- MITOS (Mythic) ----
  {
    id: 'm_astral_fury',
    title: 'Murka Astral',
    rarity: 'mythic',
    prosText: '+35% Kerusakan • +25% Kecepatan Tembak • +15% Crit',
    lore: 'Fragmen bintang murni yang membakar segalanya.',
    apply: (s) => {
      s.damage *= 1.35;
      s.fireRate *= 1.25;
      s.critChance = Math.min(0.92, s.critChance + 0.15);
    },
  },
  {
    id: 'm_sovereign_seal',
    title: 'Segel Agung',
    rarity: 'mythic',
    prosText: '+1 Slot Ledakan Segel • Isi Penuh • +45% Crit Damage',
    lore: 'Menjinakkan amukan Kawah menjadi perisai cahaya.',
    apply: (s, state) => {
      s.maxBombs += 1;
      state.bombs = Math.min(s.maxBombs, state.bombs + 2);
      s.critMultiplier += 0.45;
    },
  },
  {
    id: 'm_lucky_star',
    title: 'Bintang Keberuntungan',
    rarity: 'mythic',
    prosText: '+18% Crit • +35% Esensi • +RNG Mitos & Jackpot',
    lore: 'Takdir miring sejenak memihak sang Penjaga.',
    apply: (s) => {
      s.critChance = Math.min(0.92, s.critChance + 0.18);
      s.essenceMult += 0.35;
      s.rngLuck += 0.25;
    },
  },
  // ---- TERKUTUK / VOLATIL (High Risk, High Dopamine!) ----
  {
    id: 'x_glass_crucible',
    title: 'Kawah Kaca',
    rarity: 'cursed',
    prosText: '+75% Kerusakan • +40% Crit Damage',
    consText: '-1 Hati Maksimal (min. 1) • Hitbox +18%',
    lore: 'Rapuh bagai kristal, tajam bagai hukuman.',
    apply: (s, state) => {
      s.damage *= 1.75;
      s.critMultiplier += 0.4;
      if (s.maxHp > 1) {
        s.maxHp -= 1;
        state.maxHpDelta -= 1;
        state.hp = Math.min(state.hp, s.maxHp);
      }
      s.hitboxRadius *= 1.18;
    },
  },
  {
    id: 'x_aether_dice',
    title: 'Dadu Aether',
    rarity: 'cursed',
    prosText: 'Tiap tembakan berjudi: 15% JACKPOT 4.0× OVERCRIT, 35% 1.5×',
    consText: '50% tembakan hanya menghasilkan 0.6× kerusakan',
    lore: 'Lempar nasib di setiap tarikan pelatuk.',
    apply: (s) => {
      s.aetherDice = true;
      s.scoreMult += 0.2;
    },
  },
  {
    id: 'x_mutagen_blood',
    title: 'Darah Mutasi',
    rarity: 'cursed',
    prosText: '+45% Kecepatan Tembak • +20% Gerak • +50% Esensi & Skor',
    consText: 'Volatilitas Mutasi monster naik +30% (lebih liar!)',
    lore: 'Kau dan monster meminum racun evolusi yang sama.',
    apply: (s) => {
      s.fireRate *= 1.45;
      s.moveSpeed *= 1.2;
      s.essenceMult += 0.5;
      s.scoreMult += 0.5;
      s.extraVolatility += 0.3;
    },
  },
  {
    id: 'x_blade_pact',
    title: 'Perjanjian Pisau',
    rarity: 'cursed',
    prosText: 'Graze mengisi Bom 2.5× & memicu +35% Crit sementara',
    consText: 'Cooldown Dash melambat +30%',
    lore: 'Menari lebih dekat ke maut, atau tertebas habis.',
    apply: (s) => {
      s.grazeCritBoost = true;
      s.bombChargeMult *= 2.1;
      s.dashCooldown *= 1.3;
    },
  },
  {
    id: 'x_partner_siphon',
    title: 'Hisap Jiwa Rekanan',
    rarity: 'cursed',
    prosText: '+50% Kerusakanmu • +20% Peluang Crit',
    consText: 'Daya tahan Rekan AI -40% (lebih cepat pulih ulang)',
    lore: 'Menarik sebagian nyala Aether dari sang sekutu.',
    apply: (s) => {
      s.damage *= 1.5;
      s.critChance = Math.min(0.92, s.critChance + 0.2);
      s.companionStaminaMult *= 0.6;
    },
  },
  {
    id: 'x_unstable_focus',
    title: 'Sumpah Fokus Liar',
    rarity: 'cursed',
    prosText: 'Kerusakan saat Fokus +65% & Proyektil +25% cepat',
    consText: 'Gerak saat tidak Fokus melambat -12%',
    lore: 'Tenaga terkunci hanya bagi mereka yang berani melambat.',
    apply: (s) => {
      s.unstableFocus = true;
      s.focusDamageMult += 0.65;
      s.bulletSpeed *= 1.25;
      s.moveSpeed *= 0.88;
    },
  },
];

export const MAGNUM_OPUS_RELICS: readonly RelicDef[] = [
  {
    id: 'rel_homing_lens',
    title: 'Lensa Pelacak',
    shortDesc: 'Tembakan ke-3 mengejar target',
    effectText: 'Setiap tembakan ke-3 melengkung mengejar monster terdekat.',
    lore: 'Kaca mata alchemist buta yang melihat jejak panas.',
    accentColor: '#5ce1e6',
    apply: (s) => {
      s.homingEveryThird = true;
      return {};
    },
  },
  {
    id: 'rel_graze_shard',
    title: 'Pecahan Graze',
    shortDesc: '10 Graze = ledakan otomatis',
    effectText: 'Setiap 10 Graze menembakkan percikan petir besar ke musuh terdekat.',
    lore: 'Bunga api dari nyaris mati tersimpan sebagai amarah.',
    accentColor: '#00f5ff',
    apply: (s) => {
      s.grazeDetonate = true;
      return {};
    },
  },
  {
    id: 'rel_mirror_roll',
    title: 'Cermin Guling',
    shortDesc: 'Dash melempar 3 proyektil balasan',
    effectText: 'Setiap Dash melepaskan 3 proyektil balasan + CD Dash -20%.',
    lore: 'Bayanganmu tertinggal dan ikut menyerang.',
    accentColor: '#ffd166',
    apply: (s) => {
      s.dashMirrorVolley = true;
      s.dashCooldown *= 0.8;
      return {};
    },
  },
  {
    id: 'rel_corrosion',
    title: 'Bisa Korosi',
    shortDesc: 'Racun DoT 3 detik',
    effectText: 'Serangan mengikis HP monster secara berkala selama 3 detik.',
    lore: 'Dipersuling langsung dari taring Basilisk Alpha.',
    accentColor: '#72ef72',
    apply: (s) => {
      s.corrosionDot = true;
      return {};
    },
  },
  {
    id: 'rel_focus_circuit',
    title: 'Sirkuit Fokus',
    shortDesc: 'Fokus +40% DMG & hitbox -15%',
    effectText: 'Mode Fokus memberi +40% kerusakan dan mengecilkan inti hitbox 15%.',
    lore: 'Geometri presisi menyempitkan keberadaanmu.',
    accentColor: '#9b72ff',
    apply: (s) => {
      s.focusOverclock = true;
      s.focusDamageMult += 0.4;
      s.hitboxRadius *= 0.85;
      return {};
    },
  },
  {
    id: 'rel_prima_heart',
    title: 'Jantung Prima Materia',
    shortDesc: '+1 Max Hati & +2 Pulih',
    effectText: 'Menambah +1 Hati Maksimal dan langsung memulihkan +2 Hati.',
    lore: 'Kristal hidup yang terus berdenyut hangat.',
    accentColor: '#ff4d8d',
    apply: (s) => {
      s.maxHp += 1;
      return { heal: 2 };
    },
  },
  {
    id: 'rel_ricochet_sigil',
    title: 'Gema Pantulan',
    shortDesc: 'Tembakan memantul 1×',
    effectText: 'Proyektil memantul 1× dari pilar/dinding menuju monster terdekat.',
    lore: 'Dinding Sanctum ikut menghukum para chimera.',
    accentColor: '#ffaa33',
    apply: (s) => {
      s.ricochetSigil = true;
      return {};
    },
  },
  {
    id: 'rel_catalyst_bomb',
    title: 'Katalis Ledakan',
    shortDesc: '+1 Slot Bom & isi +35% cepat',
    effectText: 'Slot Ledakan Segel +1, isi ulang +35% lebih cepat, bonus +1 Bom.',
    lore: 'Ledakan berantai yang merobek kabut Kawah.',
    accentColor: '#ff7043',
    apply: (s) => {
      s.maxBombs += 1;
      s.bombChargeMult *= 1.35;
      return { addBomb: 1 };
    },
  },
  {
    id: 'rel_pillar_bastion',
    title: 'Perisai Pilar',
    shortDesc: 'Dekat pilar: +20% Fire Rate',
    effectText: 'Dekat pilar utuh menaikkan fire rate +20% & daya tahan pilar 2× lipat.',
    lore: 'Batu kuno mengakui keberanianmu.',
    accentColor: '#e0c068',
    apply: (s) => {
      s.pillarBastion = true;
      return {};
    },
  },
];

function pickCardRarity(rng: SeededRng, generation: number, rngLuck: number): CardRarity {
  const mythicBoost = Math.min(0.18, Math.max(0, generation - 2) * 0.025 + rngLuck * 0.15);
  const r = rng.next();
  if (r < 0.09 + mythicBoost) return 'mythic';
  if (r < 0.36 + mythicBoost) return 'rare';
  return 'common';
}

/**
 * Rolls 3 Transmutation Cards between waves.
 * Slot 3 has a 65% chance to be a tempting Cursed/Volatile pact!
 */
export function rollWaveCards(
  rng: SeededRng,
  generation: number,
  ownedCardIds: readonly string[],
  rngLuck = 0
): UpgradeCard[] {
  const chosen: UpgradeCard[] = [];
  const usedIds = new Set<string>();

  const pickFrom = (pool: readonly UpgradeCard[]): UpgradeCard | null => {
    const filtered = pool.filter(
      (c) => !usedIds.has(c.id) && !(c.rarity === 'cursed' && ownedCardIds.includes(c.id))
    );
    if (filtered.length === 0) return null;
    const picked = rng.pick(filtered);
    usedIds.add(picked.id);
    return picked;
  };

  for (let slot = 0; slot < 3; slot++) {
    let targetRarity: CardRarity;
    if (slot === 2 && rng.chance(0.65)) {
      targetRarity = 'cursed';
    } else {
      targetRarity = pickCardRarity(rng, generation, rngLuck);
    }

    const pool = TRANSMUTATION_CARDS.filter((c) => c.rarity === targetRarity);
    const card =
      pickFrom(pool) ??
      pickFrom(TRANSMUTATION_CARDS.filter((c) => c.rarity === 'rare')) ??
      pickFrom(TRANSMUTATION_CARDS);
    if (card) chosen.push(card);
  }
  return chosen;
}

/** Rolls 3 unowned Magnum Opus Relics after defeating a Boss. */
export function rollBossRelics(rng: SeededRng, ownedRelicIds: readonly string[]): RelicDef[] {
  const remaining = MAGNUM_OPUS_RELICS.filter((r) => !ownedRelicIds.includes(r.id));
  const pool = [...(remaining.length >= 3 ? remaining : MAGNUM_OPUS_RELICS)];
  const result: RelicDef[] = [];
  while (result.length < 3 && pool.length > 0) {
    const idx = rng.int(0, pool.length - 1);
    result.push(pool.splice(idx, 1)[0]);
  }
  return result;
}

/**
 * Altar Taruhan Kawah (Shrine of Volatility):
 * 45% Jackpot | 35% Mixed Transmutation | 20% Wrath (Bonus Alpha + Gold Chest drop!)
 */
export function resolveShrineGamble(
  rng: SeededRng,
  betType: 'essence' | 'heart',
  rngLuck = 0
): ShrineResult {
  const roll = rng.next();
  const jackpotThreshold = Math.min(0.65, 0.45 + rngLuck * 0.25);
  const mixedThreshold = jackpotThreshold + 0.35;

  let outcome: ShrineOutcomeType;
  if (roll < jackpotThreshold) outcome = 'jackpot';
  else if (roll < mixedThreshold) outcome = 'mixed';
  else outcome = 'wrath';

  if (outcome === 'jackpot') {
    if (betType === 'heart') {
      const mythicPool = TRANSMUTATION_CARDS.filter((c) => c.rarity === 'mythic');
      const bonusCard = rng.pick(mythicPool);
      return {
        outcome,
        betType,
        title: 'JACKPOT AGUNG!',
        description: `Kawah menerima darahmu! Dapat Kartu Mitos "${bonusCard.title}" + Bom Penuh!`,
        grantMythicCard: bonusCard,
        fullBomb: true,
        bonusCrit: 0.08,
      };
    }
    return {
      outcome,
      betType,
      title: 'JACKPOT ALKIMIA!',
      description: 'Cahaya emas meluap! +15% Crit permanen, +12% Damage, dan Bom terisi penuh.',
      bonusCrit: 0.15,
      bonusDamageMult: 1.12,
      fullBomb: true,
    };
  }

  if (outcome === 'mixed') {
    return {
      outcome,
      betType,
      title: 'Transmutasi Campuran',
      description: 'Kekuatan hadir bersama riak Aether: +22% Damage, namun Volatilitas monster +15%.',
      bonusDamageMult: 1.22,
      tempVolatility: 0.15,
      essenceGain: betType === 'heart' ? 60 : 25,
    };
  }

  return {
    outcome,
    betType,
    title: 'MURKA KAWAH!',
    description:
      'Seekor Alpha Mutan Bonus turun di wave berikutnya! Tumbangkan untuk Peti Emas hadiah ganda.',
    spawnBonusAlpha: true,
    tempVolatility: 0.1,
    heal: betType === 'heart' ? 0 : undefined,
  };
}

/**
 * Computes final floating-damage output including Crit, Overcrit, Combo,
 * Focus multiplier, Dadu Aether RNG jackpot, and Companion's Tanda Tandem guaranteed Crit.
 */
export function computeHitDamage(
  baseDamage: number,
  stats: PlayerStats,
  ctx: DamageCalcContext,
  rng: SeededRng
): DamageCalcResult {
  let dmg = baseDamage;
  let diceRoll: 'low' | 'mid' | 'jackpot' | undefined;

  if (ctx.isFocused) dmg *= stats.focusDamageMult;
  // Subtle combo damage bonus up to +35% at 5.0x overdrive.
  const comboDmgBonus = 1 + Math.min(0.35, (ctx.comboMult - 1) * 0.0875);
  dmg *= comboDmgBonus;

  const effectiveCritChance = Math.min(
    0.98,
    stats.critChance +
      (ctx.comboMult - 1) * 0.04 +
      (ctx.recentGrazeBoost ? 0.35 : 0)
  );

  let isCrit = ctx.isTandemMarked || rng.chance(effectiveCritChance);
  let tier: DamageCalcResult['tier'] = isCrit ? 'crit' : 'normal';

  if (isCrit) {
    dmg *= stats.critMultiplier;
  }

  if (stats.aetherDice) {
    const roll = rng.next();
    if (roll < 0.15) {
      diceRoll = 'jackpot';
      dmg *= 4.0;
      tier = 'jackpot';
      isCrit = true;
    } else if (roll < 0.5) {
      diceRoll = 'mid';
      dmg *= 1.5;
      if (isCrit) tier = 'overcrit';
    } else {
      diceRoll = 'low';
      dmg *= 0.6;
      if (!isCrit) tier = 'normal';
    }
  } else if (isCrit && (ctx.isTandemMarked && ctx.comboMult >= 3.0)) {
    tier = 'overcrit';
    dmg *= 1.25;
  }

  // Slight organic variance +/- 4% so numbers feel lively.
  dmg *= rng.range(0.96, 1.04);

  return {
    amount: Math.max(1, Math.round(dmg)),
    tier,
    diceRoll,
  };
}
