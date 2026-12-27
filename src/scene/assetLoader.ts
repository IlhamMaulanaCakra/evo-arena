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

export type AnimKind = 'idle' | 'move' | 'attack' | 'dash' | 'spawn' | 'hit' | 'death';

export interface AnimatedModelInstance {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: Record<string, THREE.AnimationAction>;
  currentClip: string | null;
  isProcedural: boolean;
  tintedMaterials: THREE.MeshStandardMaterial[];
  play: (kind: AnimKind, fadeSec?: number) => void;
  setEmissive: (hex: number, intensity: number) => void;
  flashWhite: (amount: number) => void;
  update: (dt: number, timeSec: number, moving: boolean) => void;
  dispose: () => void;
}

const MODEL_SPECS: Record<
  ModelKey,
  { url: string; targetHeight: number; maxWidth: number; tintable: boolean; rawOnly?: boolean }
> = {
  knight: { url: '/models/knight.glb', targetHeight: 2.25, maxWidth: 2.0, tintable: true },
  witch: { url: '/models/witch.glb', targetHeight: 2.2, maxWidth: 2.0, tintable: true },
  basilisk: { url: '/models/basilisk.glb', targetHeight: 2.05, maxWidth: 1.9, tintable: true },
  spider: { url: '/models/spider.glb', targetHeight: 2.15, maxWidth: 2.0, tintable: true },
  wasp: { url: '/models/wasp.glb', targetHeight: 1.92, maxWidth: 1.85, tintable: true },
  wolf: { url: '/models/wolf.glb', targetHeight: 2.25, maxWidth: 2.1, tintable: true },
  boss_chimera: { url: '/models/boss_chimera.glb', targetHeight: 4.15, maxWidth: 4.0, tintable: true },
  boss_behemoth: { url: '/models/boss_behemoth.glb', targetHeight: 4.5, maxWidth: 4.4, tintable: true },
  column: { url: '/models/column.glb', targetHeight: 4.6, maxWidth: 2.2, tintable: false },
  column_broken: { url: '/models/column_broken.glb', targetHeight: 1.25, maxWidth: 2.25, tintable: false },
  candelabrum: { url: '/models/candelabrum.glb', targetHeight: 2.45, maxWidth: 1.3, tintable: false },
  book: { url: '/models/book.glb', targetHeight: 1.15, maxWidth: 1.1, tintable: false },
  chest_gold: { url: '/models/chest_gold.glb', targetHeight: 1.25, maxWidth: 1.5, tintable: true },
  wall_arched: { url: '/models/wall_arched.glb', targetHeight: 6.2, maxWidth: 7.0, tintable: false },
  banner_red: { url: '/models/banner_red.glb', targetHeight: 3.4, maxWidth: 2.0, tintable: false },
  weapon_crossbow: { url: '/models/weapon_crossbow.glb', targetHeight: 1, maxWidth: 1, tintable: false, rawOnly: true },
  weapon_staff: { url: '/models/weapon_staff.glb', targetHeight: 1, maxWidth: 1, tintable: false, rawOnly: true },
  weapon_blade: { url: '/models/weapon_blade.glb', targetHeight: 1, maxWidth: 1, tintable: false, rawOnly: true },
  weapon_axe: { url: '/models/weapon_axe.glb', targetHeight: 1, maxWidth: 1, tintable: false, rawOnly: true },
  weapon_shield: { url: '/models/weapon_shield.glb', targetHeight: 1, maxWidth: 1, tintable: false, rawOnly: true },
};

