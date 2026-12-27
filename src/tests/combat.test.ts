import { describe, expect, it } from 'vitest';
import { hasClearLineOfSight, selectAutoAimTarget } from '../engine/autoAim.ts';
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

  it('detects clear line-of-sight around intact pillars', () => {
    const p = samplePillars[0]; // (-6.2, -5.0)
    expect(hasClearLineOfSight(p.x, p.z + 5, p.x, p.z - 5, samplePillars)).toBe(false);
    expect(hasClearLineOfSight(0, 8, 0, -8, samplePillars)).toBe(true);
    const broken = samplePillars.map((item) => ({ ...item, status: 'broken' as const }));
    expect(hasClearLineOfSight(p.x, p.z + 5, p.x, p.z - 5, broken)).toBe(true);
  });

  it('prioritizes Tandem-marked enemy over closer unmarked enemy in Auto-Aim', () => {
    const res = selectAutoAimTarget({
      playerX: 0,
      playerZ: 8,
      enemies: [
        { id: 'CLOSE', x: 0, z: 3, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
        { id: 'MARKED', x: 2, z: -4, vx: 4, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
      ],
      tandemTargetId: 'MARKED',
      pillars: [],
      currentTargetId: null,
      bulletSpeed: 24,
    });
    expect(res?.targetId).toBe('MARKED');
    expect(res!.aimX).toBeGreaterThan(2); // subtle velocity lead applied!
  });

  it('prefers unoccluded target behind cover pillar unless ignorePillars is true', () => {
    const p = samplePillars[0]; // (-6.2, -5.0)
    const blocked = selectAutoAimTarget({
      playerX: p.x,
      playerZ: p.z + 4,
      enemies: [
        { id: 'BEHIND', x: p.x, z: p.z - 3, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
        { id: 'OPEN', x: 2, z: p.z + 1, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
      ],
      tandemTargetId: null,
      pillars: samplePillars,
      currentTargetId: null,
      ignorePillars: false,
    });
    expect(blocked?.targetId).toBe('OPEN');

    const pierced = selectAutoAimTarget({
      playerX: p.x,
      playerZ: p.z + 4,
      enemies: [
        { id: 'BEHIND', x: p.x, z: p.z - 3, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
        { id: 'OPEN', x: 2, z: p.z + 1, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
      ],
      tandemTargetId: null,
      pillars: samplePillars,
      currentTargetId: null,
      ignorePillars: true,
    });
    expect(pierced?.targetId).toBe('BEHIND');
  });

  it('applies hysteresis to prevent Auto-Aim jitter and separates overlapping enemies', () => {
    const pick = selectAutoAimTarget({
      playerX: 0,
      playerZ: 8,
      enemies: [
        { id: 'A', x: 0, z: 0, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
        { id: 'B', x: 0, z: 1.1, vx: 0, vz: 0, hp: 100, maxHp: 100, isBoss: false, isElite: false, isBonusAlpha: false },
      ],
      tandemTargetId: null,
      pillars: [],
      currentTargetId: 'A',
    });
    expect(pick?.targetId).toBe('A');

    const rng = new SeededRng(3);
    const enemy = buildGenome('E1', 1, createRandomArchetypeGenes('basilisk', rng), 4.0);
    const sep = stepEnemyAI({
      x: 0,
      z: 0,
      radius: 0.8,
      genome: enemy,
      playerX: 0,
      playerZ: 12,
      playerNearPillar: false,
      pillars: [],
      playerBullets: [],
      dt: 0.05,
      lungeTimer: 0,
      lungeCooldown: 99,
      lungeDirX: 0,
      lungeDirZ: 1,
      selfId: 'E1',
      neighbors: [
        { id: 'E1', x: 0, z: 0, radius: 0.8 },
        { id: 'E2', x: 0.4, z: 0, radius: 0.8 },
      ],
    });
    expect(sep.vx).toBeLessThan(0); // pushed away from neighbor at +0.4
  });
});
