import { PLAYER_BOUND_RADIUS, WOLF_LUNGE_TELEGRAPH_SEC } from './constants.ts';
import type { Genome, PillarState } from '../types.ts';
import { resolvePillarPushout } from './patterns.ts';

export interface EnemySteeringInput {
  x: number;
  z: number;
  radius: number;
  genome: Genome;
  playerX: number;
  playerZ: number;
  playerNearPillar: boolean;
  pillars: ReadonlyArray<PillarState>;
  playerBullets: ReadonlyArray<{ x: number; z: number; vx: number; vz: number }>;
  dt: number;
  lungeTimer: number;
  lungeCooldown: number;
  lungeDirX: number;
  lungeDirZ: number;
  selfId?: string;
  neighbors?: ReadonlyArray<{ id: string; x: number; z: number; radius: number }>;
  windupSlow?: boolean;
}

export interface EnemySteeringOutput {
  vx: number;
  vz: number;
  nextX: number;
  nextZ: number;
  dodged: boolean;
  telegraphing: boolean;
  telegraphProgress: number;
  lungeActive: boolean;
  lungeTimer: number;
  lungeCooldown: number;
  lungeDirX: number;
  lungeDirZ: number;
  flushedCover: boolean;
}

/**
 * DNA-driven enemy movement, bullet dodge reflex, pillar-flushing flank,
 * and telegraphed Wolf lunge (0.55s ground warning lane before strike).
 */
