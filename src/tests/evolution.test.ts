import { describe, expect, it } from 'vitest';
import { computeDiversityIndex, evolveGeneration } from '../ga/evolution.ts';
import { createNeutralProfile } from '../ga/fitness.ts';
import { createInitialPopulation } from '../ga/genome.ts';
import { SeededRng } from '../ga/seededRng.ts';
import type { GAConfig } from '../types.ts';

describe('GA Evolution Engine', () => {
  it('preserves Top-2 Elites and tracks parent lineage IDs', () => {
    const rng = new SeededRng(55);
    const pop = createInitialPopulation(8, 3.8, rng);
    pop.forEach((g, idx) => {
      g.fitness = (idx + 1) * 10;
    });
    const config: GAConfig = {
      baseMutationRate: 0.16,
      populationScale: 1.0,
      extraVolatility: 0,
      difficulty: 'normal',
    };
    const res = evolveGeneration(pop, createNeutralProfile(), config, 2, 10, 4.0, 22, false, rng);
    expect(res.nextPopulation).toHaveLength(10);
    expect(res.nextPopulation[0].isElite).toBe(true);
    expect(res.nextPopulation[1].isElite).toBe(true);
    expect(res.nextPopulation[0].parentIds).toEqual(['G1-#08', 'G1-#08']);
    expect(res.summary.counterInsights.length).toBeGreaterThan(0);
    expect(res.summary.companionAdaptationNote).toContain('Rekan AI');
  });

  it('triggers higher volatility and immigrant mutants when diversity collapses', () => {
    const rng = new SeededRng(19);
    const base = createInitialPopulation(6, 4.0, rng)[0];
    const clones = Array.from({ length: 6 }, (_, i) => ({
      ...base,
      id: `G2-#0${i + 1}`,
      genes: { ...base.genes },
      fitness: 25,
    }));
    expect(computeDiversityIndex(clones)).toBe(0);

    const config: GAConfig = {
      baseMutationRate: 0.15,
      populationScale: 1.0,
      extraVolatility: 0,
      difficulty: 'normal',
    };
    const res = evolveGeneration(clones, createNeutralProfile(), config, 3, 8, 4.2, 8, false, rng);
    expect(res.summary.volatilityApplied).toBeGreaterThan(0.3);
    expect(res.summary.immigrantCount).toBe(2);
  });

  it('adapts measurably over 15 simulated generations against a CW pillar-hugging player', () => {
    const rng = new SeededRng(2026);
    const profile = {
      ...createNeutralProfile(),
      cwRatio: 0.9,
      pillarCoverRatio: 0.65,
      avgPlayerSpeed: 6.2,
    };
    const config: GAConfig = {
      baseMutationRate: 0.2,
      populationScale: 1.0,
      extraVolatility: 0,
      difficulty: 'normal',
    };

    let pop = createInitialPopulation(12, 3.6, rng);
    const initialAvgStrafe =
      pop.reduce((s, g) => s + g.genes.strafeBias, 0) / pop.length;
    const initialAvgLead =
      pop.reduce((s, g) => s + g.genes.leadPrediction, 0) / pop.length;

    for (let gen = 1; gen <= 15; gen++) {
      // Simulate fitness favoring CCW flankers & high lead accuracy
      for (const g of pop) {
        g.fitness =
          10 +
          Math.max(0, -g.genes.strafeBias) * 180 +
          g.genes.leadPrediction * 160 +
          g.genes.spreadAngle * 90;
      }
      const nextBudget = Math.min(5.8, 3.6 + gen * 0.25);
      const evolved = evolveGeneration(pop, profile, config, gen + 1, 12, nextBudget, 20, false, rng);
      pop = evolved.nextPopulation;
    }

    const finalAvgStrafe =
      pop.reduce((s, g) => s + g.genes.strafeBias, 0) / pop.length;
    const finalAvgLead =
      pop.reduce((s, g) => s + g.genes.leadPrediction, 0) / pop.length;

    expect(finalAvgStrafe).toBeLessThan(initialAvgStrafe);
    expect(finalAvgLead).toBeGreaterThan(initialAvgLead);
  });
});
