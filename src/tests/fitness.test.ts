import { describe, expect, it } from 'vitest';
import { computeFitness, createEmptyMetrics, PlayerHabitProfiler } from '../ga/fitness.ts';

describe('Fitness & PlayerHabitProfiler', () => {
  it('scores aggressive pressuring monsters far above passive hiders', () => {
    const passive = createEmptyMetrics();
    passive.survivalTime = 30;
    passive.passiveHidePenalty = 25;

    const aggressive = createEmptyMetrics();
    aggressive.survivalTime = 14;
    aggressive.effectivePressureTime = 14;
    aggressive.grazeCaused = 8;
    aggressive.damageDealt = 1;
    aggressive.dodgeCount = 3;
    aggressive.coverFlushBonus = 2;

    expect(computeFitness(aggressive)).toBeGreaterThan(computeFitness(passive) * 10);
    expect(computeFitness(passive)).toBeGreaterThanOrEqual(1);
  });

  it('detects clockwise circling and pillar-hugging habits', () => {
    const prof = new PlayerHabitProfiler();
    for (let i = 0; i < 60; i++) {
      const angle = i * 0.08; // positive delta => clockwise
      prof.recordSample({
        dt: 0.1,
        playerX: Math.cos(angle) * 6,
        playerZ: Math.sin(angle) * 6,
        playerSpeed: 5.5,
        nearestEnemyDist: 7.0,
        isNearPillar: true,
        isFocused: i % 2 === 0,
        arenaRadius: 15,
      });
    }
    prof.recordDash();
    prof.recordDamageTaken('basilisk', 2);

    const snap = prof.snapshot();
    expect(snap.cwRatio).toBeGreaterThan(0.9);
    expect(snap.pillarCoverRatio).toBeCloseTo(1.0, 2);
    expect(snap.focusRatio).toBeCloseTo(0.5, 2);
    expect(snap.damageBySpecies.basilisk).toBe(2);
    expect(snap.dashRate).toBeGreaterThan(1.0);
  });
});
