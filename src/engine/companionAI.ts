import { PLAYER_BOUND_RADIUS } from './constants.ts';
import type { CompanionStance, HeroId, PillarState, SpeciesId } from '../types.ts';
import { resolvePillarPushout } from './patterns.ts';

export interface CompanionTargetInfo {
  id: string;
  x: number;
  z: number;
  species: SpeciesId;
  isElite: boolean;
  isBoss: boolean;
  hp: number;
}

export interface CompanionStepInput {
  x: number;
  z: number;
  companionHero: HeroId;
  playerX: number;
  playerZ: number;
  playerHp: number;
  playerMaxHp: number;
  stanceOverride: CompanionStance;
  threatWeights: Record<SpeciesId, number>;
  enemies: ReadonlyArray<CompanionTargetInfo>;
  enemyBullets: ReadonlyArray<{ x: number; z: number; vx: number; vz: number }>;
  pillars: ReadonlyArray<PillarState>;
  dt: number;
}

export interface CompanionStepOutput {
  nextX: number;
  nextZ: number;
  vx: number;
  vz: number;
  effectiveStanceLabel: string;
  effectiveMode: 'protect' | 'hunt';
  targetId: string | null;
  targetX: number;
  targetZ: number;
  wantsDeflectRoll: boolean;
}

/**
 * Pure Adaptive AI Companion brain:
 * - Reads player HP, enemy proximity, and evolving species threat weights.
 * - Knight AI protects closely and triggers Deflect Roll when player HP is critical.
 * - Witch AI maintains crossfire angles and prioritizes dangerous ranged/elite species.
 * - Actively sidesteps dense incoming bullet streams so it looks genuinely intelligent.
 */
export function stepCompanionAI(input: CompanionStepInput): CompanionStepOutput {
  const { companionHero, playerX, playerZ, playerHp, stanceOverride, enemies, pillars, dt } = input;

  // Determine effective tactical mode
  let mode: 'protect' | 'hunt' = 'hunt';
  if (stanceOverride === 'protect') {
    mode = 'protect';
  } else if (stanceOverride === 'hunt') {
    mode = 'hunt';
  } else {
    // Adaptive mode responds to both player danger and hero role
    const critical = playerHp <= 2;
    const closeThreat = enemies.some((e) => Math.hypot(e.x - playerX, e.z - playerZ) < 5.0);
    if (critical || (companionHero === 'knight' && closeThreat)) mode = 'protect';
    else mode = 'hunt';
  }

  const effectiveStanceLabel =
    stanceOverride === 'adaptive'
      ? mode === 'protect'
        ? 'Adaptif: Lindungi'
        : companionHero === 'witch'
          ? 'Adaptif: Silang Tembak'
          : 'Adaptif: Buru Ancaman'
      : stanceOverride === 'protect'
        ? 'Manual: Lindungi'
        : 'Manual: Buru Elite';

  // Pick priority target using GA-learned threat weights
  let bestTarget: CompanionTargetInfo | null = null;
  let bestScore = -Infinity;
  for (const e of enemies) {
    const distP = Math.hypot(e.x - playerX, e.z - playerZ);
    const weight = input.threatWeights[e.species] ?? 1;
    let score = weight * 12;
    if (e.isBoss) score += 28;
    if (e.isElite) score += 16;
    if (mode === 'protect') {
      score += Math.max(0, 14 - distP) * 2.2;
    } else {
      if (companionHero === 'witch' && e.species === 'basilisk') score += 12;
      if (companionHero === 'knight' && (e.species === 'wasp' || e.species === 'wolf')) score += 10;
      score += Math.max(0, 12 - Math.hypot(e.x - input.x, e.z - input.z));
    }
    if (score > bestScore) {
      bestScore = score;
      bestTarget = e;
    }
  }

  // Compute desired anchor position relative to player & target
  let desiredX = playerX + 2.6;
  let desiredZ = playerZ;
  if (bestTarget) {
    const toTargetX = bestTarget.x - playerX;
    const toTargetZ = bestTarget.z - playerZ;
    const len = Math.max(0.01, Math.hypot(toTargetX, toTargetZ));
    const nx = toTargetX / len;
    const nz = toTargetZ / len;

    if (mode === 'protect') {
      // Position between player and closest threat
      desiredX = playerX + nx * (companionHero === 'knight' ? 2.4 : 3.2);
      desiredZ = playerZ + nz * (companionHero === 'knight' ? 2.4 : 3.2);
    } else if (companionHero === 'witch') {
      // Crossfire flanking angle away from enemies
      desiredX = playerX - nz * 4.4 - nx * 1.4;
      desiredZ = playerZ + nx * 4.4 - nz * 1.4;
    } else {
      // Knight intercepts mid-range in front of player
      desiredX = bestTarget.x - nx * 3.8;
      desiredZ = bestTarget.z - nz * 3.8;
    }
  }

  const speed = companionHero === 'witch' ? 9.2 : 8.6;
  const dx = desiredX - input.x;
  const dz = desiredZ - input.z;
  const dlen = Math.hypot(dx, dz);
  let vx = dlen > 0.35 ? (dx / dlen) * Math.min(speed, dlen * 3.5) : 0;
  let vz = dlen > 0.35 ? (dz / dlen) * Math.min(speed, dlen * 3.5) : 0;

  // Dodge incoming enemy bullets visibly
  let nearbyBulletCount = 0;
  for (let i = 0; i < Math.min(45, input.enemyBullets.length); i++) {
    const b = input.enemyBullets[i];
    const bdx = input.x - b.x;
    const bdz = input.z - b.z;
    const bd = Math.hypot(bdx, bdz);
    if (bd < 2.1 && bd > 0.1) {
      nearbyBulletCount++;
      const push = (2.1 - bd) * 5.2;
      vx += (bdx / bd) * push;
      vz += (bdz / bd) * push;
    }
  }

  const vlen = Math.hypot(vx, vz);
  if (vlen > speed * 1.25) {
    vx = (vx / vlen) * speed * 1.25;
    vz = (vz / vlen) * speed * 1.25;
  }

  const pushed = resolvePillarPushout(input.x + vx * dt, input.z + vz * dt, 0.55, pillars);
  const bound = Math.hypot(pushed.x, pushed.z);
  const maxR = PLAYER_BOUND_RADIUS - 0.3;
  const finalX = bound > maxR ? (pushed.x / bound) * maxR : pushed.x;
  const finalZ = bound > maxR ? (pushed.z / bound) * maxR : pushed.z;

  // Knight deflect roll near player when bullets pile up or player is low HP
  let bulletsNearPlayer = 0;
  if (companionHero === 'knight') {
    for (let i = 0; i < Math.min(40, input.enemyBullets.length); i++) {
      const b = input.enemyBullets[i];
      if (Math.hypot(b.x - playerX, b.z - playerZ) < 3.6) bulletsNearPlayer++;
    }
  }
  const wantsDeflectRoll =
    companionHero === 'knight' &&
    (bulletsNearPlayer >= 4 || (playerHp <= 2 && bulletsNearPlayer >= 2) || nearbyBulletCount >= 4);

  return {
    nextX: finalX,
    nextZ: finalZ,
    vx,
    vz,
    effectiveStanceLabel,
    effectiveMode: mode,
    targetId: bestTarget?.id ?? null,
    targetX: bestTarget?.x ?? playerX,
    targetZ: bestTarget?.z ?? playerZ - 6,
    wantsDeflectRoll,
  };
}
