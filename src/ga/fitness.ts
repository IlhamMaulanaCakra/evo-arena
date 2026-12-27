import type { CombatMetrics, PlayerProfile, SpeciesId } from '../types.ts';

/**
 * Anti-coward fitness function:
 * Rewards active combat pressure, hits dealt, graze threat, dodges, and flushing player out of cover.
 * Penalizes passive hiding so evolution always produces aggressive, engaging monsters.
 */
export function computeFitness(metrics: CombatMetrics): number {
  const raw =
    metrics.damageDealt * 140 +
    metrics.grazeCaused * 18 +
    metrics.effectivePressureTime * 6 +
    metrics.dodgeCount * 12 +
    metrics.coverFlushBonus * 25 -
    metrics.passiveHidePenalty * 15;
  return Number(Math.max(1, raw).toFixed(2));
}

export function createEmptyMetrics(): CombatMetrics {
  return {
    damageDealt: 0,
    grazeCaused: 0,
    effectivePressureTime: 0,
    dodgeCount: 0,
    coverFlushBonus: 0,
    passiveHidePenalty: 0,
    survivalTime: 0,
    playerDamageTakenFromThis: 0,
  };
}

/** Tracks player movement and combat habits across a wave for GA & Companion adaptation. */
export class PlayerHabitProfiler {
  private cwTicks = 0;
  private ccwTicks = 0;
  private rangeSum = 0;
  private coverTicks = 0;
  private focusTicks = 0;
  private edgeTicks = 0;
  private speedSum = 0;
  private dashCount = 0;
  private elapsedSec = 0;
  private samples = 0;
  private lastAngle: number | null = null;
  private damageBySpecies: Record<SpeciesId, number> = {
    basilisk: 0,
    spider: 0,
    wasp: 0,
    wolf: 0,
  };

  reset(): void {
    this.cwTicks = 0;
    this.ccwTicks = 0;
    this.rangeSum = 0;
    this.coverTicks = 0;
    this.focusTicks = 0;
    this.edgeTicks = 0;
    this.speedSum = 0;
    this.dashCount = 0;
    this.elapsedSec = 0;
    this.samples = 0;
    this.lastAngle = null;
    this.damageBySpecies = { basilisk: 0, spider: 0, wasp: 0, wolf: 0 };
  }

  recordSample(input: {
    dt: number;
    playerX: number;
    playerZ: number;
    playerSpeed: number;
    nearestEnemyDist: number;
    isNearPillar: boolean;
    isFocused: boolean;
    arenaRadius: number;
  }): void {
    this.elapsedSec += input.dt;
    this.samples += 1;
    this.rangeSum += input.nearestEnemyDist;
    this.speedSum += input.playerSpeed;

    if (input.isNearPillar) this.coverTicks += 1;
    if (input.isFocused) this.focusTicks += 1;
    const distFromCenter = Math.hypot(input.playerX, input.playerZ);
    if (distFromCenter >= input.arenaRadius * 0.78) this.edgeTicks += 1;

    // Angular direction relative to arena center detects CW vs CCW circling.
    const angle = Math.atan2(input.playerZ, input.playerX);
    if (this.lastAngle !== null && distFromCenter > 1.2) {
      let delta = angle - this.lastAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > 0.002) {
        // On top-down XZ (+Z down screen, +X right), positive atan2 delta is clockwise.
        if (delta > 0) this.cwTicks += 1;
        else this.ccwTicks += 1;
      }
    }
    this.lastAngle = angle;
  }

  recordDash(): void {
    this.dashCount += 1;
  }

  recordDamageTaken(species: SpeciesId, amount = 1): void {
    this.damageBySpecies[species] = (this.damageBySpecies[species] ?? 0) + amount;
  }

  snapshot(): PlayerProfile {
    const turnTotal = this.cwTicks + this.ccwTicks;
    const cwRatio = turnTotal > 0 ? this.cwTicks / turnTotal : 0.5;
    const denom = Math.max(1, this.samples);
    const dashRate = this.elapsedSec > 0.5 ? (this.dashCount / this.elapsedSec) * 10 : 0;

    return {
      cwRatio: Number(cwRatio.toFixed(3)),
      avgCombatRange: Number((this.rangeSum / denom).toFixed(2)),
      pillarCoverRatio: Number((this.coverTicks / denom).toFixed(3)),
      focusRatio: Number((this.focusTicks / denom).toFixed(3)),
      dashRate: Number(dashRate.toFixed(2)),
      edgeRatio: Number((this.edgeTicks / denom).toFixed(3)),
      avgPlayerSpeed: Number((this.speedSum / denom).toFixed(2)),
      damageBySpecies: { ...this.damageBySpecies },
      sampleCount: this.samples,
    };
  }
}

export function createNeutralProfile(): PlayerProfile {
  return {
    cwRatio: 0.5,
    avgCombatRange: 8.0,
    pillarCoverRatio: 0.15,
    focusRatio: 0.25,
    dashRate: 3.0,
    edgeRatio: 0.2,
    avgPlayerSpeed: 4.5,
    damageBySpecies: { basilisk: 0, spider: 0, wasp: 0, wolf: 0 },
    sampleCount: 0,
  };
}
