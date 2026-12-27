import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PLAY_Y } from '../engine/constants.ts';
import type { PillarState } from '../types.ts';
import { AssetLibrary } from './assetLoader.ts';
import { SanctumArena } from './sanctumArena.ts';

export interface BulletInstanceData {
  x: number;
  z: number;
  vx: number;
  vz: number;
  color: number;
  scale: number;
  shape: 'orb' | 'needle' | 'crescent';
}

export interface ParticleInstanceData {
  x: number;
  y: number;
  z: number;
  color: number;
  scale: number;
}

export interface TelegraphData {
  kind: 'circle' | 'lane';
  x: number;
  z: number;
  dirX?: number;
  dirZ?: number;
  radius?: number;
  length?: number;
  width?: number;
  progress: number; // 0..1
}

export class SceneManager {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly assets = new AssetLibrary();
  public readonly arena = new SanctumArena();
  public readonly entitiesGroup = new THREE.Group();

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private useBloom = true;
  private resizeObserver: ResizeObserver | null = null;
  private container: HTMLElement;

  // InstancedMesh pools (zero per-frame allocations)
  private enemyOrbs!: THREE.InstancedMesh;
  private enemyNeedles!: THREE.InstancedMesh;
  private enemyCrescents!: THREE.InstancedMesh;
  private playerBolts!: THREE.InstancedMesh;
  private companionBolts!: THREE.InstancedMesh;
  private shadowRings!: THREE.InstancedMesh;
  private particleMesh!: THREE.InstancedMesh;

  // Persistent visual indicator rings & crowns
  public readonly focusCoreMesh: THREE.Mesh;
  public readonly focusOuterRing: THREE.Mesh;
  public readonly grazeRingMesh: THREE.Mesh;
  public readonly tandemRingMesh: THREE.Mesh;
  public readonly bossSpellRing: THREE.Mesh;
  public readonly companionAuraRing: THREE.Mesh;
  private telegraphPool: THREE.Mesh[] = [];
  private crownPool: THREE.Mesh[] = [];

