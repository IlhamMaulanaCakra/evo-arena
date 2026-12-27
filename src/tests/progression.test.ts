import { describe, expect, it } from 'vitest';
import { HERO_META } from '../engine/constants.ts';
import {
  computeHitDamage,
  resolveShrineGamble,
  rollBossRelics,
  rollWaveCards,
  TRANSMUTATION_CARDS,
} from '../engine/progression.ts';
import { SeededRng } from '../ga/seededRng.ts';

describe('RNG Progression, Cursed Cards, Shrine & Damage Calc', () => {
  it('rolls 3 unique Transmutation Cards including cursed pacts frequently', () => {
    const rng = new SeededRng(303);
    let sawCursed = false;
    for (let i = 0; i < 20; i++) {
      const cards = rollWaveCards(rng, 2, []);
      expect(cards).toHaveLength(3);
      expect(new Set(cards.map((c) => c.id)).size).toBe(3);
      if (cards.some((c) => c.rarity === 'cursed')) sawCursed = true;
    }
    expect(sawCursed).toBe(true);
  });

  it('applies cursed trade-offs properly (e.g., Kawah Kaca)', () => {
    const glass = TRANSMUTATION_CARDS.find((c) => c.id === 'x_glass_crucible')!;
    const stats = { ...HERO_META.knight.baseStats };
    const state = { hp: 5, maxHpDelta: 0, bombs: 2 };
    const prevDmg = stats.damage;
    glass.apply(stats, state);
    expect(stats.damage).toBeGreaterThan(prevDmg * 1.7);
    expect(stats.maxHp).toBe(4);
    expect(state.hp).toBe(4);
  });

  it('rolls 3 unique Magnum Opus Relics', () => {
    const rng = new SeededRng(88);
    const relics = rollBossRelics(rng, ['rel_homing_lens']);
    expect(relics).toHaveLength(3);
    expect(relics.every((r) => r.id !== 'rel_homing_lens')).toBe(true);
  });

  it('resolves Shrine gambles across jackpot, mixed, and wrath outcomes', () => {
    const rng = new SeededRng(999);
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const res = resolveShrineGamble(rng, i % 2 === 0 ? 'essence' : 'heart');
      seen.add(res.outcome);
    }
    expect(seen.has('jackpot')).toBe(true);
    expect(seen.has('mixed')).toBe(true);
    expect(seen.has('wrath')).toBe(true);
  });

  it('guarantees Crit on Tandem-marked targets and supports Dadu Aether jackpots', () => {
    const rng = new SeededRng(7);
    const stats = { ...HERO_META.witch.baseStats, critChance: 0 };
    const tandemHit = computeHitDamage(
      20,
      stats,
      { isFocused: false, isTandemMarked: true, comboMult: 3.0, recentGrazeBoost: false },
      rng
    );
    expect(tandemHit.tier).toBe('overcrit');
    expect(tandemHit.amount).toBeGreaterThan(35);

    const diceStats = { ...stats, aetherDice: true };
    let sawJackpot = false;
    let sawLow = false;
    for (let i = 0; i < 120; i++) {
      const h = computeHitDamage(
        20,
        diceStats,
        { isFocused: false, isTandemMarked: false, comboMult: 1.0, recentGrazeBoost: false },
        rng
      );
      if (h.diceRoll === 'jackpot') sawJackpot = true;
      if (h.diceRoll === 'low') sawLow = true;
    }
    expect(sawJackpot).toBe(true);
    expect(sawLow).toBe(true);
  });
});
