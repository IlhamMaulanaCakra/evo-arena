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

  // Base weathered dark obsidian stone
  const rad = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.5);
  rad.addColorStop(0, '#231b35');
  rad.addColorStop(0.55, '#191326');
  rad.addColorStop(0.88, '#130e1e');
  rad.addColorStop(1, '#0b0813');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Subtle radial stone cracks & block seams
  ctx.strokeStyle = 'rgba(10, 7, 16, 0.72)';
  ctx.lineWidth = 3;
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

  // Noise speckles for stone grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,220,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, s, s);
  }

  // Glowing Ouroboros transmutation rings (both diffuse & emissive)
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

  drawRing(ctx, 448, '#b88d32', 6);
  drawRing(ectx, 448, '#8a621c', 5);
  drawRing(ctx, 410, '#6a3fa0', 3, [14, 10]);
  drawRing(ectx, 410, '#7834cc', 3, [14, 10]);
  drawRing(ctx, 290, '#c49b3b', 4);
  drawRing(ectx, 290, '#b27f24', 4);
  drawRing(ctx, 165, '#4ac8d8', 3);
  drawRing(ectx, 165, '#2b95ab', 3);

  // Hexagram / Alchemical star in center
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
    ctx.strokeStyle = 'rgba(168, 105, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ectx.strokeStyle = 'rgba(142, 70, 255, 0.72)';
    ectx.lineWidth = 3;
    ectx.stroke();
  }

  // Stylized alchemical glyphs around outer ring
  const glyphs = ['☉', '☽', '☿', '♀', '♂', '♃', '♄', '△', '▽', '◈', '✦', '⊕'];
  ctx.font = 'bold 28px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ectx.font = 'bold 28px serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const gx = cx + Math.cos(a) * 428;
    const gy = cy + Math.sin(a) * 428;
    ctx.fillStyle = '#e6c15c';
    ctx.fillText(glyphs[i], gx, gy);
    ectx.fillStyle = '#d49d2a';
    ectx.fillText(glyphs[i], gx, gy);
  }

  // Inner subtle cyan Ouroboros core glow
  const inner = ectx.createRadialGradient(cx, cy, 5, cx, cy, 155);
  inner.addColorStop(0, 'rgba(70, 220, 240, 0.25)');
  inner.addColorStop(0.7, 'rgba(130, 50, 220, 0.14)');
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
  private torchLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  private runeDust!: THREE.Points;
  private outerMist!: THREE.Mesh;

  build(assets: AssetLibrary): void {
    // 1) Circular alchemy stone platform
    const { map, emissiveMap } = buildSanctumFloorTextures();
    this.floorMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.72,
      roughness: 0.78,
      metalness: 0.16,
    });
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, ARENA_RADIUS + 1.1, 1.8, 48),
      this.floorMat
    );
    floor.position.y = -0.9;
    floor.receiveShadow = true;
    this.group.add(floor);

    // 2) Raised stone gold-trimmed outer rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.18, 0.36, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0x3b2f4d,
        emissive: 0x6f4a17,
        emissiveIntensity: 0.35,
        roughness: 0.6,
        metalness: 0.45,
      })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.08;
    rim.receiveShadow = true;
    this.group.add(rim);

    // 3) Outer abyssal mist ring
    this.outerMist = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS + 0.8, ARENA_RADIUS + 18, 48),
      new THREE.MeshBasicMaterial({
        color: 0x221238,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    this.outerMist.rotation.x = -Math.PI / 2;
    this.outerMist.position.y = -0.95;
    this.group.add(this.outerMist);

    // 4) Perimeter decorative candelabras & broken columns
    const perimeterCount = 6;
    for (let i = 0; i < perimeterCount; i++) {
      const a = (i / perimeterCount) * Math.PI * 2 + Math.PI / 6;
      const dist = ARENA_RADIUS + 0.8;
      const cand = assets.createInstance('candelabrum', { scale: 1.0 });
      cand.root.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      cand.root.rotation.y = -a;
      this.group.add(cand.root);

      const flameLight = new THREE.PointLight(0xffa94d, 8.5, 11, 2);
      flameLight.position.set(Math.cos(a) * (dist - 0.3), 3.1, Math.sin(a) * (dist - 0.3));
      this.group.add(flameLight);
      this.torchLights.push({ light: flameLight, baseIntensity: 8.5, phase: i * 1.7 });

      // Flame glow orb on top
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd275 })
      );
      flame.position.set(Math.cos(a) * dist, 2.9, Math.sin(a) * dist);
      this.group.add(flame);
    }

    // Grimoire open book lectern on the north edge
    const book = assets.createInstance('book', { scale: 0.62 });
    book.root.position.set(0, 0.25, -(ARENA_RADIUS + 1.05));
    book.root.rotation.x = 0.25;
    this.group.add(book.root);

    // Decorative outer ruined columns behind north/sides for depth silhouette
    for (const [x, z, rot] of [
      [-12.5, -12.0, 0.4],
      [12.5, -12.0, -0.5],
      [-15.8, -1.5, 1.2],
      [15.8, -1.5, -1.2],
    ]) {
      const col = assets.createInstance('column_broken', { scale: 1.45 });
      col.root.position.set(x, -0.3, z);
      col.root.rotation.y = rot;
      this.group.add(col.root);
    }

    // 5) Floating arcane rune dust particles
    const dustCount = 140;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const r = ARENA_RADIUS * (0.25 + Math.random() * 0.95);
      const a = Math.random() * Math.PI * 2;
      dustPos[i * 3] = Math.cos(a) * r;
      dustPos[i * 3 + 1] = 0.4 + Math.random() * 7.5;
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

    // 6) 4 Interactive Destructible Cover Pillars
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

      // Base rune ring showing pillar status / cover aura
      const crackRing = new THREE.Mesh(
        new THREE.RingGeometry(PILLAR_RADIUS * 0.95, PILLAR_RADIUS * 1.18, 24),
        new THREE.MeshBasicMaterial({
          color: 0x5ce1e6,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
        })
      );
      crackRing.rotation.x = -Math.PI / 2;
      crackRing.position.y = 0.05;
      group.add(crackRing);

      // Minimal floating HP bar (hidden while 100% intact)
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
    // Flickering candelabra torches
    for (const t of this.torchLights) {
      t.light.intensity = t.baseIntensity + Math.sin(timeSec * 6.5 + t.phase) * 1.15;
    }
    // Pulse floor rune emissive during boss fights or evolution
    const targetEmissive = isBossWave
      ? 1.05 + Math.sin(timeSec * 3.8) * 0.25
      : isEvolution
        ? 1.35 + Math.sin(timeSec * 6.0) * 0.3
        : 0.68 + Math.sin(timeSec * 1.5) * 0.08;
    this.floorMat.emissiveIntensity = targetEmissive;

    this.runeDust.rotation.y = timeSec * 0.04;
    this.outerMist.rotation.z = timeSec * 0.02;
  }
}
