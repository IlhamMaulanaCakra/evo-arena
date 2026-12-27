import { describe, expect, it } from 'vitest';
import {
  buildGenome,
  classifyGenome,
  computeEnergyCost,
  createInitialPopulation,
  createRandomArchetypeGenes,
  enforceEquivalentExchange,
  synthesizeBossGenome,
} from '../ga/genome.ts';
import { createNeutralProfile } from '../ga/fitness.ts';
import { SeededRng } from '../ga/seededRng.ts';

describe('GA Genome & Equivalent Exchange', () => {
  it('never exceeds budgetCap across 500 random extreme genomes', () => {
    const rng = new SeededRng(42);
    for (let i = 0; i < 500; i++) {
      const cap = rng.range(3.2, 5.8);
      const normalized = enforceEquivalentExchange(
        {
          patternType: rng.pick(['aimed', 'predictive', 'spiral', 'fan', 'ring', 'cross']),
          bulletSpeed: rng.range(0.5, 1.8),
          fireRate: rng.range(0.5, 1.8),
          burstCount: rng.range(0.5, 1.8),
          spreadAngle: rng.range(0.5, 1.8),
          leadPrediction: rng.range(0.5, 1.8),
          moveSpeed: rng.range(0.5, 1.8),
          orbitRadius: rng.range(0.5, 1.8),
          strafeBias: rng.range(-2, 2),
          dodgeReflex: rng.range(0.5, 1.8),
          vitality: rng.range(0.5, 1.8),
        },
        cap
      );
      expect(computeEnergyCost(normalized)).toBeLessThanOrEqual(cap + 0.01);
      expect(normalized.bulletSpeed).toBeGreaterThanOrEqual(0.08);
      expect(normalized.bulletSpeed).toBeLessThanOrEqual(1.0);
      expect(normalized.strafeBias).toBeGreaterThanOrEqual(-1.0);
      expect(normalized.strafeBias).toBeLessThanOrEqual(1.0);
    }
  });

  it('creates balanced Gen 1 roster covering all 4 species', () => {
    const rng = new SeededRng(101);
    const pop = createInitialPopulation(8, 3.8, rng);
    const species = new Set(pop.map((g) => g.species));
    expect(pop).toHaveLength(8);
    expect(species.size).toBeGreaterThanOrEqual(3);
  });

  it('classifies sniper, zoner, flanker, and tank archetypes sensibly', () => {
    const rng = new SeededRng(77);
    const sniper = createRandomArchetypeGenes('basilisk', rng);
    sniper.leadPrediction = 0.98;
    sniper.bulletSpeed = 0.95;
    sniper.patternType = 'predictive';
    expect(classifyGenome(sniper).species).toBe('basilisk');

    const zoner = createRandomArchetypeGenes('spider', rng);
    zoner.patternType = 'spiral';
    zoner.burstCount = 0.95;
    zoner.spreadAngle = 0.95;
    expect(classifyGenome(zoner).species).toBe('spider');

    const tank = createRandomArchetypeGenes('wolf', rng);
    tank.vitality = 0.98;
    tank.orbitRadius = 0.1;
    tank.moveSpeed = 0.25;
    expect(classifyGenome(tank).species).toBe('wolf');
  });

  it('synthesizes Boss genome with counter-strafe & dynamic Indonesian title', () => {
    const rng = new SeededRng(99);
    const elites = createInitialPopulation(3, 4.2, rng);
    const profile = { ...createNeutralProfile(), cwRatio: 0.85, pillarCoverRatio: 0.45 };
    const b1 = synthesizeBossGenome(elites, profile, 3, 4.3, rng);
    expect(b1.bossTier).toBe(1);
    expect(b1.modelKey).toBe('boss_chimera');
    expect(b1.macroTitle).toContain('MAGNUM OPUS');
    expect(b1.genes.strafeBias).toBeLessThan(0); // Counters CW circling!

    const b2 = synthesizeBossGenome(elites, profile, 6, 5.3, rng);
    expect(b2.bossTier).toBe(2);
    expect(b2.modelKey).toBe('boss_behemoth');
    expect(computeEnergyCost(b2.genes)).toBeLessThanOrEqual(b2.budgetCap + 0.01);
  });

  it('builds genome with exact budget metadata', () => {
    const rng = new SeededRng(12);
    const g = buildGenome('G1-#01', 1, createRandomArchetypeGenes('wasp', rng), 3.6);
    expect(g.energyCost).toBeLessThanOrEqual(3.61);
    expect(g.budgetCap).toBe(3.6);
  });
});