  // Reusable scratch objects to keep render loop allocation-free
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private playPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLAY_Y);
  private rayHit = new THREE.Vector3();

  private shakePower = 0;
  private baseCamPos = new THREE.Vector3(0, 23.2, 18.8);
  private baseCamTarget = new THREE.Vector3(0, 0, 1.35);

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene.background = new THREE.Color(0x0b0814);
    this.scene.fog = new THREE.FogExp2(0x110b22, 0.017);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 140);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamTarget);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Three-point dark alchemy lighting
    const hemi = new THREE.HemisphereLight(0xa389d4, 0x1d132e, 0.92);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.65);
    keyLight.position.set(11, 24, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 55;
    const d = 19;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0008;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5ce1e6, 0.65);
    rimLight.position.set(-14, 10, -14);
    this.scene.add(rimLight);

    this.scene.add(this.entitiesGroup);

    // Setup optional subtle bloom post-processing with safe fallback
    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.35, 0.82);
      this.composer.addPass(this.bloomPass);
    } catch (err) {
      console.warn('[EvoArena] Post-processing fallback to direct render:', err);
      this.useBloom = false;
      this.composer = null;
    }

    this.initPools();

    // Focus Hitbox Core + Outer Focus Sigil
    this.focusCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x00ffff })
    );
    this.focusCoreMesh.position.y = PLAY_Y + 0.05;
    this.focusCoreMesh.visible = false;
    this.scene.add(this.focusCoreMesh);

    this.focusOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    this.focusOuterRing.rotation.x = -Math.PI / 2;
    this.focusOuterRing.position.y = 0.08;
    this.focusOuterRing.visible = false;
    this.scene.add(this.focusOuterRing);

    this.grazeRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.36, 1.44, 32),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      })
    );
    this.grazeRingMesh.rotation.x = -Math.PI / 2;
    this.grazeRingMesh.position.y = 0.05;
    this.scene.add(this.grazeRingMesh);

    this.companionAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.82, 24),
      new THREE.MeshBasicMaterial({
        color: 0x9bd6ff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    this.companionAuraRing.rotation.x = -Math.PI / 2;
    this.companionAuraRing.position.y = 0.06;
    this.scene.add(this.companionAuraRing);

    this.tandemRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.22, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    this.tandemRingMesh.rotation.x = -Math.PI / 2;
    this.tandemRingMesh.position.y = 0.09;
    this.tandemRingMesh.visible = false;
    this.scene.add(this.tandemRingMesh);

    this.bossSpellRing = new THREE.Mesh(
      new THREE.RingGeometry(3.1, 3.55, 32),
      new THREE.MeshBasicMaterial({
        color: 0xd04bff,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
      })
    );
    this.bossSpellRing.rotation.x = -Math.PI / 2;
    this.bossSpellRing.position.y = 0.07;
    this.bossSpellRing.visible = false;
    this.scene.add(this.bossSpellRing);

    // Pre-allocate ground telegraph meshes
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2a55,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.06;
      m.visible = false;
      this.scene.add(m);
      this.telegraphPool.push(m);
    }

    // Pre-allocate Elite golden alpha crowns
    const crownGeo = new THREE.TorusGeometry(0.42, 0.07, 6, 6);
    const crownMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Mesh(crownGeo, crownMat);
      c.rotation.x = Math.PI / 2;
      c.visible = false;
      this.scene.add(c);
      this.crownPool.push(c);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private initPools(): void {
    const orbGeo = new THREE.SphereGeometry(0.3, 10, 10);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.enemyOrbs = new THREE.InstancedMesh(orbGeo, orbMat, 480);
    this.enemyOrbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyOrbs.frustumCulled = false;

    const needleGeo = new THREE.ConeGeometry(0.16, 0.78, 6);
    needleGeo.rotateX(Math.PI / 2);
    const needleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.enemyNeedles = new THREE.InstancedMesh(needleGeo, needleMat, 320);
    this.enemyNeedles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyNeedles.frustumCulled = false;

    const crescentGeo = new THREE.TorusGeometry(0.28, 0.09, 6, 10, Math.PI * 1.2);
    crescentGeo.rotateX(Math.PI / 2);
    const crescentMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.enemyCrescents = new THREE.InstancedMesh(crescentGeo, crescentMat, 220);
    this.enemyCrescents.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyCrescents.frustumCulled = false;

    const pBoltGeo = new THREE.ConeGeometry(0.17, 0.75, 6);
    pBoltGeo.rotateX(Math.PI / 2);
    const pBoltMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.playerBolts = new THREE.InstancedMesh(pBoltGeo, pBoltMat, 200);
    this.playerBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.playerBolts.frustumCulled = false;

    const cBoltGeo = new THREE.SphereGeometry(0.2, 8, 8);
    const cBoltMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    this.companionBolts = new THREE.InstancedMesh(cBoltGeo, cBoltMat, 140);
    this.companionBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.companionBolts.frustumCulled = false;

    const shadowGeo = new THREE.RingGeometry(0.18, 0.34, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050208,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    });
    this.shadowRings = new THREE.InstancedMesh(shadowGeo, shadowMat, 650);
    this.shadowRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadowRings.frustumCulled = false;

    const partGeo = new THREE.OctahedronGeometry(0.18, 0);
    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, 480);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    this.scene.add(
      this.enemyOrbs,
      this.enemyNeedles,
      this.enemyCrescents,
      this.playerBolts,
      this.companionBolts,
      this.shadowRings,
      this.particleMesh
    );

    // Zero-init counts
    this.enemyOrbs.count = 0;
    this.enemyNeedles.count = 0;
    this.enemyCrescents.count = 0;
    this.playerBolts.count = 0;
    this.companionBolts.count = 0;
    this.shadowRings.count = 0;
    this.particleMesh.count = 0;
  }

  async initAssets(onProgress?: (loaded: number, total: number, key: string) => void): Promise<void> {
    await this.assets.loadAll(onProgress);
    this.arena.build(this.assets);
    this.scene.add(this.arena.group);
  }

  addShake(amount: number): void {
    this.shakePower = Math.min(1.2, this.shakePower + amount);
  }

  screenToPlayPlane(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.playPlane, this.rayHit);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  }

  worldToScreen(x: number, y: number, z: number): { sx: number; sy: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      sx: (v.x * 0.5 + 0.5) * w,
      sy: (-v.y * 0.5 + 0.5) * h,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  updateInstancedBullets(
    enemyList: BulletInstanceData[],
    playerList: BulletInstanceData[],
    companionList: BulletInstanceData[]
  ): void {
    let orbI = 0;
    let needleI = 0;
    let cresI = 0;
    let shadowI = 0;

    for (const b of enemyList) {
      this.dummy.position.set(b.x, PLAY_Y, b.z);
      this.dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(b.color);

      if (b.shape === 'needle' && needleI < 320) {
        this.enemyNeedles.setMatrixAt(needleI, this.dummy.matrix);
        this.enemyNeedles.setColorAt(needleI, this.tmpColor);
        needleI++;
      } else if (b.shape === 'crescent' && cresI < 220) {
        this.enemyCrescents.setMatrixAt(cresI, this.dummy.matrix);
        this.enemyCrescents.setColorAt(cresI, this.tmpColor);
        cresI++;
      } else if (orbI < 480) {
        this.enemyOrbs.setMatrixAt(orbI, this.dummy.matrix);
        this.enemyOrbs.setColorAt(orbI, this.tmpColor);
        orbI++;
      }

      if (shadowI < 650) {
        this.dummy.position.set(b.x, 0.04, b.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(b.scale * 0.95);
        this.dummy.updateMatrix();
        this.shadowRings.setMatrixAt(shadowI, this.dummy.matrix);
        shadowI++;
      }
    }

    this.enemyOrbs.count = orbI;
    this.enemyOrbs.instanceMatrix.needsUpdate = true;
    if (this.enemyOrbs.instanceColor) this.enemyOrbs.instanceColor.needsUpdate = true;

    this.enemyNeedles.count = needleI;
    this.enemyNeedles.instanceMatrix.needsUpdate = true;
    if (this.enemyNeedles.instanceColor) this.enemyNeedles.instanceColor.needsUpdate = true;

    this.enemyCrescents.count = cresI;
    this.enemyCrescents.instanceMatrix.needsUpdate = true;
    if (this.enemyCrescents.instanceColor) this.enemyCrescents.instanceColor.needsUpdate = true;

    this.shadowRings.count = shadowI;
    this.shadowRings.instanceMatrix.needsUpdate = true;

    let pbI = 0;
    for (const b of playerList) {
      if (pbI >= 200) break;
      this.dummy.position.set(b.x, PLAY_Y, b.z);
      this.dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(b.color);
      this.playerBolts.setMatrixAt(pbI, this.dummy.matrix);
      this.playerBolts.setColorAt(pbI, this.tmpColor);
      pbI++;
    }
    this.playerBolts.count = pbI;
    this.playerBolts.instanceMatrix.needsUpdate = true;
    if (this.playerBolts.instanceColor) this.playerBolts.instanceColor.needsUpdate = true;

    let cbI = 0;
    for (const b of companionList) {
      if (cbI >= 140) break;
      this.dummy.position.set(b.x, PLAY_Y + 0.02, b.z);
      this.dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(b.color);
      this.companionBolts.setMatrixAt(cbI, this.dummy.matrix);
      this.companionBolts.setColorAt(cbI, this.tmpColor);
      cbI++;
    }
    this.companionBolts.count = cbI;
    this.companionBolts.instanceMatrix.needsUpdate = true;
    if (this.companionBolts.instanceColor) this.companionBolts.instanceColor.needsUpdate = true;
  }

  updateParticles(particles: ParticleInstanceData[]): void {
    let i = 0;
    for (const p of particles) {
      if (i >= 480) break;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.x + p.y, p.z, 0);
      this.dummy.scale.setScalar(p.scale);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(p.color);
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, this.tmpColor);
      i++;
    }
    this.particleMesh.count = i;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  updateTelegraphs(telegraphs: TelegraphData[]): void {
    for (let i = 0; i < this.telegraphPool.length; i++) {
      const m = this.telegraphPool[i];
      const t = telegraphs[i];
      if (!t) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.25 + t.progress * 0.55;
      mat.color.setHex(t.progress > 0.78 ? 0xffe066 : 0xff2855);

      if (t.kind === 'circle') {
        const r = t.radius ?? 3;
        m.geometry.dispose();
        m.geometry = new THREE.RingGeometry(r * (0.25 + 0.72 * t.progress), r, 28);
        m.position.set(t.x, 0.06, t.z);
        m.rotation.set(-Math.PI / 2, 0, 0);
        m.scale.setScalar(1);
      } else {
        const len = t.length ?? 6;
        const wid = t.width ?? 1.2;
        m.geometry.dispose();
        m.geometry = new THREE.PlaneGeometry(wid, len);
        const angle = Math.atan2(t.dirX ?? 0, t.dirZ ?? 1);
        m.position.set(
          t.x + (t.dirX ?? 0) * len * 0.5,
          0.06,
          t.z + (t.dirZ ?? 1) * len * 0.5
        );
        m.rotation.set(-Math.PI / 2, 0, -angle);
        m.scale.setScalar(1);
      }
    }
  }

  updateEliteCrowns(positions: Array<{ x: number; y: number; z: number }>, timeSec: number): void {
    for (let i = 0; i < this.crownPool.length; i++) {
      const c = this.crownPool[i];
      const p = positions[i];
      if (!p) {
        c.visible = false;
        continue;
      }
      c.visible = true;
      c.position.set(p.x, p.y + Math.sin(timeSec * 4.5 + i) * 0.08, p.z);
      c.rotation.z = timeSec * 1.9;
    }
  }

  syncPillars(states: PillarState[]): void {
    this.arena.syncPillars(states);
  }

  render(dt: number, timeSec: number, isBossWave: boolean, isEvolution: boolean): void {
    // Smoothly decay camera screen shake
    if (this.shakePower > 0.001) {
      const ox = (Math.random() * 2 - 1) * this.shakePower * 0.55;
      const oy = (Math.random() * 2 - 1) * this.shakePower * 0.35;
      this.camera.position.set(
        this.baseCamPos.x + ox,
        this.baseCamPos.y + oy,
        this.baseCamPos.z
      );
      this.shakePower = Math.max(0, this.shakePower - dt * 3.8);
    } else {
      this.camera.position.copy(this.baseCamPos);
    }
    this.camera.lookAt(this.baseCamTarget);

    this.arena.update(timeSec, isBossWave, isEvolution);

    if (this.useBloom && this.composer) {
      try {
        this.composer.render();
        return;
      } catch {
        this.useBloom = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
  }

  dispose(): void {
    this.resizeObserver?.disconnect();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
