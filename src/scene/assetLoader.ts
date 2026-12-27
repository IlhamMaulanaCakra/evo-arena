import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { ModelKey } from '../types.ts';

interface ModelTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  baseScale: number;
  offsetY: number;
}

export interface AnimatedModelInstance {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: Record<string, THREE.AnimationAction>;
  currentClip: string | null;
  isProcedural: boolean;
  tintedMaterials: THREE.MeshStandardMaterial[];
  play: (kind: 'idle' | 'move' | 'attack' | 'dash' | 'death', fadeSec?: number) => void;
  setEmissive: (hex: number, intensity: number) => void;
  flashWhite: (amount: number) => void;
  update: (dt: number, timeSec: number, moving: boolean) => void;
  dispose: () => void;
}

const MODEL_SPECS: Record<
  ModelKey,
  { url: string; targetHeight: number; maxWidth: number; tintable: boolean }
> = {
  knight: { url: '/models/knight.glb', targetHeight: 2.15, maxWidth: 1.8, tintable: true },
  witch: { url: '/models/witch.glb', targetHeight: 2.1, maxWidth: 1.8, tintable: true },
  basilisk: { url: '/models/basilisk.glb', targetHeight: 1.9, maxWidth: 2.0, tintable: true },
  spider: { url: '/models/spider.glb', targetHeight: 1.15, maxWidth: 2.1, tintable: true },
  wasp: { url: '/models/wasp.glb', targetHeight: 1.65, maxWidth: 1.9, tintable: true },
  wolf: { url: '/models/wolf.glb', targetHeight: 1.6, maxWidth: 2.2, tintable: true },
  boss_chimera: { url: '/models/boss_chimera.glb', targetHeight: 4.1, maxWidth: 4.5, tintable: true },
  boss_behemoth: { url: '/models/boss_behemoth.glb', targetHeight: 4.7, maxWidth: 5.2, tintable: true },
  column: { url: '/models/column.glb', targetHeight: 4.6, maxWidth: 2.0, tintable: false },
  column_broken: { url: '/models/column_broken.glb', targetHeight: 1.9, maxWidth: 2.0, tintable: false },
  candelabrum: { url: '/models/candelabrum.glb', targetHeight: 2.8, maxWidth: 1.5, tintable: false },
  book: { url: '/models/book.glb', targetHeight: 0.75, maxWidth: 1.5, tintable: false },
  chest_gold: { url: '/models/chest_gold.glb', targetHeight: 1.25, maxWidth: 1.5, tintable: true },
};

function createFallbackMesh(key: ModelKey): THREE.Group {
  const g = new THREE.Group();
  const h = MODEL_SPECS[key].targetHeight;
  const isBoss = key.startsWith('boss');
  const mat = new THREE.MeshStandardMaterial({
    color: key === 'knight' ? 0x8cc9ff : key === 'witch' ? 0xb388ff : isBoss ? 0xd04bff : 0xff6b8b,
    roughness: 0.45,
    metalness: 0.25,
  });
  const body = new THREE.Mesh(
    isBoss
      ? new THREE.OctahedronGeometry(h * 0.38, 1)
      : key.includes('column')
        ? new THREE.CylinderGeometry(0.75, 0.85, h, 8)
        : new THREE.ConeGeometry(h * 0.32, h, 6),
    mat
  );
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  return g;
}

