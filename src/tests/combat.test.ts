import { describe, expect, it } from 'vitest';
import { stepCompanionAI } from '../engine/companionAI.ts';
import { PILLAR_COORDS, PILLAR_MAX_HP, PILLAR_RADIUS } from '../engine/constants.ts';
import { stepEnemyAI } from '../engine/enemyAI.ts';
import { computeLeadAimAngle, emitPatternBullets, resolvePillarPushout } from '../engine/patterns.ts';
import { buildGenome, createRandomArchetypeGenes } from '../ga/genome.ts';
import { SeededRng } from '../ga/seededRng.ts';
import type { PillarState } from '../types.ts';

const samplePillars: PillarState[] = PILLAR_COORDS.map((c, id) => ({
  id,
  x: c.x,
  z: c.z,
  radius: PILLAR_RADIUS,
  hp: PILLAR_MAX_HP,
  maxHp: PILLAR_MAX_HP,
  status: 'intact',
}));

describe('Combat Math, Pillars & Adaptive AIs', () => {
  it('computes predictive lead angle ahead of a moving player', () => {
    const direct = computeLeadAimAngle(0, 0, 0, 10, 8, 0, 10, 0);
    const led = computeLeadAimAngle(0, 0, 0, 10, 8, 0, 10, 1.0);
    expect(Math.cos(led)).toBeGreaterThan(Math.cos(direct) + 0.35);
  });

  it('pushes entities smoothly out of intact pillars but ignores broken ones', () => {
    const p = samplePillars[0];
    const pushed = resolvePillarPushout(p.x + 0.2, p.z, 0.5, samplePillars);
    expect(pushed.touched).toBe(true);
    expect(Math.hypot(pushed.x - p.x, pushed.z - p.z)).toBeGreaterThanOrEqual(p.radius + 0.49);

    const broken = samplePillars.map((item) => ({ ...item, status: 'broken' as const }));
    const pass = resolvePillarPushout(p.x + 0.2, p.z, 0.5, broken);
    expect(pass.touched).toBe(false);
  });

  it('emits bullets for all 6 danmaku pattern types', () => {
    const rng = new SeededRng(5);
    const genes = createRandomArchetypeGenes('spider', rng);
    for (const pat of ['aimed', 'predictive', 'spiral', 'fan', 'ring', 'cross'] as const) {
      const bs = emitPatternBullets({
        originX: 0,
        originZ: -4,
        targetX: 0,
        targetZ: 8,
        targetVx: 2,
        targetVz: 0,
        genes,
        pattern: pat,
        spiralAngle: 0.4,
        color: 0xffd166,
      });
      expect(bs.length).toBeGreaterThan(0);
    }
  });

  it('telegraphs Wolf lunge before dashing forward', () => {
    const rng = new SeededRng(11);
    const wolf = buildGenome('G1-#04', 1, createRandomArchetypeGenes('wolf', rng), 4.0);
    const out = stepEnemyAI({
      x: 0,
      z: 0,
      radius: 0.8,
      genome: wolf,
      playerX: 0,
      playerZ: 5,
      playerNearPillar: false,
      pillars: samplePillars,
      playerBullets: [],
      dt: 0.016,
      lungeTimer: 0,
      lungeCooldown: 0,
      lungeDirX: 0,
      lungeDirZ: 1,
    });
    if (wolf.species === 'wolf') {
      expect(out.telegraphing).toBe(true);
      expect(out.lungeActive).toBe(false);
    }
  });

  it('switches Companion AI to Protect mode when player HP is critical and triggers Knight deflect roll', () => {
    const res = stepCompanionAI({
      x: 2,
      z: 7,
      companionHero: 'knight',
      playerX: 0,
      playerZ: 8,
      playerHp: 2,
      playerMaxHp: 5,
      stanceOverride: 'adaptive',
      threatWeights: { basilisk: 2.5, spider: 1, wasp: 1, wolf: 1 },
      enemies: [{ id: 'E1', x: 0, z: -2, species: 'basilisk', isElite: true, isBoss: false, hp: 90 }],
      enemyBullets: [
        { x: 0.5, z: 7, vx: 0, vz: 5 },
        { x: -0.5, z: 7, vx: 0, vz: 5 },
        { x: 0, z: 6.5, vx: 0, vz: 5 },
      ],
      pillars: samplePillars,
      dt: 0.016,
    });
    expect(res.effectiveMode).toBe('protect');
    expect(res.wantsDeflectRoll).toBe(true);
    expect(res.targetId).toBe('E1');
  });
});
