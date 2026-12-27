import type { PillarState } from '../types.ts';

export interface AutoAimCandidate {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  isElite: boolean;
  isBonusAlpha: boolean;
}

export interface AutoAimInput {
  playerX: number;
  playerZ: number;
  enemies: ReadonlyArray<AutoAimCandidate>;
  tandemTargetId: string | null;
  pillars: ReadonlyArray<PillarState>;
  currentTargetId: string | null;
  bulletSpeed?: number;
  ignorePillars?: boolean;
}

export interface AutoAimResult {
  targetId: string | null;
  targetX: number;
  targetZ: number;
  aimX: number;
  aimZ: number;
  hasLos: boolean;
}

/**
 * Checks whether segment (ax, az) -> (bx, bz) avoids intersecting any intact/cracked cover pillar.
 */
export function hasClearLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  pillars: ReadonlyArray<Pick<PillarState, 'x' | 'z' | 'radius' | 'status'>>
): boolean {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 1e-6) return true;

  for (const p of pillars) {
    if (p.status === 'broken') continue;
    const apx = p.x - ax;
    const apz = p.z - az;
    const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / abLenSq));
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const distSq = (p.x - cx) * (p.x - cx) + (p.z - cz) * (p.z - cz);
    const marginR = p.radius * 0.92;
    if (distSq < marginR * marginR) {
      return false;
    }
  }
  return true;
}

/**
 * Selects optimal Auto-Aim target:
 *   1) Clear Line-of-Sight around cover pillars (unless piercing beam overrides)
 *   2) Tandem-marked enemy (100% crit synergy)
 *   3) Bonus Alpha / Boss / Elite priority
 *   4) Proximity + small hysteresis bonus to prevent lock jitter
 */
export function selectAutoAimTarget(input: AutoAimInput): AutoAimResult | null {
  const { playerX, playerZ, enemies, tandemTargetId, pillars, currentTargetId, ignorePillars } =
    input;
  if (enemies.length === 0) return null;

  let best: AutoAimCandidate | null = null;
  let bestScore = -Infinity;
  let bestLos = false;

  for (const e of enemies) {
    const dist = Math.hypot(e.x - playerX, e.z - playerZ);
    const los = ignorePillars ? true : hasClearLineOfSight(playerX, playerZ, e.x, e.z, pillars);

    let score = 0;
    if (los) score += 36;
    if (e.id === tandemTargetId) score += 48;
    if (e.isBonusAlpha) score += 22;
    if (e.isBoss) score += 16;
    if (e.isElite) score += 10;
    score += Math.max(0, 18 - dist) * 2.2;
    if (e.id === currentTargetId) score += 6.5;

    if (score > bestScore) {
      bestScore = score;
      best = e;
      bestLos = los;
    }
  }

  if (!best) return null;

  // Apply gentle predictive velocity lead so fast-strafing skeletons get hit reliably
  const dist = Math.hypot(best.x - playerX, best.z - playerZ);
  const spd = Math.max(12, input.bulletSpeed ?? 26);
  const flightTime = Math.min(0.45, dist / spd);
  const leadFactor = 0.22;

  return {
    targetId: best.id,
    targetX: best.x,
    targetZ: best.z,
    aimX: best.x + best.vx * flightTime * leadFactor,
    aimZ: best.z + best.vz * flightTime * leadFactor,
    hasLos: bestLos,
  };
}