export class AssetLibrary {
  private templates = new Map<ModelKey, ModelTemplate>();
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;

  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  async loadAll(onProgress?: (loaded: number, total: number, key: string) => void): Promise<void> {
    const keys = Object.keys(MODEL_SPECS) as ModelKey[];
    let loaded = 0;

    await Promise.all(
      keys.map(async (key) => {
        const spec = MODEL_SPECS[key];
        try {
          const gltf = await this.gltfLoader.loadAsync(spec.url);
          const scene = gltf.scene;
          scene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const baseScale = Math.min(
            spec.targetHeight / Math.max(0.05, size.y),
            spec.maxWidth / Math.max(0.05, Math.max(size.x, size.z))
          );
          const offsetY = -box.min.y * baseScale;

          // Center horizontally on XZ.
          scene.position.x -= center.x;
          scene.position.z -= center.z;

          scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });

          this.templates.set(key, {
            scene,
            animations: gltf.animations ?? [],
            baseScale,
            offsetY,
          });
        } catch (err) {
          console.warn(`[EvoArena] Fallback mesh for ${key}:`, err);
          const fallback = createFallbackMesh(key);
          this.templates.set(key, {
            scene: fallback,
            animations: [],
            baseScale: 1,
            offsetY: 0,
          });
        } finally {
          loaded += 1;
          onProgress?.(loaded, keys.length, key);
        }
      })
    );
  }

  createInstance(
    key: ModelKey,
    options?: { scale?: number; emissiveHex?: number; emissiveIntensity?: number; hoverOffset?: number }
  ): AnimatedModelInstance {
    const tpl = this.templates.get(key);
    const root = new THREE.Group();
    const scale = options?.scale ?? 1.0;
    const hoverOffset = options?.hoverOffset ?? (key === 'wasp' ? 0.65 : key === 'witch' ? 0.25 : 0);

    let model: THREE.Object3D;
    let animations: THREE.AnimationClip[] = [];
    if (tpl) {
      // MUST use SkeletonUtils.clone for independent SkinnedMesh animation rigs.
      model = cloneSkinned(tpl.scene);
      model.scale.setScalar(tpl.baseScale * scale);
      model.position.y = tpl.offsetY * scale + hoverOffset;
      animations = tpl.animations;
    } else {
      model = createFallbackMesh(key);
      model.scale.setScalar(scale);
      model.position.y = hoverOffset;
    }
    if (key === 'witch') {
      // Lower arms out of bind T-pose into a floating arcane casting stance.
      const uaL = model.getObjectByName('UpperArm.L');
      const uaR = model.getObjectByName('UpperArm.R');
      const laL = model.getObjectByName('LowerArm.L');
      const laR = model.getObjectByName('LowerArm.R');
      if (uaL) {
        uaL.rotation.z = -1.05;
        uaL.rotation.x = 0.25;
      }
      if (uaR) {
        uaR.rotation.z = 1.05;
        uaR.rotation.x = 0.25;
      }
      if (laL) {
        laL.rotation.x = -0.55;
      }
      if (laR) {
        laR.rotation.x = -0.55;
      }
    }
    root.add(model);

    const tintedMaterials: THREE.MeshStandardMaterial[] = [];
    const baseEmissives = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; intensity: number }>();

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const cloned = m.clone();
            if (cloned instanceof THREE.MeshStandardMaterial) {
              cloned.roughness = Math.min(0.85, cloned.roughness);
              tintedMaterials.push(cloned);
              baseEmissives.set(cloned, {
                color: cloned.emissive.clone(),
                intensity: cloned.emissiveIntensity,
              });
            }
            return cloned;
          });
        } else if (mesh.material) {
          const cloned = mesh.material.clone();
          if (cloned instanceof THREE.MeshStandardMaterial) {
            cloned.roughness = Math.min(0.85, cloned.roughness);
            tintedMaterials.push(cloned);
            baseEmissives.set(cloned, {
              color: cloned.emissive.clone(),
              intensity: cloned.emissiveIntensity,
            });
          }
          mesh.material = cloned;
        }
      }
    });

    const mixer = animations.length > 0 ? new THREE.AnimationMixer(model) : null;
    const clips: Record<string, THREE.AnimationAction> = {};

    if (mixer) {
      const findClip = (patterns: RegExp[]): THREE.AnimationClip | undefined => {
        for (const pat of patterns) {
          const found = animations.find((a) => pat.test(a.name));
          if (found) return found;
        }
        return undefined;
      };

      const mapped: Record<string, THREE.AnimationClip | undefined> = {
        idle: findClip([/idle/i, /flying/i, /walk/i]),
        move: findClip([/run/i, /gallop/i, /flying/i, /walk/i, /jump/i]),
        attack: findClip([/attack/i, /punch/i, /headbutt/i, /jump/i]),
        dash: findClip([/roll/i, /jump/i, /gallop/i, /run/i]),
        death: findClip([/death/i]),
      };

      for (const [k, clip] of Object.entries(mapped)) {
        if (!clip) continue;
        const action = mixer.clipAction(clip);
        if (k === 'attack' || k === 'dash' || k === 'death') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = k === 'death';
        }
        clips[k] = action;
      }
    }

    let currentClip: string | null = null;
    let activeEmissiveHex = options?.emissiveHex ?? 0x000000;
    let activeEmissiveIntensity = options?.emissiveIntensity ?? 0;

    const applyEmissive = (hex: number, intensity: number): void => {
      activeEmissiveHex = hex;
      activeEmissiveIntensity = intensity;
      for (const mat of tintedMaterials) {
        mat.emissive.setHex(hex);
        mat.emissiveIntensity = intensity;
      }
    };

    if (options?.emissiveHex !== undefined && options?.emissiveIntensity) {
      applyEmissive(options.emissiveHex, options.emissiveIntensity);
    }

    const play = (kind: 'idle' | 'move' | 'attack' | 'dash' | 'death', fadeSec = 0.14): void => {
      if (!mixer || !clips[kind]) return;
      if (currentClip === kind && (kind === 'idle' || kind === 'move')) return;
      const next = clips[kind];
      if (currentClip && clips[currentClip] && clips[currentClip] !== next) {
        clips[currentClip].fadeOut(fadeSec);
      }
      next.reset();
      next.fadeIn(fadeSec).play();
      currentClip = kind;
    };

    if (clips.idle) play('idle', 0);

    const isProcedural = !mixer;
    const baseY = model.position.y;
    const phaseOffset = Math.random() * Math.PI * 2;
    let flashTimer = 0;

    return {
      root,
      model,
      mixer,
      clips,
      currentClip,
      isProcedural,
      tintedMaterials,
      play,
      setEmissive: applyEmissive,
      flashWhite: (amount: number) => {
        flashTimer = Math.max(flashTimer, amount);
        for (const mat of tintedMaterials) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 1.6;
        }
      },
      update: (dt: number, timeSec: number, moving: boolean) => {
        if (mixer) {
          mixer.update(dt);
          if (currentClip === 'attack' || currentClip === 'dash') {
            const act = clips[currentClip];
            if (act && !act.isRunning()) {
              play(moving ? 'move' : 'idle', 0.12);
            }
          }
        }
        // Subtle levitation for zero-clip witch & wing-bob for wasp
        if (isProcedural || key === 'wasp') {
          const amp = key === 'witch' ? 0.14 : key === 'wasp' ? 0.22 : 0.0;
          if (amp > 0) {
            model.position.y = baseY + Math.sin(timeSec * 4.2 + phaseOffset) * amp;
          }
        }
        if (flashTimer > 0) {
          flashTimer -= dt;
          if (flashTimer <= 0) {
            if (activeEmissiveIntensity > 0) {
              applyEmissive(activeEmissiveHex, activeEmissiveIntensity);
            } else {
              for (const mat of tintedMaterials) {
                const orig = baseEmissives.get(mat);
                if (orig) {
                  mat.emissive.copy(orig.color);
                  mat.emissiveIntensity = orig.intensity;
                } else {
                  mat.emissive.setHex(0x000000);
                  mat.emissiveIntensity = 0;
                }
              }
            }
          }
        }
      },
      dispose: () => {
        if (mixer) {
          mixer.stopAllAction();
          mixer.uncacheRoot(model);
        }
        for (const mat of tintedMaterials) {
          mat.dispose();
        }
      },
    };
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }
}
