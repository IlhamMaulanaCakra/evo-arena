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

export interface SummonPortalData {
  x: number;
  z: number;
  color: number;
  progress: number; // 0..1
}

export interface SniperLaserData {
  x: number;
  z: number;
  angle: number;
  length: number;
  progress: number; // 0..1
  color: number;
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

  // Dual-layer InstancedMesh danmaku pools (crisp white core + neon additive halo!)
  private enemyOrbsCore!: THREE.InstancedMesh;
  private enemyOrbsHalo!: THREE.InstancedMesh;
  private enemyNeedlesCore!: THREE.InstancedMesh;
  private enemyNeedlesHalo!: THREE.InstancedMesh;
  private enemyCrescentsCore!: THREE.InstancedMesh;
  private enemyCrescentsHalo!: THREE.InstancedMesh;

  private playerBolts!: THREE.InstancedMesh;
  private playerCrescents!: THREE.InstancedMesh;
  private companionBolts!: THREE.InstancedMesh;
  private shadowRings!: THREE.InstancedMesh;
  private particleMesh!: THREE.InstancedMesh;

  // Persistent visual indicators & signature VFX
  public readonly focusCoreMesh: THREE.Mesh;
  public readonly focusOuterRing: THREE.Mesh;
  public readonly grazeRingMesh: THREE.Mesh;
  public readonly tandemRingMesh: THREE.Mesh;
  public readonly bossSpellRing: THREE.Mesh;
  public readonly companionAuraRing: THREE.Mesh;
  public readonly playerInvulnDome: THREE.Mesh;
  public readonly autoAimReticleMesh: THREE.Group;
  public readonly witchBeamGroup: THREE.Group;
  public readonly knightSlashMesh: THREE.Mesh;
  public readonly shockwaveDomeMesh: THREE.Mesh;
  public readonly shockwaveRingMesh: THREE.Mesh;

  // Pre-allocated zero-GC pools
  private circleTelegraphPool: THREE.Mesh[] = [];
  private laneTelegraphPool: THREE.Mesh[] = [];
  private crownPool: THREE.Mesh[] = [];
  private summonPortalPool: THREE.Mesh[] = [];
  private sniperLaserPool: THREE.Mesh[] = [];
  private vitalityOrbPool: THREE.Mesh[] = [];