export function stepEnemyAI(input: EnemySteeringInput): EnemySteeringOutput {
  const { genome, playerX, playerZ, pillars, dt } = input;
  const g = genome.genes;

  let lungeTimer = input.lungeTimer;
  let lungeCooldown = Math.max(0, input.lungeCooldown - dt);
  let lungeDirX = input.lungeDirX;
  let lungeDirZ = input.lungeDirZ;

  const dx = playerX - input.x;
  const dz = playerZ - input.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;

  // Handle Wolf telegraphed lunge state
  if (genome.species === 'wolf' && lungeTimer > 0) {
    lungeTimer -= dt;
    const isTelegraph = lungeTimer > 0.25;
    if (isTelegraph) {
      return {
        vx: 0,
        vz: 0,
        nextX: input.x,
        nextZ: input.z,
        dodged: false,
        telegraphing: true,
        telegraphProgress: Math.min(1, 1 - (lungeTimer - 0.25) / WOLF_LUNGE_TELEGRAPH_SEC),
        lungeActive: false,
        lungeTimer,
        lungeCooldown,
        lungeDirX,
        lungeDirZ,
        flushedCover: false,
      };
    } else {
      const lungeSpeed = 16.5 + g.moveSpeed * 5;
      const nx = input.x + lungeDirX * lungeSpeed * dt;
      const nz = input.z + lungeDirZ * lungeSpeed * dt;
      const pushed = resolvePillarPushout(nx, nz, input.radius, pillars);
      const boundLen = Math.hypot(pushed.x, pushed.z);
      const maxR = PLAYER_BOUND_RADIUS - 0.2;
      return {
        vx: lungeDirX * lungeSpeed,
        vz: lungeDirZ * lungeSpeed,
        nextX: boundLen > maxR ? (pushed.x / boundLen) * maxR : pushed.x,
        nextZ: boundLen > maxR ? (pushed.z / boundLen) * maxR : pushed.z,
        dodged: false,
        telegraphing: false,
        telegraphProgress: 0,
        lungeActive: true,
        lungeTimer: Math.max(0, lungeTimer),
        lungeCooldown,
        lungeDirX,
        lungeDirZ,
        flushedCover: false,
      };
    }
  }

  // Trigger Wolf lunge when close-to-mid range
  if (genome.species === 'wolf' && lungeCooldown <= 0 && dist < 8.5 && dist > 2.6) {
    lungeTimer = WOLF_LUNGE_TELEGRAPH_SEC + 0.25;
    lungeCooldown = 5.5 - g.moveSpeed * 1.4;
    lungeDirX = dirX;
    lungeDirZ = dirZ;
    return {
      vx: 0,
      vz: 0,
      nextX: input.x,
      nextZ: input.z,
      dodged: false,
      telegraphing: true,
      telegraphProgress: 0.05,
      lungeActive: false,
      lungeTimer,
      lungeCooldown,
      lungeDirX,
      lungeDirZ,
      flushedCover: false,
    };
  }

  const desiredOrbit = 3.6 + g.orbitRadius * 8.4 - (input.playerNearPillar ? 1.8 : 0);
  const speed = (2.4 + g.moveSpeed * 4.9) * (input.windupSlow ? 0.42 : 1.0);

  // Radial approach/retreat + tangential strafe based on strafeBias gene
  let radial = 0;
  if (dist > desiredOrbit + 1.1) radial = 1;
  else if (dist < desiredOrbit - 1.1) radial = -0.8;

  const tanX = -dirZ * Math.sign(g.strafeBias || 1);
  const tanZ = dirX * Math.sign(g.strafeBias || 1);
  const strafeWeight = 0.55 + Math.abs(g.strafeBias) * 0.75;

  let vx = (dirX * radial + tanX * strafeWeight) * speed;
  let vz = (dirZ * radial + tanZ * strafeWeight) * speed;

  // Bullet dodge reflex gene
  let dodged = false;
  if (g.dodgeReflex > 0.15 && !input.windupSlow) {
    for (let i = 0; i < Math.min(28, input.playerBullets.length); i++) {
      const b = input.playerBullets[i];
      const bdx = input.x - b.x;
      const bdz = input.z - b.z;
      const bdist = Math.hypot(bdx, bdz);
      if (bdist < 2.2 + g.dodgeReflex * 2.0 && bdist > 0.2) {
        const approach = bdx * b.vx + bdz * b.vz;
        if (approach > 0) {
          const perpX = -b.vz;
          const perpZ = b.vx;
          const plen = Math.max(0.01, Math.hypot(perpX, perpZ));
          const sign = bdx * perpX + bdz * perpZ >= 0 ? 1 : -1;
          vx += (perpX / plen) * sign * speed * g.dodgeReflex * 1.4;
          vz += (perpZ / plen) * sign * speed * g.dodgeReflex * 1.4;
          dodged = true;
          break;
        }
      }
    }
  }

  // Smooth enemy-to-enemy separation force to avoid stacking/clipping
  if (input.neighbors && input.neighbors.length > 0) {
    for (const n of input.neighbors) {
      if (input.selfId && n.id === input.selfId) continue;
      const sdx = input.x - n.x;
      const sdz = input.z - n.z;
      const sdist = Math.hypot(sdx, sdz);
      const minSep = (input.radius + n.radius) * 1.5;
      if (sdist < minSep) {
        const nx = sdist > 0.001 ? sdx / sdist : 1;
        const nz = sdist > 0.001 ? sdz / sdist : 0;
        const push = (minSep - sdist) * 8.5;
        vx += nx * push;
        vz += nz * push;
      }
    }
  }

  // Clamp velocity magnitude
  const vlen = Math.hypot(vx, vz);
  const maxV = Math.max(speed * 1.45, 5.2);
  if (vlen > maxV) {
    vx = (vx / vlen) * maxV;
    vz = (vz / vlen) * maxV;
  }

  const nx = input.x + vx * dt;
  const nz = input.z + vz * dt;
  const pushed = resolvePillarPushout(nx, nz, input.radius, pillars);

  const distCenter = Math.hypot(pushed.x, pushed.z);
  const maxR = PLAYER_BOUND_RADIUS - 0.1;
  const finalX = distCenter > maxR ? (pushed.x / distCenter) * maxR : pushed.x;
  const finalZ = distCenter > maxR ? (pushed.z / distCenter) * maxR : pushed.z;

  const flushedCover = input.playerNearPillar && dist < 5.6;

  return {
    vx,
    vz,
    nextX: finalX,
    nextZ: finalZ,
    dodged,
    telegraphing: false,
    telegraphProgress: 0,
    lungeActive: false,
    lungeTimer,
    lungeCooldown,
    lungeDirX,
    lungeDirZ,
    flushedCover,
  };
}
