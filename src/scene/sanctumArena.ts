import * as THREE from 'three';
import { ARENA_RADIUS, PILLAR_COORDS, PILLAR_MAX_HP, PILLAR_RADIUS } from '../engine/constants.ts';
import type { PillarState } from '../types.ts';
import type { AssetLibrary, AnimatedModelInstance } from './assetLoader.ts';

function buildSanctumFloorTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const ec = document.createElement('canvas');
  ec.width = size;
  ec.height = size;
  const ectx = ec.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Deep obsidian dark-alchemy floor so dual-layer neon danmaku pops vividly
  const rad = ctx.createRadialGradient(cx, cy, 20, cx, cy, size * 0.5);
  rad.addColorStop(0, '#1c152e');
  rad.addColorStop(0.55, '#130e21');
  rad.addColorStop(0.88, '#0e0a19');
  rad.addColorStop(1, '#08060f');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Subtle carved stone bevel seams
  ctx.strokeStyle = 'rgba(5, 3, 10, 0.85)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 490, cy + Math.sin(a) * 490);
    ctx.stroke();
  }
  for (const r of [140, 260, 380, 470]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(130, 105, 175, 0.1)';
  ctx.lineWidth = 1.5;
  for (const r of [144, 264, 384]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine mineral speckles
  for (let i = 0; i < 2800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2.2;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,220,0.032)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y, s, s);
  }

  // Glowing Ouroboros transmutation rings
  const drawRing = (
    target: CanvasRenderingContext2D,
    r: number,
    color: string,
    width: number,
    dash?: number[]
  ) => {
    target.save();
    target.strokeStyle = color;
    target.lineWidth = width;
    if (dash) target.setLineDash(dash);
    target.beginPath();
    target.arc(cx, cy, r, 0, Math.PI * 2);
    target.stroke();
    target.restore();
  };

  drawRing(ctx, 452, '#c89b38', 7);
  drawRing(ectx, 452, '#996a1c', 5);
  drawRing(ctx, 410, '#7244b0', 3, [16, 10]);
  drawRing(ectx, 410, '#853de0', 3, [16, 10]);
  drawRing(ctx, 290, '#c89b38', 4);
  drawRing(ectx, 290, '#a67622', 4);
  drawRing(ctx, 165, '#47c8db', 3);
  drawRing(ectx, 165, '#2b95ab', 3);

  // Alchemical Hexagram
  for (let offset = 0; offset < 2; offset++) {
    ctx.beginPath();
    ectx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2 + offset * Math.PI;
      const px = cx + Math.cos(a) * 288;
      const py = cy + Math.sin(a) * 288;
      if (i === 0) {
        ctx.moveTo(px, py);
        ectx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
        ectx.lineTo(px, py);
      }
    }
    ctx.strokeStyle = 'rgba(168, 105, 255, 0.42)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ectx.strokeStyle = 'rgba(130, 62, 235, 0.65)';
    ectx.lineWidth = 3;
    ectx.stroke();
  }

  // Stylized alchemical glyphs
  const glyphs = ['☉', '☽', '☿', '♀', '♂', '♃', '♄', '△', '▽', '◈', '✦', '⊕'];
  ctx.font = 'bold 28px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ectx.font = 'bold 28px serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const gx = cx + Math.cos(a) * 430;
    const gy = cy + Math.sin(a) * 430;
    ctx.fillStyle = '#e6c15c';
    ctx.fillText(glyphs[i], gx, gy);
    ectx.fillStyle = '#c48f22';
    ectx.fillText(glyphs[i], gx, gy);
  }

  // Subtle Ouroboros center core glow
  const inner = ectx.createRadialGradient(cx, cy, 5, cx, cy, 155);
  inner.addColorStop(0, 'rgba(70, 220, 240, 0.2)');
  inner.addColorStop(0.7, 'rgba(120, 48, 210, 0.12)');
  inner.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ectx.fillStyle = inner;
  ectx.beginPath();
  ectx.arc(cx, cy, 155, 0, Math.PI * 2);
  ectx.fill();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

interface CoverPillarVisual {
  state: PillarState;
  group: THREE.Group;
  intactMesh: AnimatedModelInstance;
  brokenMesh: AnimatedModelInstance;
  crackRing: THREE.Mesh;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
}