  // Reusable scratch objects
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private playPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLAY_Y);
  private rayHit = new THREE.Vector3();

  private shakePower = 0;
  private baseCamPos = new THREE.Vector3(0, 22.0, 18.0);
  private baseCamTarget = new THREE.Vector3(0, 0, 0.8);

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene.background = new THREE.Color(0x090612);
    this.scene.fog = new THREE.FogExp2(0x110b22, 0.015);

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
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Three-point dark alchemy lighting tuned for stylized KayKit colors
    const hemi = new THREE.HemisphereLight(0xbfa6ea, 0x221636, 0.98);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff2de, 1.72);
    keyLight.position.set(11, 25, 15);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 58;
    const d = 20;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0008;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5ce1e6, 0.72);
    rimLight.position.set(-14, 10, -14);
    this.scene.add(rimLight);

    this.scene.add(this.entitiesGroup);

    // Optional subtle bloom post-processing with safe fallback
    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.32, 0.84);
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
      new THREE.RingGeometry(0.62, 0.74, 24),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      })
    );
    this.focusOuterRing.rotation.x = -Math.PI / 2;
    this.focusOuterRing.position.y = 0.08;
    this.focusOuterRing.visible = false;
    this.scene.add(this.focusOuterRing);

    // Translucent Invulnerability Shield Bubble (replaces blinding solid-white flash!)
    this.playerInvulnDome = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 1),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.28,
        wireframe: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.playerInvulnDome.visible = false;
    this.scene.add(this.playerInvulnDome);

    // Auto-Aim Target Lock Reticle under locked enemy
    this.autoAimReticleMesh = new THREE.Group();
    const lockOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.0, 6),
      new THREE.MeshBasicMaterial({
        color: 0x5ce1e6,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      })
    );
    lockOuter.rotation.x = -Math.PI / 2;
    const lockInner = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.7, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    lockInner.rotation.x = -Math.PI / 2;
    this.autoAimReticleMesh.add(lockOuter, lockInner);
    this.autoAimReticleMesh.position.y = 0.09;
    this.autoAimReticleMesh.visible = false;
    this.scene.add(this.autoAimReticleMesh);

    // Witch Focus 3D Piercing Starlight Laser Beam (oriented along +Z in local space)
    this.witchBeamGroup = new THREE.Group();
    const beamCoreGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 10);
    beamCoreGeo.rotateX(Math.PI / 2);
    beamCoreGeo.translate(0, 0, 0.5);
    const beamCore = new THREE.Mesh(
      beamCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const beamHaloGeo = new THREE.CylinderGeometry(0.32, 0.32, 1, 10);
    beamHaloGeo.rotateX(Math.PI / 2);
    beamHaloGeo.translate(0, 0, 0.5);
    const beamHalo = new THREE.Mesh(
      beamHaloGeo,
      new THREE.MeshBasicMaterial({
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.witchBeamGroup.add(beamCore, beamHalo);
    this.witchBeamGroup.visible = false;
    this.scene.add(this.witchBeamGroup);

    // Knight 3D Crescent Slash wave
    const slashGeo = new THREE.RingGeometry(0.72, 1.92, 18, 1, -0.95, 1.9);
    slashGeo.rotateX(-Math.PI / 2);
    this.knightSlashMesh = new THREE.Mesh(
      slashGeo,
      new THREE.MeshBasicMaterial({
        color: 0x7ef6ff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.knightSlashMesh.visible = false;
    this.scene.add(this.knightSlashMesh);

    // Expanding 3D Shockwave Dome on Spell Bomb (C / Right-Click)
    this.shockwaveDomeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.shockwaveDomeMesh.visible = false;
    this.scene.add(this.shockwaveDomeMesh);

    this.shockwaveRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.shockwaveRingMesh.rotation.x = -Math.PI / 2;
    this.shockwaveRingMesh.position.y = 0.12;
    this.shockwaveRingMesh.visible = false;
    this.scene.add(this.shockwaveRingMesh);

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
      new THREE.RingGeometry(0.95, 1.24, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    this.tandemRingMesh.rotation.x = -Math.PI / 2;
    this.tandemRingMesh.position.y = 0.1;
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

    // Zero-GC reusable Circle telegraph pool
    const cGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    cGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        cGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff2855,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        })
      );
      m.position.y = 0.06;
      m.visible = false;
      this.scene.add(m);
      this.circleTelegraphPool.push(m);
    }

    // Zero-GC reusable Lane telegraph pool
    const lGeo = new THREE.PlaneGeometry(1, 1);
    lGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        lGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff2855,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        })
      );
      m.position.y = 0.06;
      m.visible = false;
      this.scene.add(m);
      this.laneTelegraphPool.push(m);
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

    // Summoning portal pool (12 glowing rune portals for staggered enemy spawns)
    const portalGeo = new THREE.RingGeometry(0.5, 1.15, 6);
    portalGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        portalGeo,
        new THREE.MeshBasicMaterial({
          color: 0xc77dff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.position.y = 0.08;
      m.visible = false;
      this.scene.add(m);
      this.summonPortalPool.push(m);
    }

    // High-leadPrediction sniper laser telegraph pool (10 lines)
    const laserGeo = new THREE.PlaneGeometry(0.11, 1);
    laserGeo.rotateX(-Math.PI / 2);
    laserGeo.translate(0, 0, 0.5);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        laserGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff3b6b,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.position.y = PLAY_Y;
      m.visible = false;
      this.scene.add(m);
      this.sniperLaserPool.push(m);
    }

    // High-vitality orbiting crystal shield pool (24 shards)
    const shardGeo = new THREE.OctahedronGeometry(0.2, 0);
    const shardMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (let i = 0; i < 24; i++) {
      const s = new THREE.Mesh(shardGeo, shardMat);
      s.visible = false;
      this.scene.add(s);
      this.vitalityOrbPool.push(s);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private initPools(): void {
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Enemy Orbs (dual-layer)
    this.enemyOrbsCore = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 8), coreMat, 480);
    this.enemyOrbsHalo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 10, 10), haloMat.clone(), 480);
    this.enemyOrbsCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyOrbsHalo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyOrbsCore.frustumCulled = false;
    this.enemyOrbsHalo.frustumCulled = false;

    // Enemy Needles (dual-layer)
    const nCoreGeo = new THREE.ConeGeometry(0.09, 0.56, 6);
    nCoreGeo.rotateX(Math.PI / 2);
    const nHaloGeo = new THREE.ConeGeometry(0.19, 0.88, 6);
    nHaloGeo.rotateX(Math.PI / 2);
    this.enemyNeedlesCore = new THREE.InstancedMesh(nCoreGeo, coreMat, 320);
    this.enemyNeedlesHalo = new THREE.InstancedMesh(nHaloGeo, haloMat.clone(), 320);
    this.enemyNeedlesCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyNeedlesHalo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyNeedlesCore.frustumCulled = false;
    this.enemyNeedlesHalo.frustumCulled = false;

    // Enemy Crescents (dual-layer)
    const cCoreGeo = new THREE.TorusGeometry(0.28, 0.045, 5, 10, Math.PI * 1.18);
    cCoreGeo.rotateX(Math.PI / 2);
    const cHaloGeo = new THREE.TorusGeometry(0.28, 0.11, 6, 10, Math.PI * 1.24);
    cHaloGeo.rotateX(Math.PI / 2);
    this.enemyCrescentsCore = new THREE.InstancedMesh(cCoreGeo, coreMat, 220);
    this.enemyCrescentsHalo = new THREE.InstancedMesh(cHaloGeo, haloMat.clone(), 220);
    this.enemyCrescentsCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyCrescentsHalo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyCrescentsCore.frustumCulled = false;
    this.enemyCrescentsHalo.frustumCulled = false;

    // Player Spears/Bolts (Witch) & Wide Crescents (Knight)
    const pBoltGeo = new THREE.ConeGeometry(0.16, 0.82, 6);
    pBoltGeo.rotateX(Math.PI / 2);
    this.playerBolts = new THREE.InstancedMesh(pBoltGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 200);
    this.playerBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.playerBolts.frustumCulled = false;

    const pCresGeo = new THREE.TorusGeometry(0.32, 0.095, 6, 12, Math.PI * 1.15);
    pCresGeo.rotateX(Math.PI / 2);
    this.playerCrescents = new THREE.InstancedMesh(pCresGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 160);
    this.playerCrescents.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.playerCrescents.frustumCulled = false;

    // Companion bolts
    const cBoltGeo = new THREE.SphereGeometry(0.19, 8, 8);
    this.companionBolts = new THREE.InstancedMesh(
      cBoltGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 }),
      140
    );
    this.companionBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.companionBolts.frustumCulled = false;

    const shadowGeo = new THREE.RingGeometry(0.18, 0.34, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowRings = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x050208,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
      650
    );
    this.shadowRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadowRings.frustumCulled = false;

    const partGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.particleMesh = new THREE.InstancedMesh(partGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 480);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    this.scene.add(
      this.enemyOrbsHalo,
      this.enemyOrbsCore,
      this.enemyNeedlesHalo,
      this.enemyNeedlesCore,
      this.enemyCrescentsHalo,
      this.enemyCrescentsCore,
      this.playerBolts,
      this.playerCrescents,
      this.companionBolts,
      this.shadowRings,
      this.particleMesh
    );

    this.enemyOrbsCore.count = 0;
    this.enemyOrbsHalo.count = 0;
    this.enemyNeedlesCore.count = 0;
    this.enemyNeedlesHalo.count = 0;
    this.enemyCrescentsCore.count = 0;
    this.enemyCrescentsHalo.count = 0;
    this.playerBolts.count = 0;
    this.playerCrescents.count = 0;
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
        this.enemyNeedlesCore.setMatrixAt(needleI, this.dummy.matrix);
        this.enemyNeedlesHalo.setMatrixAt(needleI, this.dummy.matrix);
        this.enemyNeedlesHalo.setColorAt(needleI, this.tmpColor);
        needleI++;
      } else if (b.shape === 'crescent' && cresI < 220) {
        this.enemyCrescentsCore.setMatrixAt(cresI, this.dummy.matrix);
        this.enemyCrescentsHalo.setMatrixAt(cresI, this.dummy.matrix);
        this.enemyCrescentsHalo.setColorAt(cresI, this.tmpColor);
        cresI++;
      } else if (orbI < 480) {
        this.enemyOrbsCore.setMatrixAt(orbI, this.dummy.matrix);
        this.enemyOrbsHalo.setMatrixAt(orbI, this.dummy.matrix);
        this.enemyOrbsHalo.setColorAt(orbI, this.tmpColor);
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

    this.enemyOrbsCore.count = orbI;
    this.enemyOrbsHalo.count = orbI;
    this.enemyOrbsCore.instanceMatrix.needsUpdate = true;
    this.enemyOrbsHalo.instanceMatrix.needsUpdate = true;
    if (this.enemyOrbsHalo.instanceColor) this.enemyOrbsHalo.instanceColor.needsUpdate = true;

    this.enemyNeedlesCore.count = needleI;
    this.enemyNeedlesHalo.count = needleI;
    this.enemyNeedlesCore.instanceMatrix.needsUpdate = true;
    this.enemyNeedlesHalo.instanceMatrix.needsUpdate = true;
    if (this.enemyNeedlesHalo.instanceColor) this.enemyNeedlesHalo.instanceColor.needsUpdate = true;

    this.enemyCrescentsCore.count = cresI;
    this.enemyCrescentsHalo.count = cresI;
    this.enemyCrescentsCore.instanceMatrix.needsUpdate = true;
    this.enemyCrescentsHalo.instanceMatrix.needsUpdate = true;
    if (this.enemyCrescentsHalo.instanceColor) this.enemyCrescentsHalo.instanceColor.needsUpdate = true;

    this.shadowRings.count = shadowI;
    this.shadowRings.instanceMatrix.needsUpdate = true;

    let pbI = 0;
    let pcI = 0;
    for (const b of playerList) {
      this.dummy.position.set(b.x, PLAY_Y, b.z);
      this.dummy.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      this.tmpColor.setHex(b.color);
      if (b.shape === 'crescent' && pcI < 160) {
        this.playerCrescents.setMatrixAt(pcI, this.dummy.matrix);
        this.playerCrescents.setColorAt(pcI, this.tmpColor);
        pcI++;
      } else if (pbI < 200) {
        this.playerBolts.setMatrixAt(pbI, this.dummy.matrix);
        this.playerBolts.setColorAt(pbI, this.tmpColor);
        pbI++;
      }
    }
    this.playerBolts.count = pbI;
    this.playerBolts.instanceMatrix.needsUpdate = true;
    if (this.playerBolts.instanceColor) this.playerBolts.instanceColor.needsUpdate = true;

    this.playerCrescents.count = pcI;
    this.playerCrescents.instanceMatrix.needsUpdate = true;
    if (this.playerCrescents.instanceColor) this.playerCrescents.instanceColor.needsUpdate = true;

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
    let cIdx = 0;
    let lIdx = 0;
    for (const t of telegraphs) {
      if (t.kind === 'circle' && cIdx < this.circleTelegraphPool.length) {
        const m = this.circleTelegraphPool[cIdx++];
        const r = t.radius ?? 3;
        m.visible = true;
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.28 + t.progress * 0.56;
        mat.color.setHex(t.progress > 0.78 ? 0xffe066 : 0xff2855);
        m.position.set(t.x, 0.06, t.z);
        m.scale.setScalar(r * (0.45 + 0.55 * t.progress));
      } else if (t.kind === 'lane' && lIdx < this.laneTelegraphPool.length) {
        const m = this.laneTelegraphPool[lIdx++];
        const len = t.length ?? 6;
        const wid = t.width ?? 1.2;
        const angle = Math.atan2(t.dirX ?? 0, t.dirZ ?? 1);
        m.visible = true;
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.26 + t.progress * 0.56;
        mat.color.setHex(t.progress > 0.78 ? 0xffe066 : 0xff2855);
        m.position.set(t.x + (t.dirX ?? 0) * len * 0.5, 0.06, t.z + (t.dirZ ?? 1) * len * 0.5);
        m.rotation.set(0, angle, 0);
        m.scale.set(wid, 1, len);
      }
    }
    for (; cIdx < this.circleTelegraphPool.length; cIdx++) {
      this.circleTelegraphPool[cIdx].visible = false;
    }
    for (; lIdx < this.laneTelegraphPool.length; lIdx++) {
      this.laneTelegraphPool[lIdx].visible = false;
    }
  }

  updateSummonPortals(portals: SummonPortalData[], timeSec: number): void {
    for (let i = 0; i < this.summonPortalPool.length; i++) {
      const m = this.summonPortalPool[i];
      const p = portals[i];
      if (!p) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(p.color);
      mat.opacity = (1 - Math.abs(p.progress * 2 - 1) * 0.45) * 0.9;
      m.position.set(p.x, 0.08, p.z);
      m.rotation.y = timeSec * 4.2 + i;
      const s = 0.45 + Math.sin(p.progress * Math.PI) * 0.95;
      m.scale.setScalar(s);
    }
  }

  updateSniperLasers(lasers: SniperLaserData[]): void {
    for (let i = 0; i < this.sniperLaserPool.length; i++) {
      const m = this.sniperLaserPool[i];
      const l = lasers[i];
      if (!l) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(l.progress > 0.72 ? 0xffe066 : l.color);
      mat.opacity = 0.25 + l.progress * 0.65;
      m.position.set(l.x, PLAY_Y + 0.06, l.z);
      m.rotation.set(0, l.angle, 0);
      m.scale.set(0.6 + l.progress * 0.8, 1, l.length);
    }
  }

  updateVitalityOrbs(positions: Array<{ x: number; y: number; z: number }>, timeSec: number): void {
    for (let i = 0; i < this.vitalityOrbPool.length; i++) {
      const s = this.vitalityOrbPool[i];
      const p = positions[i];
      if (!p) {
        s.visible = false;
        continue;
      }
      s.visible = true;
      s.position.set(p.x, p.y, p.z);
      s.rotation.set(timeSec * 2.5, timeSec * 3.1 + i, 0);
    }
  }

  updateShockwave(
    data: { x: number; z: number; progress: number; maxRadius: number; color: number } | null
  ): void {
    if (!data) {
      this.shockwaveDomeMesh.visible = false;
      this.shockwaveRingMesh.visible = false;
      return;
    }
    const easeOut = 1 - Math.pow(1 - data.progress, 3);
    const r = Math.max(0.2, data.maxRadius * easeOut);
    const alpha = Math.max(0, 1 - data.progress);

    this.shockwaveDomeMesh.visible = true;
    this.shockwaveDomeMesh.position.set(data.x, 0.05, data.z);
    this.shockwaveDomeMesh.scale.set(r, Math.min(4.8, r * 0.45), r);
    const dMat = this.shockwaveDomeMesh.material as THREE.MeshBasicMaterial;
    dMat.color.setHex(data.color);
    dMat.opacity = alpha * 0.42;

    this.shockwaveRingMesh.visible = true;
    this.shockwaveRingMesh.position.set(data.x, 0.14, data.z);
    this.shockwaveRingMesh.scale.setScalar(r);
    const rMat = this.shockwaveRingMesh.material as THREE.MeshBasicMaterial;
    rMat.color.setHex(data.color);
    rMat.opacity = alpha * 0.92;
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
