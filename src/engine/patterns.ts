import type { GeneVector, PatternType, SpeciesId } from '../types.ts';

export interface SpawnedBullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  color: number;
  shape: 'orb' | 'needle' | 'crescent';
  heavy?: boolean;
}

/**
 * Pure intercept math for predictive bullets.
 * Estimates target future position weighted by leadPrediction gene.
 */
export function computeLeadAimAngle(
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  tvx: number,
  tvz: number,
  bulletSpeed: number,
  leadPrediction: number
): number {
  const dx = tx - sx;
  const dz = tz - sz;
  const dist = Math.hypot(dx, dz);
  const flightTime = Math.min(1.4, dist / Math.max(2, bulletSpeed));
  const px = tx + tvx * flightTime * leadPrediction * 0.92;
  const pz = tz + tvz * flightTime * leadPrediction * 0.92;
  return Math.atan2(pz - sz, px - sx);
}

export function getPatternShape(pattern: PatternType): 'orb' | 'needle' | 'crescent' {
  if (pattern === 'predictive' || pattern === 'aimed') return 'needle';
  if (pattern === 'fan' || pattern === 'cross') return 'crescent';
  return 'orb';
}

export function getBulletRadius(shape: 'orb' | 'needle' | 'crescent', heavy = false): number {
  const base = shape === 'needle' ? 0.21 : shape === 'crescent' ? 0.3 : 0.26;
  return heavy ? base * 1.32 : base;
}

/** Generates a burst of DNA-driven danmaku bullets. Pure function for easy testing. */
export function emitPatternBullets(params: {
  originX: number;
  originZ: number;
  targetX: number;
  targetZ: number;
  targetVx: number;
  targetVz: number;
  genes: GeneVector;
  pattern: PatternType;
  spiralAngle: number;
  color: number;
  speedMult?: number;
  extraCount?: number;
  heavy?: boolean;
}): SpawnedBullet[] {
  const {
    originX,
    originZ,
    targetX,
    targetZ,
    targetVx,
    targetVz,
    genes,
    pattern,
    spiralAngle,
    color,
    speedMult = 1,
    extraCount = 0,
    heavy = false,
  } = params;

  const speed = (5.2 + genes.bulletSpeed * 7.8) * speedMult;
  const shape = getPatternShape(pattern);
  const radius = getBulletRadius(shape, heavy);
  const spreadRad = (0.18 + genes.spreadAngle * 0.95);
  const burst = Math.max(1, Math.round(1 + genes.burstCount * 5)) + extraCount;
  const bullets: SpawnedBullet[] = [];

  const pushAngle = (angle: number, spd = speed, overrideShape = shape): void => {
    bullets.push({
      x: originX + Math.cos(angle) * 0.65,
      z: originZ + Math.sin(angle) * 0.65,
      vx: Math.cos(angle) * spd,
      vz: Math.sin(angle) * spd,
      radius: overrideShape === shape ? radius : getBulletRadius(overrideShape, heavy),
      color,
      shape: overrideShape,
      heavy,
    });
  };

  switch (pattern) {
    case 'aimed': {
      const base = Math.atan2(targetZ - originZ, targetX - originX);
      const count = Math.min(4, Math.max(1, Math.ceil(burst * 0.45)));
      for (let i = 0; i < count; i++) {
        const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spreadRad * 0.35;
        pushAngle(base + offset, speed * (1 + i * 0.06));
      }
      break;
    }
    case 'predictive': {
      const lead = computeLeadAimAngle(
        originX,
        originZ,
        targetX,
        targetZ,
        targetVx,
        targetVz,
        speed,
        genes.leadPrediction
      );
      pushAngle(lead, speed * 1.12, 'needle');
      if (burst >= 3) {
        pushAngle(lead - 0.14, speed * 0.96, 'needle');
        pushAngle(lead + 0.14, speed * 0.96, 'needle');
      }
      break;
    }
    case 'fan': {
      const base = computeLeadAimAngle(
        originX,
        originZ,
        targetX,
        targetZ,
        targetVx,
        targetVz,
        speed,
        genes.leadPrediction * 0.5
      );
      const count = Math.min(9, Math.max(3, burst));
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : i / (count - 1) - 0.5;
        pushAngle(base + t * spreadRad, speed, 'crescent');
      }
      break;
    }
    case 'spiral': {
      const arms = Math.min(6, Math.max(2, Math.round(2 + genes.burstCount * 3)));
      for (let i = 0; i < arms; i++) {
        const a = spiralAngle + (i / arms) * Math.PI * 2;
        pushAngle(a, speed * 0.85, 'orb');
      }
      break;
    }
    case 'ring': {
      const count = Math.min(18, Math.max(6, Math.round(6 + genes.burstCount * 9) + extraCount));
      for (let i = 0; i < count; i++) {
        const a = spiralAngle * 0.5 + (i / count) * Math.PI * 2;
        pushAngle(a, speed * 0.78, 'orb');
      }
      break;
    }
    case 'cross': {
      const countPerArm = Math.min(3, Math.max(1, Math.floor(burst * 0.45)));
      for (let arm = 0; arm < 4; arm++) {
        const a = spiralAngle + (arm * Math.PI) / 2;
        for (let k = 0; k < countPerArm; k++) {
          pushAngle(a, speed * (0.72 + k * 0.18), 'crescent');
        }
      }
      break;
    }
  }

  return bullets;
}

export function getSpeciesBulletColor(species: SpeciesId, isElite: boolean): number {
  if (isElite) return 0xffd166;
  switch (species) {
    case 'basilisk':
      return 0x3ef0c8;
    case 'spider':
      return 0xd66dff;
    case 'wasp':
      return 0xff3b6b;
    case 'wolf':
      return 0xff9f1c;
  }
}

/** Resolves circle-vs-circle pillar pushout so entities smoothly slide around intact pillars. */
export function resolvePillarPushout(
  x: number,
  z: number,
  entityRadius: number,
  pillars: ReadonlyArray<{ x: number; z: number; radius: number; status: string }>
): { x: number; z: number; touched: boolean } {
  let rx = x;
  let rz = z;
  let touched = false;
  for (const p of pillars) {
    if (p.status === 'broken') continue;
    const dx = rx - p.x;
    const dz = rz - p.z;
    const dist = Math.hypot(dx, dz);
    const minDist = p.radius + entityRadius;
    if (dist < minDist) {
      touched = true;
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      rx = p.x + nx * minDist;
      rz = p.z + nz * minDist;
    }
  }
  return { x: rx, z: rz, touched };
}