export class SanctumArena {
  public readonly group = new THREE.Group();
  public pillars: CoverPillarVisual[] = [];
  private floorMat!: THREE.MeshStandardMaterial;
  private torchLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number; flame: THREE.Mesh }> = [];
  private runeDust!: THREE.Points;
  private outerMist!: THREE.Mesh;

  build(assets: AssetLibrary): void {
    // 1) Circular alchemy stone platform
    const { map, emissiveMap } = buildSanctumFloorTextures();
    this.floorMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.65,
      roughness: 0.82,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.45, ARENA_RADIUS + 1.4, 2.0, 48),
      this.floorMat
    );
    floor.position.y = -1.0;
    floor.receiveShadow = true;
    this.group.add(floor);

    // 2) Raised obsidian gold-trimmed outer rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.22, 0.42, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0x312645,
        emissive: 0x7a5018,
        emissiveIntensity: 0.32,
        roughness: 0.58,
        metalness: 0.48,
      })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.08;
    rim.receiveShadow = true;
    this.group.add(rim);

    // 3) Outer abyssal mist ring
    this.outerMist = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS + 0.8, ARENA_RADIUS + 20, 48),
      new THREE.MeshBasicMaterial({
        color: 0x1a0e2c,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
      })
    );
    this.outerMist.rotation.x = -Math.PI / 2;
    this.outerMist.position.y = -0.95;
    this.group.add(this.outerMist);

    // 4) KayKit Dungeon Remastered arched gothic backdrop walls & crimson banners (northern hemisphere ONLY!)
    const wallAngles = [-146, -118, -90, -62, -34];
    const wallR = ARENA_RADIUS + 1.95;
    for (const deg of wallAngles) {
      const a = (deg * Math.PI) / 180;
      const wall = assets.createInstance('wall_arched', { scale: 1.05 });
      wall.root.position.set(Math.cos(a) * wallR, -0.35, Math.sin(a) * wallR);
      // Face inward toward arena center
      wall.root.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      this.group.add(wall.root);
    }

    const bannerAngles = [-132, -104, -76, -48];
    const bannerR = ARENA_RADIUS + 1.25;
    for (const deg of bannerAngles) {
      const a = (deg * Math.PI) / 180;
      const banner = assets.createInstance('banner_red', { scale: 1.0 });
      banner.root.position.set(Math.cos(a) * bannerR, 1.45, Math.sin(a) * bannerR);
      banner.root.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      this.group.add(banner.root);
    }

    // 5) Elevated perimeter obsidian plinths with KayKit lit torches
    const plinthGeo = new THREE.CylinderGeometry(0.48, 0.62, 1.15, 8);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x261d36,
      roughness: 0.72,
      metalness: 0.25,
    });
    const perimeterCount = 6;
    for (let i = 0; i < perimeterCount; i++) {
      const a = (i / perimeterCount) * Math.PI * 2 + Math.PI / 6;
      const dist = ARENA_RADIUS + 0.72;
      const px = Math.cos(a) * dist;
      const pz = Math.sin(a) * dist;

      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.set(px, 0.55, pz);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      this.group.add(plinth);

      const torch = assets.createInstance('candelabrum', { scale: 0.85 });
      torch.root.position.set(px, 1.05, pz);
      torch.root.rotation.y = -a;
      this.group.add(torch.root);

      const flameLight = new THREE.PointLight(0xffa94d, 9.5, 13, 2);
      flameLight.position.set(Math.cos(a) * (dist - 0.35), 3.3, Math.sin(a) * (dist - 0.35));
      this.group.add(flameLight);

      const flame = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2, 0),
        new THREE.MeshBasicMaterial({ color: 0xffcf6e })
      );
      flame.position.set(px, 2.95, pz);
      this.group.add(flame);

      this.torchLights.push({ light: flameLight, baseIntensity: 9.5, phase: i * 1.7, flame });
    }

    // Northern ritual triple-candles framing the Ouroboros sanctuary altar
    for (const ox of [-2.4, 2.4]) {
      const candle = assets.createInstance('book', { scale: 1.05 });
      candle.root.position.set(ox, 0.05, -(ARENA_RADIUS + 0.5));
      this.group.add(candle.root);
    }

    // 6) Floating arcane rune dust particles
    const dustCount = 150;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const r = ARENA_RADIUS * (0.2 + Math.random() * 0.98);
      const a = Math.random() * Math.PI * 2;
      dustPos[i * 3] = Math.cos(a) * r;
      dustPos[i * 3 + 1] = 0.4 + Math.random() * 7.8;
      dustPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xd9a8ff,
      size: 0.14,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.runeDust = new THREE.Points(dustGeo, dustMat);
    this.group.add(this.runeDust);

    // 7) 4 Interactive Destructible Cover Pillars (KayKit pillar_decorated + rubble_large)
    this.pillars = PILLAR_COORDS.map((coord, idx) => {
      const state: PillarState = {
        id: idx,
        x: coord.x,
        z: coord.z,
        radius: PILLAR_RADIUS,
        hp: PILLAR_MAX_HP,
        maxHp: PILLAR_MAX_HP,
        status: 'intact',
      };
      const group = new THREE.Group();
      group.position.set(coord.x, 0, coord.z);

      const intactMesh = assets.createInstance('column', { scale: 1.0 });
      const brokenMesh = assets.createInstance('column_broken', { scale: 1.0 });
      brokenMesh.root.visible = false;
      group.add(intactMesh.root);
      group.add(brokenMesh.root);

      const crackRing = new THREE.Mesh(
        new THREE.RingGeometry(PILLAR_RADIUS * 0.95, PILLAR_RADIUS * 1.18, 24),
        new THREE.MeshBasicMaterial({
          color: 0x5ce1e6,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
        })
      );
      crackRing.rotation.x = -Math.PI / 2;
      crackRing.position.y = 0.05;
      group.add(crackRing);

      const hpBarBg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.16),
        new THREE.MeshBasicMaterial({ color: 0x100b18, side: THREE.DoubleSide })
      );
      hpBarBg.position.set(0, 4.95, 0);
      hpBarBg.rotation.x = -0.7;
      hpBarBg.visible = false;
      group.add(hpBarBg);

      const hpBarFill = new THREE.Mesh(
        new THREE.PlaneGeometry(1.42, 0.1),
        new THREE.MeshBasicMaterial({ color: 0xffc857, side: THREE.DoubleSide })
      );
      hpBarFill.position.set(0, 4.96, 0.01);
      hpBarFill.rotation.x = -0.7;
      hpBarFill.visible = false;
      group.add(hpBarFill);

      this.group.add(group);
      return { state, group, intactMesh, brokenMesh, crackRing, hpBarBg, hpBarFill };
    });
  }

  getPillarStates(): PillarState[] {
    return this.pillars.map((p) => p.state);
  }

  syncPillars(states: PillarState[]): void {
    for (let i = 0; i < this.pillars.length; i++) {
      const visual = this.pillars[i];
      const st = states[i];
      if (!st) continue;
      visual.state = st;
      visual.intactMesh.root.visible = st.status !== 'broken';
      visual.brokenMesh.root.visible = st.status === 'broken';

      const ringMat = visual.crackRing.material as THREE.MeshBasicMaterial;
      if (st.status === 'intact') {
        ringMat.color.setHex(0x5ce1e6);
        ringMat.opacity = 0.28;
        visual.intactMesh.setEmissive(0x000000, 0);
      } else if (st.status === 'cracked') {
        ringMat.color.setHex(0xff9f1c);
        ringMat.opacity = 0.65;
        visual.intactMesh.setEmissive(0xff5a1f, 0.35);
      } else {
        ringMat.color.setHex(0x5e4a66);
        ringMat.opacity = 0.18;
      }

      const ratio = Math.max(0, Math.min(1, st.hp / st.maxHp));
      const showBar = st.status !== 'broken' && ratio < 0.99;
      visual.hpBarBg.visible = showBar;
      visual.hpBarFill.visible = showBar;
      visual.hpBarFill.scale.x = Math.max(0.01, ratio);
    }
  }

  update(timeSec: number, isBossWave: boolean, isEvolution: boolean): void {
    for (const t of this.torchLights) {
      t.light.intensity = t.baseIntensity + Math.sin(timeSec * 6.5 + t.phase) * 1.4;
      const fs = 0.85 + Math.sin(timeSec * 10 + t.phase) * 0.22;
      t.flame.scale.set(fs, fs * 1.35, fs);
      t.flame.rotation.y = timeSec * 2.5 + t.phase;
    }
    const targetEmissive = isBossWave
      ? 1.0 + Math.sin(timeSec * 3.8) * 0.22
      : isEvolution
        ? 1.25 + Math.sin(timeSec * 5.2) * 0.25
        : 0.62 + Math.sin(timeSec * 1.5) * 0.08;
    this.floorMat.emissiveIntensity = targetEmissive;

    this.runeDust.rotation.y = timeSec * 0.04;
    this.outerMist.rotation.z = timeSec * 0.02;
  }
}