const HIDE_NODES_BY_KEY: Partial<Record<ModelKey, string[]>> = {
  knight: ['2H_Sword', '1H_Sword_Offhand', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield'],
  witch: ['1H_Wand', 'Spellbook'],
  boss_behemoth: ['1H_Axe', '1H_Axe_Offhand', 'Barbarian_Round_Shield'],
};

const WEAPON_ATTACHMENTS: Partial<Record<ModelKey, { right?: ModelKey; left?: ModelKey }>> = {
  basilisk: { right: 'weapon_crossbow' },
  spider: { right: 'weapon_staff' },
  boss_chimera: { right: 'weapon_staff' },
  wasp: { right: 'weapon_blade' },
  wolf: { right: 'weapon_axe', left: 'weapon_shield' },
};

function findNodeFuzzy(root: THREE.Object3D, candidates: string[]): THREE.Object3D | null {
  const lowerSet = new Set(candidates.map((c) => c.toLowerCase()));
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const nm = (obj.name || '').toLowerCase();
    const norm = nm.replace(/[._]/g, '');
    if (lowerSet.has(nm) || candidates.some((c) => norm === c.toLowerCase().replace(/[._]/g, ''))) {
      found = obj;
    }
  });
  return found;
}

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

          if (spec.rawOnly) {
            scene.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const mesh = obj as THREE.Mesh;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
              }
            });
            this.templates.set(key, {
              scene,
              animations: [],
              baseScale: 1,
              offsetY: 0,
            });
            return;
          }

          // Hide duplicate unequipped weapons BEFORE computing bounding box for accurate height!
          const hideList = HIDE_NODES_BY_KEY[key];
          if (hideList) {
            for (const nm of hideList) {
              const target = findNodeFuzzy(scene, [nm]);
              if (target) target.visible = false;
            }
          }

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
    const hoverOffset = options?.hoverOffset ?? (key === 'boss_chimera' ? 0.25 : 0);

    let model: THREE.Object3D;
    let animations: THREE.AnimationClip[] = [];
    if (tpl) {
      model = cloneSkinned(tpl.scene);
      model.scale.setScalar(tpl.baseScale * scale);
      model.position.y = tpl.offsetY * scale + hoverOffset;
      animations = tpl.animations;
    } else {
      model = createFallbackMesh(key);
      model.scale.setScalar(scale);
      model.position.y = hoverOffset;
    }

    // Re-apply node visibility on cloned skeleton rigs
    const hideList = HIDE_NODES_BY_KEY[key];
    if (hideList) {
      for (const nm of hideList) {
        const target = findNodeFuzzy(model, [nm]);
        if (target) target.visible = false;
      }
    }

    // Attach matching KayKit skeleton weapons directly into bone handslots (shares rig unit scale!)
    const attach = WEAPON_ATTACHMENTS[key];
    if (attach) {
      if (attach.right) {
        const slotR = findNodeFuzzy(model, ['handslot.r', 'handslotr', 'handslot_r']);
        const wTpl = this.templates.get(attach.right);
        if (slotR && wTpl) {
          const w = wTpl.scene.clone(true);
          slotR.add(w);
        }
      }
      if (attach.left) {
        const slotL = findNodeFuzzy(model, ['handslot.l', 'handslotl', 'handslot_l']);
        const sTpl = this.templates.get(attach.left);
        if (slotL && sTpl) {
          const s = sTpl.scene.clone(true);
          slotL.add(s);
        }
      }
    }

    root.add(model);

    // Optional Boss Ouroboros Arcane Halo rings floating behind shoulders
    let bossHaloGroup: THREE.Group | null = null;
    if (key === 'boss_chimera' || key === 'boss_behemoth') {
      bossHaloGroup = new THREE.Group();
      const ringColor = key === 'boss_chimera' ? 0xd04bff : 0xffaa22;
      const outerHalo = new THREE.Mesh(
        new THREE.TorusGeometry(1.55 * scale, 0.065 * scale, 8, 32),
        new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: 0.85,
        })
      );
      const innerHalo = new THREE.Mesh(
        new THREE.TorusGeometry(1.15 * scale, 0.045 * scale, 6, 6),
        new THREE.MeshBasicMaterial({
          color: 0xffd970,
          transparent: true,
          opacity: 0.9,
        })
      );
      bossHaloGroup.add(outerHalo, innerHalo);
      bossHaloGroup.position.set(0, 2.85 * scale, -0.65 * scale);
      root.add(bossHaloGroup);
    }

    const tintedMaterials: THREE.MeshStandardMaterial[] = [];
    const baseEmissives = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; intensity: number }>();

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneMat = (m: THREE.Material): THREE.Material => {
          const cloned = m.clone();
          if (cloned instanceof THREE.MeshStandardMaterial) {
            cloned.roughness = Math.min(0.82, cloned.roughness);
            if (key === 'boss_behemoth') {
              // Darken corrupted Barbarian into an obsidian-crimson Titan Ouroboros warlord
              cloned.color.multiplyScalar(0.58);
              cloned.color.lerp(new THREE.Color(0x52182b), 0.35);
            } else if (key === 'boss_chimera') {
              cloned.color.lerp(new THREE.Color(0x2a0f44), 0.25);
            }
            tintedMaterials.push(cloned);
            baseEmissives.set(cloned, {
              color: cloned.emissive.clone(),
              intensity: cloned.emissiveIntensity,
            });
          }
          return cloned;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(cloneMat);
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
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

      let attackPatterns: RegExp[] = [/attack/i];
      let attackTimeScale = 1.45;
      if (key === 'knight') {
        attackPatterns = [/^1H_Melee_Attack_Slice_Horizontal$/i, /^1H_Melee_Attack_Chop$/i];
        attackTimeScale = 1.75;
      } else if (key === 'witch' || key === 'spider' || key === 'boss_chimera') {
        attackPatterns = [/^Spellcast_Shoot$/i, /^Spellcast_Long$/i, /^Spellcasting$/i];
        attackTimeScale = 1.65;
      } else if (key === 'basilisk') {
        attackPatterns = [/^1H_Ranged_Shoot$/i];
        attackTimeScale = 1.4;
      } else if (key === 'wasp') {
        attackPatterns = [/^1H_Melee_Attack_Chop$/i];
        attackTimeScale = 1.5;
      } else if (key === 'wolf') {
        attackPatterns = [/^1H_Melee_Attack_Jump_Chop$/i, /^1H_Melee_Attack_Chop$/i];
        attackTimeScale = 1.35;
      } else if (key === 'boss_behemoth') {
        attackPatterns = [/^2H_Melee_Attack_Spin$/i, /^2H_Melee_Attack_Chop$/i];
        attackTimeScale = 1.25;
      }

      const mapped: Record<AnimKind, THREE.AnimationClip | undefined> = {
        idle: findClip([/^Idle$/i, /idle/i]),
        move: findClip([/^Running_A$/i, /running/i, /walk/i]),
        attack: findClip(attackPatterns),
        dash: findClip([/^Dodge_Forward$/i, /dodge/i, /^Running_A$/i]),
        spawn: findClip([/^Spawn_Ground_Skeletons$/i, /spawn/i]),
        hit: findClip([/^Hit_A$/i, /hit/i]),
        death: findClip([/^Death_A$/i, /death/i]),
      };

      for (const [k, clip] of Object.entries(mapped)) {
        if (!clip) continue;
        const action = mixer.clipAction(clip);
        if (k === 'attack') {
          action.setLoop(THREE.LoopOnce, 1);
          action.timeScale = attackTimeScale;
        } else if (k === 'dash') {
          action.setLoop(THREE.LoopOnce, 1);
          action.timeScale = 1.5;
        } else if (k === 'spawn') {
          action.setLoop(THREE.LoopOnce, 1);
          action.timeScale = 1.25;
        } else if (k === 'hit') {
          action.setLoop(THREE.LoopOnce, 1);
          action.timeScale = 1.6;
        } else if (k === 'death') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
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

    const play = (kind: AnimKind, fadeSec = 0.14): void => {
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
    let flashCooldown = 0;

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
        if (flashCooldown > 0) return;
        flashTimer = Math.min(0.065, Math.max(flashTimer, amount));
        flashCooldown = key.startsWith('boss') ? 0.22 : 0.12;
        for (const mat of tintedMaterials) {
          mat.emissive.setHex(0xffe0e6);
          mat.emissiveIntensity = key.startsWith('boss') ? 0.38 : 0.52;
        }
      },
      update: (dt: number, timeSec: number, moving: boolean) => {
        if (flashCooldown > 0) flashCooldown -= dt;
        if (mixer) {
          mixer.update(dt);
          if (currentClip === 'attack' || currentClip === 'dash' || currentClip === 'spawn' || currentClip === 'hit') {
            const act = clips[currentClip];
            if (act && !act.isRunning()) {
              play(moving ? 'move' : 'idle', 0.12);
            }
          }
        }
        // Subtle levitation ONLY for Arch-Lich Boss
        if (key === 'boss_chimera') {
          model.position.y = baseY + Math.sin(timeSec * 3.1 + phaseOffset) * 0.14;
        }
        if (bossHaloGroup) {
          bossHaloGroup.children[0].rotation.z = timeSec * 0.7;
          bossHaloGroup.children[1].rotation.z = -timeSec * 1.4;
          bossHaloGroup.children[1].rotation.x = Math.sin(timeSec * 1.2) * 0.3;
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
        if (bossHaloGroup) {
          bossHaloGroup.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              (o as THREE.Mesh).geometry.dispose();
              ((o as THREE.Mesh).material as THREE.Material).dispose();
            }
          });
        }
      },
    };
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }
}
