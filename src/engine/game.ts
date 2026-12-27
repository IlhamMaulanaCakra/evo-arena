import {
  ARENA_RADIUS,
  BOSS_SLAM_TELEGRAPH_SEC,
  CAMPAIGN_FINAL_GEN,
  COMPANION_RECOVERY_SEC,
  DIFFICULTY_META,
  FIXED_DT_CAP,
  getBasePopulationCount,
  getComboTier,
  getWaveBudget,
  GRAZE_BASE_RADIUS,
  HERO_META,
  isBossGeneration,
  LOCAL_STORAGE_KEY,
  PILLAR_MAX_HP,
  PLAY_Y,
  PLAYER_BOUND_RADIUS,
  SPECIES_META,
  TANDEM_COOLDOWN_SEC,
  TANDEM_DURATION_SEC,
} from './constants.ts';
import { selectAutoAimTarget } from './autoAim.ts';
import { AlchemyAudio } from './audio.ts';
import { stepCompanionAI } from './companionAI.ts';
import { stepEnemyAI } from './enemyAI.ts';
import { InputManager } from './input.ts';
import {
  computeLeadAimAngle,
  emitPatternBullets,
  getSpeciesBulletColor,
  resolvePillarPushout,
} from './patterns.ts';
import {
  computeHitDamage,
  resolveShrineGamble,
  rollBossRelics,
  rollWaveCards,
} from './progression.ts';
import { evolveGeneration } from '../ga/evolution.ts';
import {
  computeFitness,
  createEmptyMetrics,
  createNeutralProfile,
  PlayerHabitProfiler,
} from '../ga/fitness.ts';
import {
  buildGenome,
  createInitialPopulation,
  createRandomArchetypeGenes,
  synthesizeBossGenome,
} from '../ga/genome.ts';
import { SeededRng } from '../ga/seededRng.ts';
import type { AnimatedModelInstance } from '../scene/assetLoader.ts';
import {
  type BulletInstanceData,
  type ParticleInstanceData,
  SceneManager,
  type SniperLaserData,
  type SummonPortalData,
  type TelegraphData,
} from '../scene/sceneManager.ts';
import type {
  BossGenome,
  CombatMetrics,
  CompanionStance,
  DamagePopup,
  DifficultyId,
  EnemyInspectView,
  GAConfig,
  GamePhase,
  GenerationSummary,
  Genome,
  HeroId,
  PillarState,
  PlayerProfile,
  PlayerStats,
  RelicDef,
  RunRecord,
  ShrineResult,
  SpeciesId,
  UISnapshot,
  UpgradeCard,
  WorldHpBarView,
} from '../types.ts';

interface EnemyEntity {
  id: string;
  genome: Genome;
  isBoss: boolean;
  isBonusAlpha: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  fireTimer: number;
  spiralAngle: number;
  lungeTimer: number;
  lungeCooldown: number;
  lungeDirX: number;
  lungeDirZ: number;
  bossPhase: 1 | 2;
  bossSlamTimer: number;
  bossSlamActive: number;
  bossSlamX: number;
  bossSlamZ: number;
  corrosionTimer: number;
  corrosionTick: number;
  spawnTimer: number;
  spawnDuration: number;
  windupTimer: number;
  windupDuration: number;
  windupAimAngle: number;
  trailTimer: number;
  metrics: CombatMetrics;
  model: AnimatedModelInstance;
  alive: boolean;
}

interface DyingEntity {
  model: AnimatedModelInstance;
  timer: number;
  maxTimer: number;
}

interface ShockwaveVfx {
  x: number;
  z: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  color: number;
}

interface ActiveEnemyBullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  color: number;
  shape: 'orb' | 'needle' | 'crescent';
  ownerId: string;
  ownerSpecies: SpeciesId;
  grazed: boolean;
  heavy: boolean;
  life: number;
}

interface ActiveFriendlyBullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  color: number;
  shape?: 'needle' | 'crescent';
  isCompanion: boolean;
  isFocused: boolean;
  piercing: boolean;
  homing: boolean;
  bouncesLeft: number;
  hitIds: Set<string>;
  life: number;
}

interface ActiveParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: number;
  scale: number;
  age: number;
  maxAge: number;
}

interface GoldChestDrop {
  x: number;
  z: number;
  model: AnimatedModelInstance;
  age: number;
}

interface StoredChronicle {
  bestScore: number;
  history: RunRecord[];
}

function loadChronicle(): StoredChronicle {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return { bestScore: 0, history: [] };
    const parsed = JSON.parse(raw) as StoredChronicle;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 12) : [],
    };
  } catch {
    return { bestScore: 0, history: [] };
  }
}

function saveChronicle(c: StoredChronicle): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(c));
  } catch {
    // ignore storage quota errors
  }
}

function cloneStats(base: PlayerStats): PlayerStats {
  return { ...base };
}

export class EvoArenaGame {
  public readonly sceneManager: SceneManager;
  public readonly input: InputManager;
  public readonly audio = new AlchemyAudio();
  public popups: DamagePopup[] = [];
  public worldHpBars: WorldHpBarView[] = [];

  private rng = new SeededRng(Date.now());
  private profiler = new PlayerHabitProfiler();
  private onSnapshot: (snap: UISnapshot) => void;
  private grimoireCallbacks: {
    onToggle?: () => void;
    isOpen?: () => boolean;
    onClose?: () => void;
  } = {};
  private rafId: number | null = null;
  private lastTs = 0;
  private timeSec = 0;
  private uiAccum = 0;
  private popupSeq = 1;
  private hitstopTimer = 0;

  // Game meta state
  private phase: GamePhase = 'title';
  private hero: HeroId = 'knight';
  private companionHero: HeroId = 'witch';
  private difficulty: DifficultyId = 'normal';
  private endlessMode = false;
  private generation = 1;
  private waveElapsedSec = 0;
  private runElapsedSec = 0;
  private bossWarningTimer = 0;
  private bossWarningText: { title: string; spell: string; tier: 1 | 2 } | null = null;

  private gaConfig: GAConfig = {
    baseMutationRate: 0.18,
    populationScale: 1.0,
    extraVolatility: 0,
    difficulty: 'normal',
  };

  // Entities
  private playerModel: AnimatedModelInstance | null = null;
  private companionModel: AnimatedModelInstance | null = null;
  private enemies: EnemyEntity[] = [];
  private dyingEntities: DyingEntity[] = [];
  private enemyBullets: ActiveEnemyBullet[] = [];
  private friendlyBullets: ActiveFriendlyBullet[] = [];
  private particles: ActiveParticle[] = [];
  private chests: GoldChestDrop[] = [];
  private pillarStates: PillarState[] = [];

  // Staggered sub-wave queue
  private pendingSubWaves: Genome[][] = [];
  private subWaveDelayTimer = 0;
  private waveSubIndex = 1;

  // Player live state
  private px = 0;
  private pz = 8.5;
  private pvx = 0;
  private pvz = 0;
  private aimX = 0;
  private aimZ = -4;
  private stats: PlayerStats = cloneStats(HERO_META.knight.baseStats);
  private hp = 5;
  private bombs = 2;
  private bombCharge = 0;
  private bombCooldownTimer = 0;
  private fireCooldown = 0;
  private playerAttackAnimCooldown = 0;
  private knightSlashVfxTimer = 0;
  private knightSlashAngle = 0;
  private witchBeamActive = false;
  private shockwaveVfx: ShockwaveVfx | null = null;
  private shotCounter = 0;
  private dashTimer = 0;
  private dashCooldownTimer = 0;
  private dashDirX = 0;
  private dashDirZ = -1;
  private invulnTimer = 0;
  private autoFire = true;
  private autoAim = true;
  private autoAimTargetId: string | null = null;
  private recentGrazeBoostTimer = 0;
  private grazeDetonateCounter = 0;

  // Companion AI state
  private cx = 3.2;
  private cz = 9.0;
  private companionStance: CompanionStance = 'adaptive';
  private companionEffectiveStance = 'Adaptif: Silang Tembak';
  private companionStamina = 100;
  private companionMaxStamina = 100;
  private companionRecoverTimer = 0;
  private companionFireCooldown = 0;
  private companionDeflectCooldown = 0;
  private companionSlowPulseTimer = 0;
  private tandemTargetId: string | null = null;
  private tandemTimer = 0;
  private tandemCooldown = 2.2;
  private threatWeights: Record<SpeciesId, number> = {
    basilisk: 1,
    spider: 1,
    wasp: 1,
    wolf: 1,
  };

  // Scoring, combo, telemetry & chronicle
  private score = 0;
  private essence = 35;
  private kills = 0;
  private grazeCount = 0;
  private comboPoints = 0;
  private comboDecayTimer = 0;
  private maxComboMult = 1.0;
  private totalDamageDealt = 0;
  private lastKillerSpecies = 'Pemburu Panah Aether';
  private chronicle: StoredChronicle = loadChronicle();
  private endSummary: UISnapshot['endSummary'] = null;

  // Progression state
  private activeCards: UpgradeCard[] = [];
  private ownedRelics: RelicDef[] = [];
  private waveCards: UpgradeCard[] = [];
  private cardPicked = false;
  private rerollCount = 0;
  private shrineUsed = false;
  private shrineResult: ShrineResult | null = null;
  private pendingBonusAlpha = false;
  private pendingTempVolatility = 0;
  private bossRelicChoices: RelicDef[] = [];

  // GA tracking
  private currentPopulation: Genome[] = [];
  private evaluatedThisWave: Genome[] = [];
  private summaries: GenerationSummary[] = [];
  private lastProfile: PlayerProfile = createNeutralProfile();
  private selectedInspectId: string | null = null;
  private waveTotalEnemies = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private onboarding = { moved: false, focused: false, dashed: false, grazed: false };

  // Scratch arrays for rendering pools
  private renderEnemyBullets: BulletInstanceData[] = [];
  private renderPlayerBullets: BulletInstanceData[] = [];
  private renderCompanionBullets: BulletInstanceData[] = [];
  private renderParticles: ParticleInstanceData[] = [];
  private renderTelegraphs: TelegraphData[] = [];
  private renderCrowns: Array<{ x: number; y: number; z: number }> = [];
  private renderPortals: SummonPortalData[] = [];
  private renderSniperLasers: SniperLaserData[] = [];
  private renderVitalityOrbs: Array<{ x: number; y: number; z: number }> = [];

  constructor(container: HTMLElement, onSnapshot: (snap: UISnapshot) => void) {
    this.sceneManager = new SceneManager(container);
    this.input = new InputManager(container);
    this.onSnapshot = onSnapshot;
  }

  setGrimoireHooks(hooks: { onToggle: () => void; isOpen: () => boolean; onClose: () => void }): void {
    this.grimoireCallbacks = hooks;
  }

  async init(onProgress?: (loaded: number, total: number, key: string) => void): Promise<void> {
    await this.sceneManager.initAssets(onProgress);
    this.pillarStates = this.sceneManager.arena.getPillarStates();
    this.spawnTitleShowcase();
    this.emitSnapshot();
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private spawnTitleShowcase(): void {
    this.clearDynamicEntities();
    // Heroic front duo facing the animated KayKit Skeleton roster in the sunlit/torchlit Sanctum!
    this.playerModel = this.sceneManager.assets.createInstance(this.hero, {
      scale: 1.08,
      emissiveHex: this.hero === 'witch' ? 0x6f4cff : 0x5ce1e6,
      emissiveIntensity: this.hero === 'witch' ? 0.16 : 0.1,
    });
    this.playerModel.root.position.set(-1.7, 0, 4.4);
    this.playerModel.root.rotation.y = Math.PI - 0.18;
    this.sceneManager.entitiesGroup.add(this.playerModel.root);

    this.companionHero = this.hero === 'knight' ? 'witch' : 'knight';
    this.companionModel = this.sceneManager.assets.createInstance(this.companionHero, {
      scale: 1.02,
      emissiveHex: 0x56a8ff,
      emissiveIntensity: 0.12,
    });
    this.companionModel.root.position.set(1.8, 0, 4.7);
    this.companionModel.root.rotation.y = Math.PI + 0.18;
    this.sceneManager.entitiesGroup.add(this.companionModel.root);

    const showcase: Array<{ sp: SpeciesId; x: number; z: number; hex: number }> = [
      { sp: 'basilisk', x: -5.2, z: -1.4, hex: SPECIES_META.basilisk.baseColor },
      { sp: 'spider', x: -1.9, z: -4.2, hex: SPECIES_META.spider.baseColor },
      { sp: 'wasp', x: 1.9, z: -4.2, hex: SPECIES_META.wasp.baseColor },
      { sp: 'wolf', x: 5.2, z: -1.4, hex: SPECIES_META.wolf.baseColor },
    ];
    for (const s of showcase) {
      const m = this.sceneManager.assets.createInstance(s.sp, {
        scale: 1.06,
        emissiveHex: s.hex,
        emissiveIntensity: 0.16,
      });
      m.root.position.set(s.x, 0, s.z);
      m.root.rotation.y = Math.atan2(-s.x, 4.5 - s.z);
      this.sceneManager.entitiesGroup.add(m.root);
      this.enemies.push({
        id: `SHOW-${s.sp}`,
        genome: buildGenome(`SHOW-${s.sp}`, 1, createRandomArchetypeGenes(s.sp, this.rng), 4.0),
        isBoss: false,
        isBonusAlpha: false,
        x: s.x,
        z: s.z,
        vx: 0,
        vz: 0,
        radius: 0.85,
        hp: 100,
        maxHp: 100,
        fireTimer: 99,
        spiralAngle: 0,
        lungeTimer: 0,
        lungeCooldown: 99,
        lungeDirX: 0,
        lungeDirZ: 1,
        bossPhase: 1,
        bossSlamTimer: 99,
        bossSlamActive: 0,
        bossSlamX: 0,
        bossSlamZ: 0,
        corrosionTimer: 0,
        corrosionTick: 0,
        spawnTimer: 0,
        spawnDuration: 0.85,
        windupTimer: 0,
        windupDuration: 0.34,
        windupAimAngle: 0,
        trailTimer: 0,
        metrics: createEmptyMetrics(),
        model: m,
        alive: true,
      });
    }
    this.restoreAllPillars();
  }

  selectHero(hero: HeroId): void {
    this.hero = hero;
    this.companionHero = hero === 'knight' ? 'witch' : 'knight';
    if (this.phase === 'title') {
      this.stats = cloneStats(HERO_META[hero].baseStats);
      this.hp = this.stats.maxHp;
      this.spawnTitleShowcase();
    }
    this.emitSnapshot();
  }

  selectDifficulty(diff: DifficultyId): void {
    this.difficulty = diff;
    this.gaConfig.difficulty = diff;
    this.emitSnapshot();
  }

  updateGAConfig(partial: Partial<Pick<GAConfig, 'baseMutationRate' | 'populationScale'>>): void {
    if (partial.baseMutationRate !== undefined) {
      this.gaConfig.baseMutationRate = Math.max(0.05, Math.min(0.5, partial.baseMutationRate));
    }
    if (partial.populationScale !== undefined) {
      this.gaConfig.populationScale = Math.max(0.7, Math.min(1.4, partial.populationScale));
    }
    this.emitSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitSnapshot();
  }

  toggleBgm(): void {
    this.audio.unlock();
    this.audio.setBgmEnabled(!this.audio.bgmEnabled);
    this.emitSnapshot();
  }

  toggleAutoFire(): void {
    this.autoFire = !this.autoFire;
    this.showToast(this.autoFire ? 'Tembak Otomatis: AKTIF' : 'Tembak Otomatis: MANUAL');
    this.emitSnapshot();
  }

  toggleAutoAim(): void {
    this.autoAim = !this.autoAim;
    if (!this.autoAim) {
      this.autoAimTargetId = null;
    }
    this.showToast(this.autoAim ? 'Bidik Otomatis: AKTIF' : 'Bidik Manual (Mouse)');
    this.emitSnapshot();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.input.clearTransient();
      this.emitSnapshot();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTs = performance.now();
      this.emitSnapshot();
    }
  }

  cycleCompanionStance(): void {
    const order: CompanionStance[] = ['adaptive', 'protect', 'hunt'];
    const next = order[(order.indexOf(this.companionStance) + 1) % order.length];
    this.companionStance = next;
    const label = next === 'adaptive' ? 'Adaptif' : next === 'protect' ? 'Lindungi' : 'Buru Elite';
    this.showToast(`Sikap Rekan AI: ${label}`);
    this.emitSnapshot();
  }

  inspectEnemyById(id: string | null): void {
    this.selectedInspectId = id;
    this.emitSnapshot();
  }

  pickEnemyOnCanvas(clientX: number, clientY: number): void {
    if (this.phase !== 'paused' && this.phase !== 'playing') return;
    const hit = this.sceneManager.screenToPlayPlane(clientX, clientY);
    if (!hit) return;
    let closest: EnemyEntity | null = null;
    let bestD = 2.2;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - hit.x, e.z - hit.z);
      if (d < bestD + e.radius * 0.6) {
        bestD = d;
        closest = e;
      }
    }
    if (closest) {
      this.selectedInspectId = closest.id;
      this.showToast(`Inspeksi DNA: ${closest.genome.archetypeName}`);
      this.emitSnapshot();
    }
  }

  startNewRun(): void {
    this.audio.unlock();
    this.rng = new SeededRng(Date.now());
    this.companionHero = this.hero === 'knight' ? 'witch' : 'knight';
    this.stats = cloneStats(HERO_META[this.hero].baseStats);
    this.hp = this.stats.maxHp;
    this.bombs = 2;
    this.bombCharge = 0;
    this.generation = 1;
    this.endlessMode = false;
    this.score = 0;
    this.essence = 40;
    this.kills = 0;
    this.grazeCount = 0;
    this.comboPoints = 0;
    this.comboDecayTimer = 0;
    this.maxComboMult = 1.0;
    this.totalDamageDealt = 0;
    this.runElapsedSec = 0;
    this.activeCards = [];
    this.ownedRelics = [];
    this.waveCards = [];
    this.cardPicked = false;
    this.shrineUsed = false;
    this.shrineResult = null;
    this.pendingBonusAlpha = false;
    this.pendingTempVolatility = 0;
    this.bossRelicChoices = [];
    this.summaries = [];
    this.selectedInspectId = null;
    this.endSummary = null;
    this.popups = [];
    this.gaConfig.extraVolatility = 0;
    this.gaConfig.difficulty = this.difficulty;
    this.threatWeights = { basilisk: 1, spider: 1, wasp: 1, wolf: 1 };
    this.onboarding = { moved: false, focused: false, dashed: false, grazed: false };
    this.lastProfile = createNeutralProfile();
    this.profiler.reset();

    this.px = 0;
    this.pz = 9.0;
    this.cx = 3.2;
    this.cz = 9.5;
    this.companionStance = 'adaptive';
    this.companionStamina = 100;
    this.companionMaxStamina = 100;
    this.companionRecoverTimer = 0;
    this.tandemTargetId = null;
    this.tandemTimer = 0;
    this.autoFire = true;
    this.autoAim = true;
    this.autoAimTargetId = null;
    this.bombCooldownTimer = 0;
    this.knightSlashVfxTimer = 0;
    this.witchBeamActive = false;
    this.shockwaveVfx = null;
    this.invulnTimer = 1.25;

    this.clearDynamicEntities();
    this.restoreAllPillars();

    this.playerModel = this.sceneManager.assets.createInstance(this.hero, {
      scale: 1.0,
      emissiveHex: this.hero === 'witch' ? 0x6f4cff : 0x5ce1e6,
      emissiveIntensity: this.hero === 'witch' ? 0.14 : 0.08,
    });
    this.playerModel.root.position.set(this.px, 0, this.pz);
    this.sceneManager.entitiesGroup.add(this.playerModel.root);

    this.companionModel = this.sceneManager.assets.createInstance(this.companionHero, {
      scale: 0.94,
      emissiveHex: 0x56a8ff,
      emissiveIntensity: 0.1,
    });
    this.companionModel.root.position.set(this.cx, 0, this.cz);
    this.sceneManager.entitiesGroup.add(this.companionModel.root);

    const initCount = Math.max(4, Math.round(getBasePopulationCount(1) * this.gaConfig.populationScale));
    this.currentPopulation = createInitialPopulation(initCount, getWaveBudget(1), this.rng);
    this.spawnWave(this.currentPopulation);
    this.phase = 'playing';
    this.audio.setBossIntensity(false);
    this.showToast('Generasi 1 dimulai — Kawah Ouroboros terbangun!');
    this.emitSnapshot();
  }

  continueEndless(): void {
    this.endlessMode = true;
    this.endSummary = null;
    this.prepareNextGeneration();
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.audio.setBossIntensity(false);
    this.spawnTitleShowcase();
    this.emitSnapshot();
  }

  pickWaveCard(cardId: string): void {
    if (this.phase !== 'evolution' || this.cardPicked) return;
    const card = this.waveCards.find((c) => c.id === cardId);
    if (!card) return;
    const state = { hp: this.hp, maxHpDelta: 0, bombs: this.bombs };
    card.apply(this.stats, state);
    this.hp = Math.max(1, Math.min(this.stats.maxHp, state.hp));
    this.bombs = Math.min(this.stats.maxBombs, state.bombs);
    this.companionMaxStamina = 100 * this.stats.companionStaminaMult;
    this.companionStamina = Math.min(this.companionStamina, this.companionMaxStamina);
    this.gaConfig.extraVolatility = this.stats.extraVolatility + this.pendingTempVolatility;
    this.activeCards.push(card);
    this.cardPicked = true;
    this.audio.playCardPick(card.rarity === 'cursed');
    this.showToast(
      card.rarity === 'cursed'
        ? `Perjanjian Terkutuk: ${card.title}!`
        : `Kartu Transmutasi: ${card.title}`
    );
    this.emitSnapshot();
  }

  rerollWaveCards(): void {
    if (this.phase !== 'evolution' || this.cardPicked) return;
    const cost = this.getRerollCost();
    if (this.essence < cost) {
      this.showToast('Esensi tidak cukup untuk Kocok Ulang!');
      this.emitSnapshot();
      return;
    }
    this.essence -= cost;
    this.rerollCount += 1;
    this.waveCards = rollWaveCards(
      this.rng,
      this.generation + 1,
      this.activeCards.map((c) => c.id),
      this.stats.rngLuck
    );
    this.audio.playEvolution();
    this.emitSnapshot();
  }

  gambleShrine(betType: 'essence' | 'heart'): void {
    if (this.phase !== 'evolution' || this.shrineUsed) return;
    const eCost = this.getShrineEssenceCost();
    if (betType === 'essence') {
      if (this.essence < eCost) {
        this.showToast('Esensi tidak cukup untuk taruhan!');
        this.emitSnapshot();
        return;
      }
      this.essence -= eCost;
    } else {
      if (this.hp <= 1) {
        this.showToast('Hati terlalu kritis untuk dikorbankan!');
        this.emitSnapshot();
        return;
      }
      this.hp -= 1;
    }

    const res = resolveShrineGamble(this.rng, betType, this.stats.rngLuck);
    if (res.bonusCrit) this.stats.critChance = Math.min(0.95, this.stats.critChance + res.bonusCrit);
    if (res.bonusDamageMult) this.stats.damage *= res.bonusDamageMult;
    if (res.grantMythicCard) {
      const st = { hp: this.hp, maxHpDelta: 0, bombs: this.bombs };
      res.grantMythicCard.apply(this.stats, st);
      this.hp = Math.min(this.stats.maxHp, st.hp);
      this.bombs = Math.min(this.stats.maxBombs, st.bombs);
      this.activeCards.push(res.grantMythicCard);
    }
    if (res.fullBomb) this.bombs = this.stats.maxBombs;
    if (res.essenceGain) this.essence += res.essenceGain;
    if (res.tempVolatility) this.pendingTempVolatility += res.tempVolatility;
    if (res.spawnBonusAlpha) this.pendingBonusAlpha = true;
    this.gaConfig.extraVolatility = this.stats.extraVolatility + this.pendingTempVolatility;

    this.shrineUsed = true;
    this.shrineResult = res;
    this.audio.playShrineResult(res.outcome);
    this.emitSnapshot();
  }

  launchNextWave(): void {
    if (this.phase !== 'evolution') return;
    this.generation += 1;
    this.waveElapsedSec = 0;
    this.profiler.reset();
    this.enemyBullets = [];
    this.friendlyBullets = [];
    this.invulnTimer = 1.0;

    if (isBossGeneration(this.generation)) {
      const bossGenome = synthesizeBossGenome(
        this.evaluatedThisWave.length > 0 ? this.evaluatedThisWave : this.currentPopulation,
        this.lastProfile,
        this.generation,
        getWaveBudget(this.generation),
        this.rng
      );
      this.currentPopulation = [bossGenome];
      this.spawnBoss(bossGenome);
      this.bossWarningText = {
        title: bossGenome.macroTitle,
        spell: bossGenome.spellCardP1,
        tier: bossGenome.bossTier,
      };
      this.bossWarningTimer = 2.4;
      this.phase = 'boss_warning';
      this.audio.setBossIntensity(true);
      this.audio.playBossWarning();
    } else {
      this.spawnWave(this.currentPopulation);
      this.phase = 'playing';
      this.audio.setBossIntensity(false);
    }
    this.emitSnapshot();
  }

  pickBossRelic(relicId: string): void {
    if (this.phase !== 'relic_draft') return;
    const relic = this.bossRelicChoices.find((r) => r.id === relicId);
    if (!relic) return;
    const out = relic.apply(this.stats);
    if (out.heal) this.hp = Math.min(this.stats.maxHp, this.hp + out.heal);
    if (out.addBomb) this.bombs = Math.min(this.stats.maxBombs, this.bombs + out.addBomb);
    this.ownedRelics.push(relic);
    this.audio.playCardPick(false);
    this.restoreAllPillars();
    this.hp = Math.min(this.stats.maxHp, this.hp + 1);
    this.showToast(`Relik Diperoleh: ${relic.title} • Pilar Dipulihkan!`);

    if (this.generation === CAMPAIGN_FINAL_GEN && !this.endlessMode) {
      this.finishRun(true);
    } else {
      this.prepareNextGeneration();
    }
  }

  private getRerollCost(): number {
    return 25 + this.rerollCount * 15;
  }

  private getShrineEssenceCost(): number {
    return 35 + this.generation * 10;
  }

  private restoreAllPillars(): void {
    for (const p of this.pillarStates) {
      p.hp = PILLAR_MAX_HP * (this.stats.pillarBastion ? 2 : 1);
      p.maxHp = p.hp;
      p.status = 'intact';
    }
    this.sceneManager.syncPillars(this.pillarStates);
  }

  private clearDynamicEntities(): void {
    if (this.playerModel) {
      this.sceneManager.entitiesGroup.remove(this.playerModel.root);
      this.playerModel.dispose();
      this.playerModel = null;
    }
    if (this.companionModel) {
      this.sceneManager.entitiesGroup.remove(this.companionModel.root);
      this.companionModel.dispose();
      this.companionModel = null;
    }
    for (const e of this.enemies) {
      this.sceneManager.entitiesGroup.remove(e.model.root);
      e.model.dispose();
    }
    for (const d of this.dyingEntities) {
      this.sceneManager.entitiesGroup.remove(d.model.root);
      d.model.dispose();
    }
    for (const c of this.chests) {
      this.sceneManager.entitiesGroup.remove(c.model.root);
      c.model.dispose();
    }
    this.enemies = [];
    this.dyingEntities = [];
    this.pendingSubWaves = [];
    this.chests = [];
    this.enemyBullets = [];
    this.friendlyBullets = [];
    this.particles = [];
    this.worldHpBars = [];
    this.sceneManager.updateInstancedBullets([], [], []);
    this.sceneManager.updateParticles([]);
    this.sceneManager.updateTelegraphs([]);
    this.sceneManager.updateEliteCrowns([], 0);
    this.sceneManager.updateSummonPortals([], 0);
    this.sceneManager.updateSniperLasers([]);
    this.sceneManager.updateVitalityOrbs([], 0);
    this.sceneManager.updateShockwave(null);
    this.sceneManager.bossSpellRing.visible = false;
    this.sceneManager.tandemRingMesh.visible = false;
    this.sceneManager.autoAimReticleMesh.visible = false;
    this.sceneManager.witchBeamGroup.visible = false;
    this.sceneManager.knightSlashMesh.visible = false;
    this.sceneManager.playerInvulnDome.visible = false;
  }

  private spawnEnemyBatch(batch: Genome[], isInitialBatch: boolean): void {
    const diffMeta = DIFFICULTY_META[this.difficulty];
    const hpScale = (1 + (this.generation - 1) * 0.22) * diffMeta.enemyHpMult;

    batch.forEach((g, idx) => {
      const a = (idx / Math.max(1, batch.length)) * Math.PI * 1.35 - Math.PI * 1.18 + this.rng.range(-0.18, 0.18);
      const r = this.rng.range(6.8, 11.2);
      let sx = Math.cos(a) * r;
      let sz = Math.sin(a) * r * 0.72 - 1.8;
      // Push away from pillars and player
      const pushed = resolvePillarPushout(sx, sz, 1.0, this.pillarStates);
      sx = pushed.x;
      sz = pushed.z;
      if (Math.hypot(sx - this.px, sz - this.pz) < 4.5) {
        sz = Math.min(-3.0, sz - 4.0);
      }

      const isBonusAlpha = g.id.endsWith('-ALPHA');
      const baseHp = (g.species === 'wolf' ? 175 : g.species === 'spider' ? 145 : g.species === 'basilisk' ? 118 : 108) * (0.76 + g.genes.vitality * 0.9);
      const maxHp = Math.round(baseHp * hpScale * (g.isElite ? 1.38 : 1) * (isBonusAlpha ? 1.45 : 1));
      const model = this.sceneManager.assets.createInstance(g.species, {
        scale: g.scaleMultiplier * (isBonusAlpha ? 1.24 : 1.0),
        emissiveHex: isBonusAlpha ? 0xffd166 : g.emissiveColor,
        emissiveIntensity: g.isElite || isBonusAlpha ? 0.26 : 0.12,
      });
      model.root.position.set(sx, 0, sz);
      model.root.scale.set(1, 0.05, 1);
      model.play('spawn', 0.04);
      this.sceneManager.entitiesGroup.add(model.root);

      this.enemies.push({
        id: g.id,
        genome: g,
        isBoss: false,
        isBonusAlpha,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        radius: 0.78 * g.scaleMultiplier * (isBonusAlpha ? 1.15 : 1),
        hp: maxHp,
        maxHp,
        fireTimer: this.rng.range(isInitialBatch ? 1.1 : 0.9, isInitialBatch ? 2.5 : 2.1),
        spiralAngle: this.rng.range(0, Math.PI * 2),
        lungeTimer: 0,
        lungeCooldown: this.rng.range(3.2, 5.5),
        lungeDirX: 0,
        lungeDirZ: 1,
        bossPhase: 1,
        bossSlamTimer: 99,
        bossSlamActive: 0,
        bossSlamX: 0,
        bossSlamZ: 0,
        corrosionTimer: 0,
        corrosionTick: 0,
        spawnTimer: 0.85,
        spawnDuration: 0.85,
        windupTimer: 0,
        windupDuration: g.genes.leadPrediction >= 0.58 ? 0.45 : 0.34,
        windupAimAngle: 0,
        trailTimer: 0,
        metrics: createEmptyMetrics(),
        model,
        alive: true,
      });
    });

    if (!isInitialBatch) {
      this.audio.playSummon();
      this.showToast(`Gelombang Bantuan #${this.waveSubIndex} bangkit dari portal!`);
    }
  }

  private spawnWave(genomes: Genome[]): void {
    for (const e of this.enemies) {
      this.sceneManager.entitiesGroup.remove(e.model.root);
      e.model.dispose();
    }
    this.enemies = [];
    this.evaluatedThisWave = [];
    this.pendingSubWaves = [];
    this.subWaveDelayTimer = 0;
    this.waveSubIndex = 1;

    const list = [...genomes];
    if (this.pendingBonusAlpha) {
      this.pendingBonusAlpha = false;
      const bonus = buildGenome(
        `G${this.generation}-ALPHA`,
        this.generation,
        createRandomArchetypeGenes(this.rng.pick(['wasp', 'wolf', 'spider', 'basilisk']), this.rng),
        getWaveBudget(this.generation) * 1.15,
        { isElite: true, isImmigrant: true }
      );
      list.push(bonus);
      this.showToast('Alpha Mutan Bonus turun! Tumbangkan untuk Peti Emas!');
    }

    // Staggered wave partitioning for fair, dynamic bullet-hell pacing
    const n = list.length;
    if (n <= 8) {
      const first = Math.min(4, n);
      this.pendingSubWaves.push(list.slice(0, first));
      if (n > first) this.pendingSubWaves.push(list.slice(first));
    } else if (n <= 11) {
      this.pendingSubWaves.push(list.slice(0, 5));
      this.pendingSubWaves.push(list.slice(5));
    } else {
      const chunk = Math.ceil(n / 3);
      for (let i = 0; i < n; i += chunk) {
        this.pendingSubWaves.push(list.slice(i, i + chunk));
      }
    }

    const initial = this.pendingSubWaves.shift() ?? [];
    this.spawnEnemyBatch(initial, true);

    this.waveTotalEnemies = n;
    this.waveElapsedSec = 0;
  }

  private spawnBoss(boss: BossGenome): void {
    for (const e of this.enemies) {
      this.sceneManager.entitiesGroup.remove(e.model.root);
      e.model.dispose();
    }
    this.enemies = [];
    this.pendingSubWaves = [];
    this.evaluatedThisWave = [];
    const diffMeta = DIFFICULTY_META[this.difficulty];
    const maxHp = Math.round(
      (boss.bossTier === 1 ? 2400 : 3900 + Math.max(0, this.generation - 6) * 650) *
        diffMeta.enemyHpMult
    );

    const model = this.sceneManager.assets.createInstance(boss.modelKey, {
      scale: 1.0,
      emissiveHex: boss.emissiveColor,
      emissiveIntensity: 0.24,
    });
    model.root.position.set(0, 0, -6.5);
    this.sceneManager.entitiesGroup.add(model.root);

    this.enemies.push({
      id: boss.id,
      genome: boss,
      isBoss: true,
      isBonusAlpha: false,
      x: 0,
      z: -6.5,
      vx: 0,
      vz: 0,
      radius: boss.bossTier === 1 ? 1.85 : 2.1,
      hp: maxHp,
      maxHp,
      fireTimer: 1.35,
      spiralAngle: 0,
      lungeTimer: 0,
      lungeCooldown: 99,
      lungeDirX: 0,
      lungeDirZ: 1,
      bossPhase: 1,
      bossSlamTimer: boss.slamCadence,
      bossSlamActive: 0,
      bossSlamX: 0,
      bossSlamZ: 0,
      corrosionTimer: 0,
      corrosionTick: 0,
      spawnTimer: 0,
      spawnDuration: 0.85,
      windupTimer: 0,
      windupDuration: 0.3,
      windupAimAngle: 0,
      trailTimer: 0,
      metrics: createEmptyMetrics(),
      model,
      alive: true,
    });

    this.waveTotalEnemies = 1;
    this.waveElapsedSec = 0;
  }

  private spawnBossMinions(parent: BossGenome): void {
    const speciesList: SpeciesId[] = ['wasp', 'basilisk'];
    speciesList.forEach((sp, i) => {
      const g = buildGenome(
        `G${this.generation}-M${i + 1}`,
        this.generation,
        createRandomArchetypeGenes(sp, this.rng),
        getWaveBudget(this.generation) * 0.9,
        { isElite: true, parentIds: [parent.id, parent.id] }
      );
      const model = this.sceneManager.assets.createInstance(sp, {
        scale: 1.05,
        emissiveHex: 0xffd166,
        emissiveIntensity: 0.28,
      });
      const sx = i === 0 ? -5.5 : 5.5;
      const sz = -4.2;
      model.root.position.set(sx, 0, sz);
      model.root.scale.set(1, 0.05, 1);
      model.play('spawn', 0.04);
      this.sceneManager.entitiesGroup.add(model.root);
      this.enemies.push({
        id: g.id,
        genome: g,
        isBoss: false,
        isBonusAlpha: false,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        radius: 0.78,
        hp: 195,
        maxHp: 195,
        fireTimer: 1.15,
        spiralAngle: 0,
        lungeTimer: 0,
        lungeCooldown: 4.0,
        lungeDirX: 0,
        lungeDirZ: 1,
        bossPhase: 1,
        bossSlamTimer: 99,
        bossSlamActive: 0,
        bossSlamX: 0,
        bossSlamZ: 0,
        corrosionTimer: 0,
        corrosionTick: 0,
        spawnTimer: 0.85,
        spawnDuration: 0.85,
        windupTimer: 0,
        windupDuration: 0.36,
        windupAimAngle: 0,
        trailTimer: 0,
        metrics: createEmptyMetrics(),
        model,
        alive: true,
      });
    });
  }

  private prepareNextGeneration(): void {
    const profile = this.profiler.snapshot();
    this.lastProfile = profile;
    const pool = this.evaluatedThisWave.length > 0 ? this.evaluatedThisWave : this.currentPopulation;
    const nextGen = this.generation + 1;
    const targetPop = Math.max(
      4,
      Math.round(getBasePopulationCount(nextGen) * this.gaConfig.populationScale)
    );
    const nextBudget = getWaveBudget(nextGen);
    const evo = evolveGeneration(
      pool,
      profile,
      this.gaConfig,
      nextGen,
      targetPop,
      nextBudget,
      this.waveElapsedSec,
      isBossGeneration(nextGen),
      this.rng
    );
    this.currentPopulation = evo.nextPopulation;
    this.summaries.push(evo.summary);

    // Update adaptive AI companion threat weights based on who hurt the player
    for (const sp of ['basilisk', 'spider', 'wasp', 'wolf'] as SpeciesId[]) {
      const dmg = profile.damageBySpecies[sp] ?? 0;
      this.threatWeights[sp] = 1.0 + dmg * 0.75 + (evo.summary.dominantSpecies === sp ? 0.35 : 0);
    }

    this.waveCards = rollWaveCards(
      this.rng,
      nextGen,
      this.activeCards.map((c) => c.id),
      this.stats.rngLuck
    );
    this.cardPicked = false;
    this.rerollCount = 0;
    this.shrineUsed = false;
    this.shrineResult = null;
    this.pendingTempVolatility = 0;
    this.gaConfig.extraVolatility = this.stats.extraVolatility;
    this.enemyBullets = [];
    this.friendlyBullets = [];
    this.phase = 'evolution';
    this.audio.setBossIntensity(false);
    this.audio.playEvolution();
    this.emitSnapshot();
  }

  private finishRun(victory: boolean): void {
    const isNewRecord = this.score > this.chronicle.bestScore;
    if (isNewRecord) this.chronicle.bestScore = Math.round(this.score);
    const record: RunRecord = {
      date: new Date().toLocaleDateString('id-ID'),
      hero: this.hero,
      difficulty: this.difficulty,
      victory,
      maxGeneration: this.generation,
      score: Math.round(this.score),
      maxCombo: this.maxComboMult,
      kills: this.kills,
      grazes: this.grazeCount,
      killerSpecies: victory ? undefined : this.lastKillerSpecies,
    };
    this.chronicle.history = [record, ...this.chronicle.history].slice(0, 12);
    saveChronicle(this.chronicle);

    let bestFitGen = 1;
    let bestFitVal = -1;
    for (const s of this.summaries) {
      if (s.maxFitness > bestFitVal) {
        bestFitVal = s.maxFitness;
        bestFitGen = s.generation;
      }
    }

    this.endSummary = {
      victory,
      killerSpecies: this.lastKillerSpecies,
      runTimeSec: Math.round(this.runElapsedSec),
      maxCombo: this.maxComboMult,
      damageDealtTotal: Math.round(this.totalDamageDealt),
      bestFitGen,
      isNewRecord,
      history: this.chronicle.history,
    };
    this.phase = victory ? 'victory' : 'gameover';
    this.audio.setBossIntensity(false);
    this.emitSnapshot();
  }

  private addPopup(
    x: number,
    y: number,
    z: number,
    amount: number,
    kind: DamagePopup['kind'],
    label?: string
  ): void {
    // Coalesce rapid normal/dot hits near same target to prevent bullet-hell clutter
    if (kind === 'normal' || kind === 'dot') {
      const existing = this.popups.find(
        (p) =>
          p.kind === kind &&
          p.age < 0.14 &&
          Math.hypot(p.x - x, p.z - z) < 1.35
      );
      if (existing) {
        existing.amount += amount;
        existing.age = Math.max(0, existing.age - 0.03);
        return;
      }
    }
    this.popups.push({
      id: this.popupSeq++,
      x: x + this.rng.range(-0.35, 0.35),
      y,
      z: z + this.rng.range(-0.25, 0.25),
      amount,
      label,
      kind,
      age: 0,
      duration: kind === 'overcrit' || kind === 'tandem' || kind === 'chest' ? 0.92 : 0.62,
      vx: this.rng.range(-18, 18),
      vy: kind === 'overcrit' ? -72 : kind === 'crit' ? -58 : -44,
    });
    if (this.popups.length > 72) this.popups.shift();
  }

  private spawnParticles(x: number, y: number, z: number, color: number, count: number, speed = 5.5): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 460) this.particles.shift();
      const a = this.rng.range(0, Math.PI * 2);
      const sp = this.rng.range(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * sp,
        vy: this.rng.range(1.2, 5.2),
        vz: Math.sin(a) * sp,
        color,
        scale: this.rng.range(0.55, 1.3),
        age: 0,
        maxAge: this.rng.range(0.26, 0.62),
      });
    }
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 2.6;
  }

  private triggerSpellBomb(): void {
    if (this.bombs <= 0 || this.bombCooldownTimer > 0) return;
    this.bombs -= 1;
    this.bombCooldownTimer = 0.6;
    this.invulnTimer = Math.max(this.invulnTimer, 1.5);
    this.audio.playBomb();
    this.sceneManager.addShake(0.95);

    const clearRadius = this.hero === 'knight' ? 9.8 : 20.0;
    let cleared = 0;
    this.enemyBullets = this.enemyBullets.filter((b) => {
      if (Math.hypot(b.x - this.px, b.z - this.pz) <= clearRadius) {
        this.spawnParticles(b.x, PLAY_Y, b.z, 0xffe066, 2, 3.2);
        cleared++;
        return false;
      }
      return true;
    });

    const bombDmg = this.hero === 'witch' ? 145 : 95;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - this.px, e.z - this.pz) <= clearRadius + e.radius) {
        this.damageEnemy(e, bombDmg, true, false, false);
        if (this.hero === 'knight' && !e.isBoss) {
          const dx = e.x - this.px;
          const dz = e.z - this.pz;
          const len = Math.max(0.01, Math.hypot(dx, dz));
          e.x += (dx / len) * 2.8;
          e.z += (dz / len) * 2.8;
        }
      }
    }
    this.spawnParticles(this.px, 1.0, this.pz, this.hero === 'knight' ? 0xffd166 : 0x5ce1e6, 42, 11.5);
    this.shockwaveVfx = {
      x: this.px,
      z: this.pz,
      age: 0,
      maxAge: 0.48,
      maxRadius: this.hero === 'knight' ? 10.5 : 17.5,
      color: this.hero === 'knight' ? 0xffd166 : 0x5ce1e6,
    };
    this.showToast(
      `${HERO_META[this.hero].bombDesc}! (${cleared} peluru terhapus)`
    );
  }

  private damageEnemy(
    e: EnemyEntity,
    rawBase: number,
    isFocused: boolean,
    isCompanion: boolean,
    canTriggerOvercrit: boolean
  ): void {
    if (!e.alive || e.spawnTimer > 0) return;
    const comboMult = getComboTier(this.comboPoints).mult;
    const isTandem = this.tandemTargetId === e.id && this.tandemTimer > 0;

    let dmgAmount: number;
    let popupKind: DamagePopup['kind'] = 'normal';
    let label: string | undefined;

    if (isCompanion) {
      dmgAmount = Math.max(1, Math.round(rawBase * this.stats.companionDamageMult));
      popupKind = 'normal';
    } else {
      const calc = computeHitDamage(
        rawBase,
        this.stats,
        {
          isFocused,
          isTandemMarked: isTandem,
          comboMult,
          recentGrazeBoost: this.stats.grazeCritBoost && this.recentGrazeBoostTimer > 0,
        },
        this.rng
      );
      dmgAmount = calc.amount;
      if (calc.tier === 'jackpot') {
        popupKind = 'overcrit';
        label = 'JACKPOT!';
        this.audio.playOvercrit();
        this.hitstopTimer = 0.032;
        this.sceneManager.addShake(0.28);
      } else if (calc.tier === 'overcrit' || (canTriggerOvercrit && isTandem && comboMult >= 2.0)) {
        popupKind = 'overcrit';
        label = isTandem ? 'TANDEM!' : undefined;
        this.audio.playOvercrit();
        this.hitstopTimer = 0.02;
      } else if (calc.tier === 'crit') {
        popupKind = 'crit';
        this.audio.playCrit();
      } else {
        this.audio.playHit();
      }
    }

    // Soft burst cap on Bosses so Phase 1 & 2 spell cards shine cleanly
    if (e.isBoss) {
      dmgAmount = Math.min(dmgAmount, Math.round(e.maxHp * 0.085));
    }

    e.hp -= dmgAmount;
    if (!isCompanion) {
      this.totalDamageDealt += dmgAmount;
      this.addPopup(e.x, e.isBoss ? 3.4 : 2.1, e.z, dmgAmount, popupKind, label);
    } else if (this.rng.chance(0.45)) {
      this.addPopup(e.x, 1.9, e.z, dmgAmount, 'normal');
    }
    e.model.flashWhite(0.06);

    if (this.stats.corrosionDot && !isCompanion) {
      e.corrosionTimer = 3.0;
    }

    // Check Boss Phase 2 ("Mutasi Puncak / Ouroboros Terbangun")
    if (e.isBoss && e.bossPhase === 1 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.bossPhase = 2;
      this.enemyBullets = [];
      this.sceneManager.addShake(0.8);
      this.spawnParticles(e.x, 2.0, e.z, 0xffd166, 36, 9.5);
      this.audio.playBossWarning();
      const b = e.genome as BossGenome;
      this.spawnBossMinions(b);
      this.showToast(`FASE 2: ${b.spellCardP2}!`);
    }

    if (e.hp <= 0) {
      this.handleEnemyKilled(e);
    }
  }

  private handleEnemyKilled(e: EnemyEntity): void {
    if (!e.alive) return;
    e.alive = false;
    e.model.play('death', 0.06);
    this.spawnParticles(e.x, 1.1, e.z, e.isBoss ? 0xffd166 : e.genome.emissiveColor, e.isBoss ? 55 : 18, e.isBoss ? 12 : 6.5);
    this.audio.playEnemyDie();
    this.kills += 1;
    this.comboPoints += e.isBoss ? 18 : e.genome.isElite ? 6 : 3;
    this.comboDecayTimer = 4.5;
    const tier = getComboTier(this.comboPoints);
    if (tier.mult > this.maxComboMult) this.maxComboMult = tier.mult;

    const diffMeta = DIFFICULTY_META[this.difficulty];
    const baseEssence = e.isBoss ? 95 : e.isBonusAlpha ? 75 : e.genome.isElite ? 22 : 11;
    const gainedEss = Math.round(baseEssence * this.stats.essenceMult * diffMeta.essenceMult);
    this.essence += gainedEss;
    this.score += Math.round(
      (e.isBoss ? 4500 : e.genome.isElite ? 450 : 180) *
        tier.mult *
        this.stats.scoreMult *
        diffMeta.scoreMult
    );

    e.genome.fitness = computeFitness(e.metrics);
    e.genome.lastMetrics = { ...e.metrics };
    if (!e.id.includes('-M')) {
      this.evaluatedThisWave.push(e.genome);
    }

    if (this.tandemTargetId === e.id) {
      this.tandemTargetId = null;
      this.tandemTimer = 0;
    }
    if (this.autoAimTargetId === e.id) {
      this.autoAimTargetId = null;
    }

    if (e.isBonusAlpha) {
      const chestModel = this.sceneManager.assets.createInstance('chest_gold', {
        scale: 1.15,
        emissiveHex: 0xffd166,
        emissiveIntensity: 0.45,
      });
      chestModel.root.position.set(e.x, 0, e.z);
      this.sceneManager.entitiesGroup.add(chestModel.root);
      this.chests.push({ x: e.x, z: e.z, model: chestModel, age: 0 });
      this.addPopup(e.x, 2.2, e.z, 0, 'chest', 'PETI EMAS!');
    }

    // Play Death_A dissolve before disposing mesh cleanly
    this.dyingEntities.push({ model: e.model, timer: 0.46, maxTimer: 0.46 });
  }

  private damagePillar(pillarIdx: number, amount: number): void {
    const p = this.pillarStates[pillarIdx];
    if (!p || p.status === 'broken') return;
    p.hp -= amount;
    if (p.hp <= 0) {
      p.hp = 0;
      p.status = 'broken';
      this.audio.playPillarHit(true);
      this.spawnParticles(p.x, 1.8, p.z, 0x9b8ea8, 22, 7.5);
      this.sceneManager.addShake(0.45);
      this.showToast('Pilar Sanctum Runtuh!');
    } else if (p.hp <= p.maxHp * 0.5 && p.status === 'intact') {
      p.status = 'cracked';
      this.audio.playPillarHit(false);
      this.spawnParticles(p.x, 1.5, p.z, 0xff9f1c, 10, 4.5);
    }
    this.sceneManager.syncPillars(this.pillarStates);
  }

  private computeBeamMaxLength(ox: number, oz: number, ang: number, maxLen: number): number {
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    let best = maxLen;
    // Clip to arena rim
    const b = 2 * (ox * dx + oz * dz);
    const c = ox * ox + oz * oz - (ARENA_RADIUS - 0.15) * (ARENA_RADIUS - 0.15);
    const disc = b * b - 4 * c;
    if (disc >= 0) {
      const t = (-b + Math.sqrt(disc)) * 0.5;
      if (t > 0 && t < best) best = t;
    }
    return best;
  }

  private stepGameplay(dt: number): void {
    this.waveElapsedSec += dt;
    this.runElapsedSec += dt;

    if (this.bombCooldownTimer > 0) this.bombCooldownTimer -= dt;
    if (this.input.consumeStanceCycle()) {
      this.cycleCompanionStance();
    }
    if (this.input.consumeBomb()) {
      this.triggerSpellBomb();
    }

    if (this.playerAttackAnimCooldown > 0) this.playerAttackAnimCooldown -= dt;
    if (this.knightSlashVfxTimer > 0) this.knightSlashVfxTimer -= dt;

    // Combo decay
    if (this.comboDecayTimer > 0) {
      this.comboDecayTimer -= dt;
    } else if (this.comboPoints > 0) {
      this.comboPoints = Math.max(0, this.comboPoints - dt * 5.5);
    }

    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.recentGrazeBoostTimer > 0) this.recentGrazeBoostTimer -= dt;
    if (this.dashCooldownTimer > 0) this.dashCooldownTimer -= dt;

    // Player movement + Focus
    const isFocused = this.input.isFocusHeld();
    if (isFocused) this.onboarding.focused = true;
    const move = this.input.getMoveVector();
    if (Math.abs(move.x) > 0.1 || Math.abs(move.z) > 0.1) this.onboarding.moved = true;

    if (this.input.consumeDash() && this.dashCooldownTimer <= 0 && this.dashTimer <= 0) {
      this.dashTimer = 0.22;
      this.dashCooldownTimer = this.stats.dashCooldown;
      const dLen = Math.hypot(move.x, move.z);
      if (dLen > 0.1) {
        this.dashDirX = move.x / dLen;
        this.dashDirZ = move.z / dLen;
      } else {
        const ax = this.aimX - this.px;
        const az = this.aimZ - this.pz;
        const al = Math.max(0.01, Math.hypot(ax, az));
        this.dashDirX = ax / al;
        this.dashDirZ = az / al;
      }
      this.invulnTimer = Math.max(this.invulnTimer, 0.26);
      this.onboarding.dashed = true;
      this.profiler.recordDash();
      this.audio.playDash();
      this.playerModel?.play('dash', 0.05);

      // Relic: Cermin Guling counter-volley
      if (this.stats.dashMirrorVolley) {
        const baseA = Math.atan2(this.aimZ - this.pz, this.aimX - this.px);
        for (const off of [-0.25, 0, 0.25]) {
          this.friendlyBullets.push({
            x: this.px,
            z: this.pz,
            vx: Math.cos(baseA + off) * 24,
            vz: Math.sin(baseA + off) * 24,
            radius: 0.3,
            damage: this.stats.damage * 1.15,
            color: 0xffd166,
            shape: this.hero === 'knight' ? 'crescent' : 'needle',
            isCompanion: false,
            isFocused: false,
            piercing: false,
            homing: false,
            bouncesLeft: this.stats.ricochetSigil ? 1 : 0,
            hitIds: new Set(),
            life: 1.4,
          });
        }
      }
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpd = this.stats.dashDistance / 0.22;
      this.pvx = this.dashDirX * dashSpd;
      this.pvz = this.dashDirZ * dashSpd;
      this.spawnParticles(this.px, 0.8, this.pz, this.hero === 'knight' ? 0xffd166 : 0x5ce1e6, 2, 2.2);

      // Knight deflect roll erases nearby small enemy bullets!
      if (this.hero === 'knight') {
        let deflected = 0;
        this.enemyBullets = this.enemyBullets.filter((b) => {
          if (!b.heavy && Math.hypot(b.x - this.px, b.z - this.pz) < HERO_META.knight.deflectRadius) {
            deflected++;
            this.spawnParticles(b.x, PLAY_Y, b.z, 0xffe066, 2, 3.0);
            return false;
          }
          return true;
        });
        if (deflected > 0) {
          this.audio.playDeflect();
          this.score += deflected * 25;
        }
      }
    } else {
      const spd = isFocused ? this.stats.focusSpeed : this.stats.moveSpeed;
      this.pvx = move.x * spd;
      this.pvz = move.z * spd;
    }

    const pushedPlayer = resolvePillarPushout(
      this.px + this.pvx * dt,
      this.pz + this.pvz * dt,
      0.55,
      this.pillarStates
    );
    const pr = Math.hypot(pushedPlayer.x, pushedPlayer.z);
    if (pr > PLAYER_BOUND_RADIUS) {
      this.px = (pushedPlayer.x / pr) * PLAYER_BOUND_RADIUS;
      this.pz = (pushedPlayer.z / pr) * PLAYER_BOUND_RADIUS;
    } else {
      this.px = pushedPlayer.x;
      this.pz = pushedPlayer.z;
    }

    const nearPillar = this.pillarStates.some(
      (p) => p.status !== 'broken' && Math.hypot(this.px - p.x, this.pz - p.z) < 3.4
    );

    // Auto-Aim + seamless manual override while holding Left-Click
    const activeTargets = this.enemies.filter((e) => e.alive && e.spawnTimer <= 0);
    if (this.autoAim && !this.input.mouseDown) {
      const pick = selectAutoAimTarget({
        playerX: this.px,
        playerZ: this.pz,
        enemies: activeTargets.map((e) => ({
          id: e.id,
          x: e.x,
          z: e.z,
          vx: e.vx,
          vz: e.vz,
          hp: e.hp,
          maxHp: e.maxHp,
          isBoss: e.isBoss,
          isElite: e.genome.isElite,
          isBonusAlpha: e.isBonusAlpha,
        })),
        tandemTargetId: this.tandemTimer > 0 ? this.tandemTargetId : null,
        pillars: this.pillarStates,
        currentTargetId: this.autoAimTargetId,
        bulletSpeed: this.stats.bulletSpeed,
        ignorePillars: this.hero === 'witch' && isFocused,
      });

      if (pick) {
        const switched = pick.targetId !== this.autoAimTargetId;
        this.autoAimTargetId = pick.targetId;
        const blend = switched ? 0.55 : Math.min(1, dt * 16);
        this.aimX += (pick.aimX - this.aimX) * blend;
        this.aimZ += (pick.aimZ - this.aimZ) * blend;
        const lockedEnt = activeTargets.find((e) => e.id === pick.targetId);
        if (lockedEnt) {
          this.sceneManager.autoAimReticleMesh.visible = true;
          this.sceneManager.autoAimReticleMesh.position.set(lockedEnt.x, 0.09, lockedEnt.z);
          this.sceneManager.autoAimReticleMesh.rotation.y = this.timeSec * 2.4;
          this.sceneManager.autoAimReticleMesh.scale.setScalar(lockedEnt.isBoss ? 1.9 : 1.0);
        }
      } else {
        this.autoAimTargetId = null;
        this.sceneManager.autoAimReticleMesh.visible = false;
      }
    } else {
      this.autoAimTargetId = null;
      this.sceneManager.autoAimReticleMesh.visible = false;
      if (this.input.hasMouseMoved) {
        const hit = this.sceneManager.screenToPlayPlane(this.input.mouseClientX, this.input.mouseClientY);
        if (hit) {
          this.aimX = hit.x;
          this.aimZ = hit.z;
        }
      }
    }

    // Player visual + clean translucent invuln dome (NO blinding white washout!)
    if (this.playerModel) {
      this.playerModel.root.position.set(this.px, 0, this.pz);
      this.playerModel.root.rotation.y = Math.atan2(this.aimX - this.px, this.aimZ - this.pz);
      const isMoving = Math.hypot(this.pvx, this.pvz) > 0.4;
      if (this.dashTimer <= 0 && this.playerAttackAnimCooldown <= 0.05) {
        this.playerModel.play(isMoving ? 'move' : 'idle', 0.14);
      }
      const baseHex = this.hero === 'witch' ? 0x6f4cff : 0x5ce1e6;
      const baseInt = this.hero === 'witch' ? (isFocused ? 0.28 : 0.14) : isFocused ? 0.18 : 0.08;
      this.playerModel.setEmissive(baseHex, baseInt);
      this.playerModel.update(dt, this.timeSec, isMoving);
    }

    this.sceneManager.playerInvulnDome.visible = this.invulnTimer > 0;
    if (this.invulnTimer > 0) {
      this.sceneManager.playerInvulnDome.position.set(this.px, 1.05, this.pz);
      const s = 0.96 + Math.sin(this.timeSec * 14) * 0.06;
      this.sceneManager.playerInvulnDome.scale.setScalar(s);
      this.sceneManager.playerInvulnDome.rotation.y = this.timeSec * 1.8;
      const dMat = this.sceneManager.playerInvulnDome.material as unknown as { opacity: number; color: { setHex: (h: number) => void } };
      dMat.color.setHex(this.hero === 'knight' ? 0xffd970 : 0x5ce1e6);
      dMat.opacity = 0.22 + Math.sin(this.timeSec * 18) * 0.08;
    }

    // Focus visual core + graze ring
    this.sceneManager.focusCoreMesh.visible = isFocused;
    this.sceneManager.focusOuterRing.visible = isFocused;
    this.sceneManager.focusCoreMesh.position.set(this.px, PLAY_Y + 0.08, this.pz);
    this.sceneManager.focusCoreMesh.scale.setScalar(this.stats.hitboxRadius / 0.3);
    this.sceneManager.focusOuterRing.position.set(this.px, 0.09, this.pz);
    this.sceneManager.focusOuterRing.rotation.z = this.timeSec * 2.5;
    this.sceneManager.grazeRingMesh.position.set(this.px, 0.05, this.pz);
    this.sceneManager.grazeRingMesh.scale.setScalar(this.stats.grazeRadiusMult);

    // Player firing
    this.fireCooldown -= dt;
    const wantsFire = this.autoFire || this.input.mouseDown;
    const effFireRate = this.stats.fireRate * (this.stats.pillarBastion && nearPillar ? 1.2 : 1);
    const aimAngle = Math.atan2(this.aimZ - this.pz, this.aimX - this.px);

    // Witch Focus 3D Piercing Starlight Laser Beam visual
    this.witchBeamActive = this.hero === 'witch' && isFocused && wantsFire;
    if (this.witchBeamActive) {
      const beamLen = this.computeBeamMaxLength(this.px, this.pz, aimAngle, 24);
      this.sceneManager.witchBeamGroup.visible = true;
      this.sceneManager.witchBeamGroup.position.set(
        this.px + Math.cos(aimAngle) * 0.65,
        PLAY_Y + 0.14,
        this.pz + Math.sin(aimAngle) * 0.65
      );
      this.sceneManager.witchBeamGroup.rotation.set(0, Math.atan2(Math.cos(aimAngle), Math.sin(aimAngle)), 0);
      const pulse = 0.85 + Math.sin(this.timeSec * 36) * 0.22;
      this.sceneManager.witchBeamGroup.scale.set(pulse, pulse, beamLen);
    } else {
      this.sceneManager.witchBeamGroup.visible = false;
    }

    if (wantsFire && this.fireCooldown <= 0) {
      this.fireCooldown = 1 / Math.max(1.2, effFireRate);
      this.shotCounter += 1;
      const isHoming = this.stats.homingEveryThird && this.shotCounter % 3 === 0;
      const bounces = this.stats.ricochetSigil ? 1 : 0;

      if (this.playerAttackAnimCooldown <= 0 && this.dashTimer <= 0) {
        this.playerAttackAnimCooldown = 0.24;
        this.playerModel?.play('attack', 0.05);
      }

      if (this.hero === 'knight') {
        const spreads = isFocused ? [-0.07, 0, 0.07] : [-0.24, 0, 0.24];
        this.knightSlashVfxTimer = 0.18;
        this.knightSlashAngle = Math.atan2(Math.cos(aimAngle), Math.sin(aimAngle));
        for (const off of spreads) {
          this.friendlyBullets.push({
            x: this.px + Math.cos(aimAngle + off) * 0.7,
            z: this.pz + Math.sin(aimAngle + off) * 0.7,
            vx: Math.cos(aimAngle + off) * this.stats.bulletSpeed,
            vz: Math.sin(aimAngle + off) * this.stats.bulletSpeed,
            radius: 0.34,
            damage: this.stats.damage * (isFocused ? 0.88 : 0.74),
            color: isHoming ? 0xffd166 : 0x6ef7ff,
            shape: 'crescent',
            isCompanion: false,
            isFocused,
            piercing: false,
            homing: isHoming,
            bouncesLeft: bounces,
            hitIds: new Set(),
            life: 1.0,
          });
        }
        if (this.shotCounter % 2 === 0) this.audio.playShoot('knight');
      } else if (isFocused) {
        // Real 3D Piercing Starlight Beam hit-scan along line segment!
        const beamLen = this.computeBeamMaxLength(this.px, this.pz, aimAngle, 24);
        const bx = this.px + Math.cos(aimAngle) * beamLen;
        const bz = this.pz + Math.sin(aimAngle) * beamLen;
        const abx = bx - this.px;
        const abz = bz - this.pz;
        const abLenSq = Math.max(0.001, abx * abx + abz * abz);
        for (const e of activeTargets) {
          if (!e.alive) continue;
          const t = Math.max(0, Math.min(1, ((e.x - this.px) * abx + (e.z - this.pz) * abz) / abLenSq));
          const cx = this.px + abx * t;
          const cz = this.pz + abz * t;
          const dist = Math.hypot(e.x - cx, e.z - cz);
          if (dist < e.radius + 0.55) {
            this.damageEnemy(e, this.stats.damage * 1.4, true, false, true);
            this.spawnParticles(cx, PLAY_Y + 0.14, cz, 0x00f5ff, 3, 4.2);
          }
        }
        if (this.shotCounter % 2 === 0) this.audio.playLaserTick();
      } else {
        for (const side of [-0.28, 0.28]) {
          const perpX = -Math.sin(aimAngle) * side;
          const perpZ = Math.cos(aimAngle) * side;
          this.friendlyBullets.push({
            x: this.px + perpX + Math.cos(aimAngle) * 0.6,
            z: this.pz + perpZ + Math.sin(aimAngle) * 0.6,
            vx: Math.cos(aimAngle) * this.stats.bulletSpeed,
            vz: Math.sin(aimAngle) * this.stats.bulletSpeed,
            radius: 0.26,
            damage: this.stats.damage * 0.85,
            color: isHoming ? 0xffd166 : 0x80eaff,
            shape: 'needle',
            isCompanion: false,
            isFocused: false,
            piercing: false,
            homing: isHoming,
            bouncesLeft: bounces,
            hitIds: new Set(),
            life: 1.35,
          });
        }
        if (this.shotCounter % 2 === 0) this.audio.playShoot('witch');
      }
    }

    // Record player habit sample for GA profiler
    let nearestEnemyDist = 14;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      nearestEnemyDist = Math.min(nearestEnemyDist, Math.hypot(e.x - this.px, e.z - this.pz));
    }
    this.profiler.recordSample({
      dt,
      playerX: this.px,
      playerZ: this.pz,
      playerSpeed: Math.hypot(this.pvx, this.pvz),
      nearestEnemyDist,
      isNearPillar: nearPillar,
      isFocused,
      arenaRadius: ARENA_RADIUS,
    });

    // Adaptive AI Companion update
    this.stepCompanion(dt);

    // Check staggered sub-wave reinforcement trigger
    const aliveMaterialized = this.enemies.filter((e) => e.alive && e.spawnTimer <= 0).length;
    if (this.pendingSubWaves.length > 0) {
      this.subWaveDelayTimer += dt;
      if (aliveMaterialized <= 2 || this.subWaveDelayTimer >= 7.5) {
        this.subWaveDelayTimer = 0;
        this.waveSubIndex += 1;
        const nextBatch = this.pendingSubWaves.shift()!;
        this.spawnEnemyBatch(nextBatch, false);
      }
    }

    // Enemies update
    const diffMeta = DIFFICULTY_META[this.difficulty];
    const gen1SpeedFactor = this.generation === 1 ? 0.86 : 1.0;
    const neighborList = this.enemies
      .filter((n) => n.alive && !n.isBoss && n.spawnTimer <= 0)
      .map((n) => ({ id: n.id, x: n.x, z: n.z, radius: n.radius }));

    this.renderTelegraphs.length = 0;
    this.renderCrowns.length = 0;
    this.renderPortals.length = 0;
    this.renderSniperLasers.length = 0;
    this.renderVitalityOrbs.length = 0;
    let activeBoss: EnemyEntity | null = null;

    for (const e of this.enemies) {
      if (!e.alive) continue;

      // Summoning portal materialization intro (0.85s invulnerable rise)
      if (e.spawnTimer > 0) {
        e.spawnTimer = Math.max(0, e.spawnTimer - dt);
        const progress = 1 - e.spawnTimer / Math.max(0.05, e.spawnDuration);
        e.model.root.position.set(e.x, 0, e.z);
        e.model.root.rotation.y = Math.atan2(this.px - e.x, this.pz - e.z);
        const rise = 0.08 + progress * 0.92;
        e.model.root.scale.set(1, rise, 1);
        e.model.update(dt, this.timeSec, false);
        this.renderPortals.push({
          x: e.x,
          z: e.z,
          color: e.isBonusAlpha ? 0xffd166 : e.genome.emissiveColor,
          progress,
        });
        if (e.spawnTimer <= 0) {
          e.model.root.scale.set(1, 1, 1);
        }
        continue;
      }

      e.metrics.survivalTime += dt;
      const distP = Math.hypot(this.px - e.x, this.pz - e.z);
      if (distP < 11.5) e.metrics.effectivePressureTime += dt;
      else e.metrics.passiveHidePenalty += dt;

      // Corrosion DoT tick
      if (e.corrosionTimer > 0) {
        e.corrosionTimer -= dt;
        e.corrosionTick -= dt;
        if (e.corrosionTick <= 0) {
          e.corrosionTick = 0.4;
          const dotDmg = Math.max(4, Math.round(this.stats.damage * 0.35));
          e.hp -= dotDmg;
          this.totalDamageDealt += dotDmg;
          this.addPopup(e.x, 1.9, e.z, dotDmg, 'dot');
          if (e.hp <= 0) {
            this.handleEnemyKilled(e);
            continue;
          }
        }
      }

      if (e.isBoss) {
        activeBoss = e;
        this.stepBoss(e, dt, diffMeta.bulletSpeedMult, diffMeta.fireRateMult);
      } else {
        const steer = stepEnemyAI({
          x: e.x,
          z: e.z,
          radius: e.radius,
          genome: e.genome,
          playerX: this.px,
          playerZ: this.pz,
          playerNearPillar: nearPillar,
          pillars: this.pillarStates,
          playerBullets: this.friendlyBullets,
          dt,
          lungeTimer: e.lungeTimer,
          lungeCooldown: e.lungeCooldown,
          lungeDirX: e.lungeDirX,
          lungeDirZ: e.lungeDirZ,
          selfId: e.id,
          neighbors: neighborList,
          windupSlow: e.windupTimer > 0,
        });
        e.x = steer.nextX;
        e.z = steer.nextZ;
        e.vx = steer.vx;
        e.vz = steer.vz;
        e.lungeTimer = steer.lungeTimer;
        e.lungeCooldown = steer.lungeCooldown;
        e.lungeDirX = steer.lungeDirX;
        e.lungeDirZ = steer.lungeDirZ;
        if (steer.dodged) e.metrics.dodgeCount += dt * 1.4;
        if (steer.flushedCover) e.metrics.coverFlushBonus += dt * 0.5;

        if (steer.telegraphing) {
          this.renderTelegraphs.push({
            kind: 'lane',
            x: e.x,
            z: e.z,
            dirX: e.lungeDirX,
            dirZ: e.lungeDirZ,
            length: 7.5,
            width: 1.35,
            progress: steer.telegraphProgress,
          });
        }
        if (steer.lungeActive && Math.hypot(this.px - e.x, this.pz - e.z) < e.radius + this.stats.hitboxRadius + 0.35) {
          this.hurtPlayer(e.genome.species, e);
        }

        // Diegetic mutation VFX: crimson trail for high moveSpeed
        if (e.genome.genes.moveSpeed >= 0.68 && Math.hypot(e.vx, e.vz) > 1.2) {
          e.trailTimer -= dt;
          if (e.trailTimer <= 0) {
            e.trailTimer = 0.16;
            this.spawnParticles(e.x, 0.25, e.z, 0xff3b6b, 1, 1.4);
          }
        }

        // Firing Wind-up & Telegraph!
        e.spiralAngle += dt * (1.2 + e.genome.genes.strafeBias * 0.8);
        if (e.windupTimer > 0) {
          e.windupTimer -= dt;
          const progress = 1 - Math.max(0, e.windupTimer) / Math.max(0.05, e.windupDuration);
          e.model.setEmissive(e.isBonusAlpha ? 0xffd166 : e.genome.emissiveColor, 0.2 + progress * 0.65);

          if (e.genome.genes.leadPrediction >= 0.58) {
            const leadA = computeLeadAimAngle(
              e.x,
              e.z,
              this.px,
              this.pz,
              this.pvx,
              this.pvz,
              (5.2 + e.genome.genes.bulletSpeed * 7.8) * diffMeta.bulletSpeedMult * gen1SpeedFactor,
              e.genome.genes.leadPrediction
            );
            e.windupAimAngle = leadA;
            const len = Math.min(16, Math.hypot(this.px - e.x, this.pz - e.z) + 1.8);
            this.renderSniperLasers.push({
              x: e.x,
              z: e.z,
              angle: Math.atan2(Math.cos(leadA), Math.sin(leadA)),
              length: len,
              progress,
              color: 0xff3b6b,
            });
          }

          if (e.windupTimer <= 0) {
            e.model.setEmissive(e.isBonusAlpha ? 0xffd166 : e.genome.emissiveColor, e.genome.isElite || e.isBonusAlpha ? 0.26 : 0.12);
            const interval = (2.8 - e.genome.genes.fireRate * 1.65) * (e.isBonusAlpha ? 0.8 : 1.0);
            e.fireTimer = Math.max(0.75, interval);
            const bullets = emitPatternBullets({
              originX: e.x,
              originZ: e.z,
              targetX: this.px,
              targetZ: this.pz,
              targetVx: this.pvx,
              targetVz: this.pvz,
              genes: e.genome.genes,
              pattern: e.genome.genes.patternType,
              spiralAngle: e.spiralAngle,
              color: getSpeciesBulletColor(e.genome.species, e.genome.isElite || e.isBonusAlpha),
              speedMult: diffMeta.bulletSpeedMult * gen1SpeedFactor,
            });
            for (const b of bullets) {
              this.enemyBullets.push({
                ...b,
                ownerId: e.id,
                ownerSpecies: e.genome.species,
                grazed: false,
                heavy: e.isBonusAlpha,
                life: 6.5,
              });
            }
            e.model.play('attack', 0.06);
          }
        } else {
          e.fireTimer -= dt * diffMeta.fireRateMult;
          if (e.fireTimer <= 0 && !steer.telegraphing) {
            e.windupDuration = e.genome.genes.leadPrediction >= 0.58 ? 0.45 : 0.34;
            e.windupTimer = e.windupDuration;
            e.windupAimAngle = Math.atan2(this.pz - e.z, this.px - e.x);
          }
        }

        // Diegetic mutation VFX: orbiting crystal shields for high vitality
        if (e.genome.genes.vitality >= 0.65) {
          for (let k = 0; k < 2; k++) {
            const ang = this.timeSec * 2.8 + k * Math.PI;
            const rr = e.radius + 0.35;
            this.renderVitalityOrbs.push({
              x: e.x + Math.cos(ang) * rr,
              y: 1.15 + Math.sin(this.timeSec * 4 + k) * 0.14,
              z: e.z + Math.sin(ang) * rr,
            });
          }
        }
      }

      e.model.root.position.set(e.x, 0, e.z);
      e.model.root.rotation.y = Math.atan2(this.px - e.x, this.pz - e.z);
      e.model.update(dt, this.timeSec, Math.hypot(e.vx, e.vz) > 0.35);

      if ((e.genome.isElite || e.isBonusAlpha) && !e.isBoss) {
        this.renderCrowns.push({ x: e.x, y: 2.38 * e.genome.scaleMultiplier, z: e.z });
      }
    }

    // Update Boss spell ring visual
    if (activeBoss) {
      this.sceneManager.bossSpellRing.visible = true;
      this.sceneManager.bossSpellRing.position.set(activeBoss.x, 0.08, activeBoss.z);
      this.sceneManager.bossSpellRing.rotation.z = this.timeSec * (activeBoss.bossPhase === 2 ? 1.8 : 0.75);
      const ringMat = this.sceneManager.bossSpellRing.material as unknown as {
        color: { setHex: (h: number) => void };
      };
      ringMat.color.setHex(
        activeBoss.bossPhase === 2 ? 0xff4d6d : activeBoss.genome.emissiveColor
      );
    } else {
      this.sceneManager.bossSpellRing.visible = false;
    }

    // Update Tandem Ring visual
    const tandemEnemy = this.tandemTargetId
      ? this.enemies.find((e) => e.alive && e.id === this.tandemTargetId)
      : null;
    if (tandemEnemy && this.tandemTimer > 0) {
      this.sceneManager.tandemRingMesh.visible = true;
      this.sceneManager.tandemRingMesh.position.set(tandemEnemy.x, 0.1, tandemEnemy.z);
      this.sceneManager.tandemRingMesh.rotation.z = -this.timeSec * 2.2;
      this.sceneManager.tandemRingMesh.scale.setScalar(tandemEnemy.isBoss ? 2.1 : 1.0);
    } else {
      this.sceneManager.tandemRingMesh.visible = false;
    }

    // Update bullets & collisions
    this.stepFriendlyBullets(dt);
    this.stepEnemyBullets(dt);
    this.stepChests(dt);

    // Check wave completion (only when both live enemies AND reinforcement queue are empty)
    const aliveCount = this.enemies.filter((e) => e.alive).length;
    if (aliveCount === 0 && this.pendingSubWaves.length === 0) {
      const wasBoss = isBossGeneration(this.generation);
      if (wasBoss) {
        this.bossRelicChoices = rollBossRelics(
          this.rng,
          this.ownedRelics.map((r) => r.id)
        );
        this.phase = 'relic_draft';
        this.enemyBullets = [];
        this.witchBeamActive = false;
        this.sceneManager.witchBeamGroup.visible = false;
        this.audio.playEvolution();
        this.emitSnapshot();
      } else {
        this.witchBeamActive = false;
        this.sceneManager.witchBeamGroup.visible = false;
        this.prepareNextGeneration();
      }
    }
  }

  private stepBoss(
    e: EnemyEntity,
    dt: number,
    speedMult: number,
    fireRateMult: number
  ): void {
    const boss = e.genome as BossGenome;
    e.spiralAngle += dt * (e.bossPhase === 2 ? 2.3 : 1.25);

    // Smooth hovering orbit near upper half of arena
    const targetX = Math.sin(this.timeSec * (e.bossPhase === 2 ? 0.8 : 0.45)) * 5.2;
    const targetZ = -4.2 + Math.cos(this.timeSec * 0.55) * 2.2;
    e.vx = (targetX - e.x) * 1.6;
    e.vz = (targetZ - e.z) * 1.6;
    e.x += e.vx * dt;
    e.z += e.vz * dt;

    // Telegraphed pillar-shattering ground slam
    e.bossSlamTimer -= dt;
    if (e.bossSlamTimer <= 0 && e.bossSlamActive <= 0) {
      e.bossSlamActive = BOSS_SLAM_TELEGRAPH_SEC;
      // Target nearest intact pillar or player
      const intact = this.pillarStates.find((p) => p.status !== 'broken');
      if (intact && this.rng.chance(0.55)) {
        e.bossSlamX = intact.x;
        e.bossSlamZ = intact.z;
      } else {
        e.bossSlamX = this.px;
        e.bossSlamZ = this.pz;
      }
      e.bossSlamTimer = boss.slamCadence * (e.bossPhase === 2 ? 0.78 : 1.0);
    }

    if (e.bossSlamActive > 0) {
      e.bossSlamActive -= dt;
      const progress = Math.min(1, 1 - e.bossSlamActive / BOSS_SLAM_TELEGRAPH_SEC);
      this.renderTelegraphs.push({
        kind: 'circle',
        x: e.bossSlamX,
        z: e.bossSlamZ,
        radius: 3.9,
        progress,
      });
      if (e.bossSlamActive <= 0) {
        // Execute slam shockwave!
        this.sceneManager.addShake(0.65);
        this.spawnParticles(e.bossSlamX, 0.7, e.bossSlamZ, 0xff4d6d, 28, 9.5);
        this.audio.playPillarHit(true);
        if (Math.hypot(this.px - e.bossSlamX, this.pz - e.bossSlamZ) < 3.55) {
          this.hurtPlayer('wolf', e);
        }
        this.pillarStates.forEach((p, idx) => {
          if (p.status !== 'broken' && Math.hypot(p.x - e.bossSlamX, p.z - e.bossSlamZ) < 4.5) {
            this.damagePillar(idx, 68);
          }
        });
        // Ring burst from slam center
        const ring = emitPatternBullets({
          originX: e.bossSlamX,
          originZ: e.bossSlamZ,
          targetX: this.px,
          targetZ: this.pz,
          targetVx: this.pvx,
          targetVz: this.pvz,
          genes: boss.genes,
          pattern: 'ring',
          spiralAngle: e.spiralAngle,
          color: 0xff9f1c,
          speedMult: speedMult * 0.85,
          extraCount: 2,
          heavy: true,
        });
        for (const b of ring) {
          this.enemyBullets.push({
            ...b,
            ownerId: e.id,
            ownerSpecies: 'wolf',
            grazed: false,
            heavy: true,
            life: 6.5,
          });
        }
      }
    }

    // Spell Card danmaku firing
    e.fireTimer -= dt * fireRateMult;
    if (e.fireTimer <= 0) {
      e.fireTimer = e.bossPhase === 2 ? 0.82 : 1.15;
      const pattern =
        e.bossPhase === 2
          ? this.rng.chance(0.55)
            ? boss.counterPattern
            : boss.genes.patternType
          : this.rng.chance(0.5)
            ? boss.genes.patternType
            : boss.secondaryPattern;

      const bullets = emitPatternBullets({
        originX: e.x,
        originZ: e.z,
        targetX: this.px,
        targetZ: this.pz,
        targetVx: this.pvx,
        targetVz: this.pvz,
        genes: boss.genes,
        pattern,
        spiralAngle: e.spiralAngle,
        color: e.bossPhase === 2 ? 0xff4d8d : boss.emissiveColor,
        speedMult: speedMult * (e.bossPhase === 2 ? 1.1 : 0.96),
        extraCount: e.bossPhase === 2 ? 3 : 1,
        heavy: pattern === 'ring' || pattern === 'cross',
      });
      for (const b of bullets) {
        this.enemyBullets.push({
          ...b,
          ownerId: e.id,
          ownerSpecies: boss.species,
          grazed: false,
          heavy: Boolean(b.heavy),
          life: 7.5,
        });
      }
      e.model.play('attack', 0.08);
    }
  }

  private stepCompanion(dt: number): void {
    if (this.tandemTimer > 0) this.tandemTimer -= dt;
    if (this.tandemCooldown > 0) this.tandemCooldown -= dt;
    if (this.companionDeflectCooldown > 0) this.companionDeflectCooldown -= dt;
    if (this.companionSlowPulseTimer > 0) this.companionSlowPulseTimer -= dt;

    // Recovery mode (Pemulihan Aether) — never causes Game Over!
    if (this.companionRecoverTimer > 0) {
      const playerNear = Math.hypot(this.px - this.cx, this.pz - this.cz) < 3.0;
      this.companionRecoverTimer -= dt * (playerNear ? 2.0 : 1.0);
      this.companionModel?.setEmissive(0x5ce1e6, 0.55);
      this.companionModel?.update(dt, this.timeSec, false);
      this.sceneManager.companionAuraRing.position.set(this.cx, 0.06, this.cz);
      this.sceneManager.companionAuraRing.scale.setScalar(1.35 + Math.sin(this.timeSec * 8) * 0.1);
      if (this.companionRecoverTimer <= 0) {
        this.companionStamina = this.companionMaxStamina;
        this.showToast(`${HERO_META[this.companionHero].name} kembali bertempur!`);
      }
      return;
    }

    const ai = stepCompanionAI({
      x: this.cx,
      z: this.cz,
      companionHero: this.companionHero,
      playerX: this.px,
      playerZ: this.pz,
      playerHp: this.hp,
      playerMaxHp: this.stats.maxHp,
      stanceOverride: this.companionStance,
      threatWeights: this.threatWeights,
      enemies: this.enemies
        .filter((e) => e.alive)
        .map((e) => ({
          id: e.id,
          x: e.x,
          z: e.z,
          species: e.genome.species,
          isElite: e.genome.isElite || e.isBonusAlpha,
          isBoss: e.isBoss,
          hp: e.hp,
        })),
      enemyBullets: this.enemyBullets,
      pillars: this.pillarStates,
      dt,
    });

    this.cx = ai.nextX;
    this.cz = ai.nextZ;
    this.companionEffectiveStance = ai.effectiveStanceLabel;

    if (this.companionModel) {
      this.companionModel.root.position.set(this.cx, 0, this.cz);
      this.companionModel.root.rotation.y = Math.atan2(ai.targetX - this.cx, ai.targetZ - this.cz);
      const moving = Math.hypot(ai.vx, ai.vz) > 0.35;
      this.companionModel.play(moving ? 'move' : 'idle', 0.14);
      this.companionModel.setEmissive(0x56a8ff, 0.16);
      this.companionModel.update(dt, this.timeSec, moving);
    }
    this.sceneManager.companionAuraRing.position.set(this.cx, 0.06, this.cz);
    this.sceneManager.companionAuraRing.scale.setScalar(1.0);

    // Tandem Mark (Tanda Tandem = 100% Crit for player!)
    if (ai.targetId && this.tandemCooldown <= 0 && this.tandemTimer <= 0) {
      this.tandemTargetId = ai.targetId;
      this.tandemTimer = TANDEM_DURATION_SEC;
      this.tandemCooldown = TANDEM_COOLDOWN_SEC;
      this.audio.playTandemMark();
      const target = this.enemies.find((e) => e.id === ai.targetId);
      if (target) {
        this.addPopup(target.x, 3.1, target.z, 0, 'tandem', 'TANDA TANDEM!');
      }
    }

    // Knight AI Deflect Roll when player is pressured
    if (ai.wantsDeflectRoll && this.companionDeflectCooldown <= 0) {
      this.companionDeflectCooldown = 4.2;
      this.companionModel?.play('dash', 0.06);
      let cleared = 0;
      this.enemyBullets = this.enemyBullets.filter((b) => {
        if (!b.heavy && Math.hypot(b.x - this.px, b.z - this.pz) < 3.4) {
          cleared++;
          return false;
        }
        return true;
      });
      if (cleared > 0) {
        this.spawnParticles(this.px, 0.9, this.pz, 0x9bd6ff, 12, 4.5);
        this.audio.playDeflect();
      }
    }

    // Witch AI Aether Slow Pulse when player HP is low & bullets are close
    if (this.companionHero === 'witch' && this.hp <= 2 && this.companionDeflectCooldown <= 0) {
      const close = this.enemyBullets.filter((b) => Math.hypot(b.x - this.px, b.z - this.pz) < 4.5).length;
      if (close >= 4) {
        this.companionDeflectCooldown = 6.5;
        this.companionSlowPulseTimer = 2.5;
        this.spawnParticles(this.cx, 1.0, this.cz, 0x9bd6ff, 16, 6.0);
      }
    }

    // Companion firing
    this.companionFireCooldown -= dt;
    if (ai.targetId && this.companionFireCooldown <= 0) {
      this.companionFireCooldown = this.companionHero === 'witch' ? 0.36 : 0.48;
      const ang = Math.atan2(ai.targetZ - this.cz, ai.targetX - this.cx);
      const count = this.companionHero === 'witch' ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i === 0 ? -0.14 : 0.14);
        this.friendlyBullets.push({
          x: this.cx + Math.cos(ang + off) * 0.55,
          z: this.cz + Math.sin(ang + off) * 0.55,
          vx: Math.cos(ang + off) * 21,
          vz: Math.sin(ang + off) * 21,
          radius: 0.25,
          damage: this.companionHero === 'witch' ? 11 : 10,
          color: 0xaad8ff,
          isCompanion: true,
          isFocused: false,
          piercing: false,
          homing: this.companionHero === 'witch',
          bouncesLeft: 0,
          hitIds: new Set(),
          life: 1.35,
        });
      }
    }
  }

  private stepFriendlyBullets(dt: number): void {
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    const keep: ActiveFriendlyBullet[] = [];

    for (const b of this.friendlyBullets) {
      b.life -= dt;
      if (b.life <= 0) continue;

      if (b.homing && aliveEnemies.length > 0) {
        let nearest = aliveEnemies[0];
        let bestD = Infinity;
        for (const e of aliveEnemies) {
          if (b.hitIds.has(e.id)) continue;
          const d = Math.hypot(e.x - b.x, e.z - b.z);
          if (d < bestD) {
            bestD = d;
            nearest = e;
          }
        }
        const spd = Math.hypot(b.vx, b.vz);
        const curA = Math.atan2(b.vz, b.vx);
        const wantA = Math.atan2(nearest.z - b.z, nearest.x - b.x);
        let diff = wantA - curA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextA = curA + Math.max(-dt * 5.2, Math.min(dt * 5.2, diff));
        b.vx = Math.cos(nextA) * spd;
        b.vz = Math.sin(nextA) * spd;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;

      // Wall bounce / clip
      const r = Math.hypot(b.x, b.z);
      if (r > ARENA_RADIUS - 0.1) {
        if (b.bouncesLeft > 0) {
          b.bouncesLeft--;
          this.redirectBulletToNearest(b, aliveEnemies);
        } else {
          continue;
        }
      }

      // Pillar bounce / clip
      let hitPillar = false;
      for (const p of this.pillarStates) {
        if (p.status === 'broken') continue;
        if (Math.hypot(b.x - p.x, b.z - p.z) < p.radius + b.radius) {
          if (b.bouncesLeft > 0) {
            b.bouncesLeft--;
            this.redirectBulletToNearest(b, aliveEnemies);
          } else {
            hitPillar = true;
          }
          break;
        }
      }
      if (hitPillar) continue;

      let consumed = false;
      for (const e of aliveEnemies) {
        if (!e.alive || b.hitIds.has(e.id)) continue;
        if (Math.hypot(b.x - e.x, b.z - e.z) < e.radius + b.radius) {
          b.hitIds.add(e.id);
          this.damageEnemy(e, b.damage, b.isFocused, b.isCompanion, true);
          this.spawnParticles(b.x, PLAY_Y, b.z, b.color, 3, 3.6);
          if (!b.piercing) {
            consumed = true;
            break;
          }
        }
      }
      if (!consumed) keep.push(b);
    }
    this.friendlyBullets = keep;
  }

  private redirectBulletToNearest(b: ActiveFriendlyBullet, alive: EnemyEntity[]): void {
    const spd = Math.hypot(b.vx, b.vz);
    if (alive.length > 0) {
      let target = alive[0];
      let best = Infinity;
      for (const e of alive) {
        if (b.hitIds.has(e.id)) continue;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        if (d < best) {
          best = d;
          target = e;
        }
      }
      const a = Math.atan2(target.z - b.z, target.x - b.x);
      b.vx = Math.cos(a) * spd;
      b.vz = Math.sin(a) * spd;
    } else {
      b.vx = -b.vx;
      b.vz = -b.vz;
    }
  }

  private stepEnemyBullets(dt: number): void {
    const slowMult = this.companionSlowPulseTimer > 0 ? 0.58 : 1.0;
    const grazeR = GRAZE_BASE_RADIUS * this.stats.grazeRadiusMult;
    const keep: ActiveEnemyBullet[] = [];

    for (const b of this.enemyBullets) {
      b.life -= dt;
      if (b.life <= 0) continue;
      b.x += b.vx * dt * slowMult;
      b.z += b.vz * dt * slowMult;

      if (Math.hypot(b.x, b.z) > ARENA_RADIUS + 0.5) continue;

      // Cover pillar collision
      let blocked = false;
      for (let i = 0; i < this.pillarStates.length; i++) {
        const p = this.pillarStates[i];
        if (p.status === 'broken') continue;
        if (Math.hypot(b.x - p.x, b.z - p.z) < p.radius + b.radius) {
          blocked = true;
          this.spawnParticles(b.x, PLAY_Y, b.z, 0xcabce0, 2, 2.2);
          if (b.heavy) this.damagePillar(i, 18);
          break;
        }
      }
      if (blocked) continue;

      // Player hitbox check
      const distP = Math.hypot(b.x - this.px, b.z - this.pz);
      if (distP < b.radius + this.stats.hitboxRadius) {
        const owner = this.enemies.find((e) => e.id === b.ownerId);
        this.hurtPlayer(b.ownerSpecies, owner);
        continue;
      }

      // Graze risk-reward! Feeds Bomb charge, Combo, AND monster's GA fitness!
      if (!b.grazed && distP < b.radius + grazeR) {
        b.grazed = true;
        this.grazeCount += 1;
        this.onboarding.grazed = true;
        this.comboPoints += 1.5;
        this.comboDecayTimer = 4.2;
        const tier = getComboTier(this.comboPoints);
        if (tier.mult > this.maxComboMult) this.maxComboMult = tier.mult;

        this.bombCharge += 0.04 * this.stats.bombChargeMult;
        if (this.bombCharge >= 1) {
          this.bombCharge -= 1;
          if (this.bombs < this.stats.maxBombs) {
            this.bombs += 1;
            this.showToast('Ledakan Segel siap (+1)!');
          }
        }
        if (this.stats.grazeCritBoost) this.recentGrazeBoostTimer = 2.0;
        this.score += Math.round(28 * tier.mult * this.stats.scoreMult);
        this.spawnParticles(this.px, PLAY_Y, this.pz, 0x5ce1e6, 2, 3.0);
        this.audio.playGraze(tier.mult);

        const owner = this.enemies.find((e) => e.id === b.ownerId);
        if (owner) owner.metrics.grazeCaused += 1;

        // Relic: Pecahan Graze auto-detonation every 10 grazes
        if (this.stats.grazeDetonate) {
          this.grazeDetonateCounter += 1;
          if (this.grazeDetonateCounter >= 10) {
            this.grazeDetonateCounter = 0;
            const target = this.enemies.find((e) => e.alive);
            if (target) {
              this.damageEnemy(target, this.stats.damage * 4.5, false, false, true);
              this.addPopup(target.x, 2.4, target.z, 0, 'tandem', 'GRAZE NOVA!');
            }
          }
        }
      }

      // Companion stamina check (shielded, never Game Over)
      if (this.companionRecoverTimer <= 0) {
        const distC = Math.hypot(b.x - this.cx, b.z - this.cz);
        if (distC < b.radius + 0.5) {
          this.companionStamina -= b.heavy ? 24 : 13;
          if (this.companionStamina <= 0) {
            this.companionStamina = 0;
            this.companionRecoverTimer = COMPANION_RECOVERY_SEC;
            this.showToast(`${HERO_META[this.companionHero].name} memulihkan Aether (4 dtk)`);
          }
          continue;
        }
      }

      keep.push(b);
    }
    this.enemyBullets = keep;
  }

  private hurtPlayer(species: SpeciesId, owner?: EnemyEntity): void {
    if (this.invulnTimer > 0) return;
    this.hp -= 1;
    this.invulnTimer = HERO_META[this.hero].invulnSec;
    this.comboPoints = Math.max(0, this.comboPoints * 0.45);
    this.lastKillerSpecies = SPECIES_META[species].name;
    this.profiler.recordDamageTaken(species, 1);
    if (owner) {
      owner.metrics.damageDealt += 1;
      owner.metrics.playerDamageTakenFromThis += 1;
    }
    this.sceneManager.addShake(0.8);
    this.hitstopTimer = 0.055;
    this.audio.playPlayerHurt();
    this.spawnParticles(this.px, 1.0, this.pz, 0xff4d6d, 22, 8.0);

    // Clear immediate lethal ring around player for fairness
    this.enemyBullets = this.enemyBullets.filter((b) => Math.hypot(b.x - this.px, b.z - this.pz) > 2.8);

    if (this.hp <= 0) {
      this.hp = 0;
      this.finishRun(false);
    }
  }

  private stepChests(dt: number): void {
    const keep: GoldChestDrop[] = [];
    for (const c of this.chests) {
      c.age += dt;
      c.model.root.rotation.y = this.timeSec * 1.6;
      c.model.root.position.y = Math.sin(this.timeSec * 3.5) * 0.14;
      if (Math.hypot(this.px - c.x, this.pz - c.z) < 1.9) {
        this.essence += 85;
        this.score += 1200;
        this.hp = Math.min(this.stats.maxHp, this.hp + 1);
        this.bombs = Math.min(this.stats.maxBombs, this.bombs + 1);
        this.audio.playChestPickup();
        this.spawnParticles(c.x, 1.0, c.z, 0xffd166, 28, 7.5);
        this.addPopup(c.x, 2.2, c.z, 85, 'chest', '+85 ESENSI & +1 HATI');
        this.sceneManager.entitiesGroup.remove(c.model.root);
        c.model.dispose();
        continue;
      }
      keep.push(c);
    }
    this.chests = keep;
  }

  private stepVisuals(dt: number): void {
    // Update dying entities (Death_A animation before clean dispose)
    const keepDying: DyingEntity[] = [];
    for (const d of this.dyingEntities) {
      d.timer -= dt;
      d.model.update(dt, this.timeSec, false);
      if (d.timer <= 0) {
        this.sceneManager.entitiesGroup.remove(d.model.root);
        d.model.dispose();
      } else {
        const s = Math.max(0.05, d.timer / d.maxTimer);
        d.model.root.scale.setScalar(0.55 + s * 0.45);
        keepDying.push(d);
      }
    }
    this.dyingEntities = keepDying;

    // Update Knight 3D Crescent Slash VFX
    if (this.knightSlashVfxTimer > 0) {
      const p = 1 - this.knightSlashVfxTimer / 0.18;
      this.sceneManager.knightSlashMesh.visible = true;
      this.sceneManager.knightSlashMesh.position.set(this.px, PLAY_Y + 0.08, this.pz);
      this.sceneManager.knightSlashMesh.rotation.set(0, this.knightSlashAngle - Math.PI / 2, 0);
      this.sceneManager.knightSlashMesh.scale.setScalar(0.85 + p * 0.65);
      const sMat = this.sceneManager.knightSlashMesh.material as unknown as { opacity: number };
      sMat.opacity = (1 - p) * 0.88;
    } else {
      this.sceneManager.knightSlashMesh.visible = false;
    }

    // Update Expanding Shockwave Dome VFX
    if (this.shockwaveVfx) {
      this.shockwaveVfx.age += dt;
      if (this.shockwaveVfx.age >= this.shockwaveVfx.maxAge) {
        this.shockwaveVfx = null;
        this.sceneManager.updateShockwave(null);
      } else {
        this.sceneManager.updateShockwave({
          x: this.shockwaveVfx.x,
          z: this.shockwaveVfx.z,
          progress: this.shockwaveVfx.age / this.shockwaveVfx.maxAge,
          maxRadius: this.shockwaveVfx.maxRadius,
          color: this.shockwaveVfx.color,
        });
      }
    }

    // Update particles
    const nextParts: ActiveParticle[] = [];
    this.renderParticles.length = 0;
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.maxAge) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.35;
      }
      const s = p.scale * (1 - p.age / p.maxAge);
      nextParts.push(p);
      this.renderParticles.push({ x: p.x, y: p.y, z: p.z, color: p.color, scale: Math.max(0.02, s) });
    }
    this.particles = nextParts;

    // Update popup ages
    this.popups = this.popups.filter((p) => {
      p.age += dt;
      return p.age < p.duration;
    });

    // Build diegetic world-space enemy HP bars list
    this.worldHpBars = [];
    if (this.phase === 'playing' || this.phase === 'paused') {
      for (const e of this.enemies) {
        if (!e.alive || e.isBoss || e.spawnTimer > 0) continue;
        let traits = '';
        if (e.genome.genes.leadPrediction >= 0.62) traits += '🎯';
        if (e.genome.genes.vitality >= 0.65) traits += '🛡';
        if (e.genome.genes.moveSpeed >= 0.68) traits += '⚡';
        this.worldHpBars.push({
          x: e.x,
          y: 2.38 * e.genome.scaleMultiplier,
          z: e.z,
          hp: Math.max(0, e.hp),
          maxHp: e.maxHp,
          isElite: e.genome.isElite,
          isBonusAlpha: e.isBonusAlpha,
          isTandem: this.tandemTargetId === e.id && this.tandemTimer > 0,
          isLocked: this.autoAimTargetId === e.id,
          windupProgress:
            e.windupTimer > 0 ? Math.min(1, 1 - e.windupTimer / Math.max(0.05, e.windupDuration)) : 0,
          traits,
        });
      }
    }

    // Update instanced bullet arrays
    this.renderEnemyBullets.length = 0;
    for (const b of this.enemyBullets) {
      this.renderEnemyBullets.push({
        x: b.x,
        z: b.z,
        vx: b.vx,
        vz: b.vz,
        color: b.color,
        scale: b.heavy ? 1.32 : 1.0,
        shape: b.shape,
      });
    }
    this.renderPlayerBullets.length = 0;
    this.renderCompanionBullets.length = 0;
    for (const b of this.friendlyBullets) {
      const target = b.isCompanion ? this.renderCompanionBullets : this.renderPlayerBullets;
      target.push({
        x: b.x,
        z: b.z,
        vx: b.vx,
        vz: b.vz,
        color: b.color,
        scale: b.isFocused ? 1.35 : 1.0,
        shape: b.shape ?? 'needle',
      });
    }

    this.sceneManager.updateInstancedBullets(
      this.renderEnemyBullets,
      this.renderPlayerBullets,
      this.renderCompanionBullets
    );
    this.sceneManager.updateParticles(this.renderParticles);
    this.sceneManager.updateTelegraphs(this.renderTelegraphs);
    this.sceneManager.updateEliteCrowns(this.renderCrowns, this.timeSec);
    this.sceneManager.updateSummonPortals(this.renderPortals, this.timeSec);
    this.sceneManager.updateSniperLasers(this.renderSniperLasers);
    this.sceneManager.updateVitalityOrbs(this.renderVitalityOrbs, this.timeSec);
  }

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(FIXED_DT_CAP, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.timeSec += rawDt;

    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }

    if (this.input.consumeGrimoireToggle()) {
      this.grimoireCallbacks.onToggle?.();
    }

    if (this.input.consumeEscape()) {
      if (this.grimoireCallbacks.isOpen?.()) {
        this.grimoireCallbacks.onClose?.();
      } else {
        this.togglePause();
      }
    }

    if (this.input.consumePause()) {
      this.togglePause();
    }

    if (this.phase === 'playing' || this.phase === 'boss_warning' || this.phase === 'paused') {
      if (this.input.consumeAutoFireToggle()) {
        this.toggleAutoFire();
      }
      if (this.input.consumeAutoAimToggle()) {
        this.toggleAutoAim();
      }
    }

    if (this.phase === 'title') {
      this.playerModel?.update(rawDt, this.timeSec, false);
      this.companionModel?.update(rawDt, this.timeSec, false);
      for (const e of this.enemies) {
        e.model.update(rawDt, this.timeSec, false);
      }
      this.sceneManager.focusCoreMesh.visible = false;
      this.sceneManager.focusOuterRing.visible = false;
      this.sceneManager.grazeRingMesh.visible = false;
      this.sceneManager.companionAuraRing.visible = false;
      this.sceneManager.autoAimReticleMesh.visible = false;
      this.sceneManager.witchBeamGroup.visible = false;
      this.sceneManager.playerInvulnDome.visible = false;
      this.sceneManager.render(rawDt, this.timeSec, false, false);
      return;
    }

    this.sceneManager.grazeRingMesh.visible = this.phase === 'playing';
    this.sceneManager.companionAuraRing.visible = this.phase === 'playing' || this.phase === 'boss_warning';
    if (this.phase !== 'playing') {
      this.sceneManager.witchBeamGroup.visible = false;
      this.sceneManager.autoAimReticleMesh.visible = false;
    }

    if (this.phase === 'boss_warning') {
      this.bossWarningTimer -= rawDt;
      this.playerModel?.update(rawDt, this.timeSec, false);
      this.companionModel?.update(rawDt, this.timeSec, false);
      for (const e of this.enemies) e.model.update(rawDt, this.timeSec, false);
      if (this.bossWarningTimer <= 0) {
        this.bossWarningText = null;
        this.phase = 'playing';
        this.emitSnapshot();
      }
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= rawDt;
      } else {
        this.stepGameplay(rawDt);
      }
    }

    this.stepVisuals(this.phase === 'paused' ? 0 : rawDt);
    this.sceneManager.render(
      rawDt,
      this.timeSec,
      isBossGeneration(this.generation),
      this.phase === 'evolution'
    );

    this.uiAccum += rawDt;
    if (this.uiAccum >= 0.08) {
      this.uiAccum = 0;
      this.emitSnapshot();
    }
  };

  exportTelemetryJSON(): string {
    return JSON.stringify(
      {
        game: 'EvoArena: Kawah Ouroboros',
        exportedAt: new Date().toISOString(),
        hero: this.hero,
        difficulty: this.difficulty,
        score: Math.round(this.score),
        generation: this.generation,
        activeCards: this.activeCards.map((c) => ({ title: c.title, rarity: c.rarity })),
        ownedRelics: this.ownedRelics.map((r) => r.title),
        summaries: this.summaries,
      },
      null,
      2
    );
  }

  exportTelemetryCSV(): string {
    const header = [
      'generation',
      'popSize',
      'maxFitness',
      'avgFitness',
      'minFitness',
      'diversityIndex',
      'volatility',
      'budgetCap',
      'dominantSpecies',
      'avgLead',
      'avgSpeed',
      'avgFireRate',
      'cwRatio',
      'pillarCoverRatio',
    ].join(',');
    const rows = this.summaries.map((s) =>
      [
        s.generation,
        s.populationSize,
        s.maxFitness,
        s.avgFitness,
        s.minFitness,
        s.diversityIndex,
        s.volatilityApplied,
        s.budgetCap,
        s.dominantSpecies,
        s.avgGenes.leadPrediction,
        s.avgGenes.moveSpeed,
        s.avgGenes.fireRate,
        s.profileSnapshot.cwRatio,
        s.profileSnapshot.pillarCoverRatio,
      ].join(',')
    );
    return [header, ...rows].join('\n');
  }

  private emitSnapshot(): void {
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    const queuedCount = this.pendingSubWaves.reduce((acc, w) => acc + w.length, 0);
    const bossEnt = aliveEnemies.find((e) => e.isBoss);
    const bossG = bossEnt ? (bossEnt.genome as BossGenome) : null;
    const combo = getComboTier(this.comboPoints);
    const roster: EnemyInspectView[] = aliveEnemies.map((e) => ({
      genome: e.genome,
      isBoss: e.isBoss,
      hp: Math.max(0, Math.round(e.hp)),
      maxHp: e.maxHp,
      isTandemMarked: this.tandemTargetId === e.id && this.tandemTimer > 0,
    }));
    const selectedInspect =
      roster.find((r) => r.genome.id === this.selectedInspectId) ??
      roster.find((r) => r.isBoss || r.genome.isElite) ??
      roster[0] ??
      null;
    const tandemEnt = this.tandemTargetId
      ? aliveEnemies.find((e) => e.id === this.tandemTargetId)
      : null;
    const autoAimEnt = this.autoAimTargetId
      ? aliveEnemies.find((e) => e.id === this.autoAimTargetId)
      : null;

    this.onSnapshot({
      phase: this.phase,
      hero: this.hero,
      companionHero: this.companionHero,
      difficulty: this.difficulty,
      endlessMode: this.endlessMode,
      generation: this.generation,
      maxCampaignGen: CAMPAIGN_FINAL_GEN,
      isBossWave: isBossGeneration(this.generation),
      hp: this.hp,
      maxHp: this.stats.maxHp,
      bombs: this.bombs,
      maxBombs: this.stats.maxBombs,
      bombCharge: this.bombCharge,
      grazeCount: this.grazeCount,
      comboMult: combo.mult,
      comboLabel: combo.label,
      comboTimer: Math.max(0, Math.min(1, this.comboDecayTimer / 4.5)),
      essence: this.essence,
      score: Math.round(this.score),
      bestScore: this.chronicle.bestScore,
      kills: this.kills,
      enemiesRemaining: aliveEnemies.length + queuedCount,
      enemiesTotal: this.waveTotalEnemies,
      waveSubIndex: this.waveSubIndex,
      autoFire: this.autoFire,
      autoAim: this.autoAim,
      autoAimTargetName: autoAimEnt ? autoAimEnt.genome.archetypeName : null,
      muted: this.audio.muted,
      bgmEnabled: this.audio.bgmEnabled,
      dashCooldownRatio: Math.max(0, Math.min(1, this.dashCooldownTimer / Math.max(0.1, this.stats.dashCooldown))),
      companionStance: this.companionStance,
      companionEffectiveStance: this.companionEffectiveStance,
      companionStamina: Math.max(0, Math.min(1, this.companionStamina / Math.max(1, this.companionMaxStamina))),
      companionRecovering: this.companionRecoverTimer > 0,
      companionRecoverySec: Math.max(0, this.companionRecoverTimer),
      tandemTargetName: tandemEnt ? tandemEnt.genome.archetypeName : null,
      boss:
        bossEnt && bossG
          ? {
              title: bossG.macroTitle,
              spellCard: bossEnt.bossPhase === 2 ? bossG.spellCardP2 : bossG.spellCardP1,
              hp: Math.max(0, Math.round(bossEnt.hp)),
              maxHp: bossEnt.maxHp,
              phase: bossEnt.bossPhase,
              tier: bossG.bossTier,
            }
          : null,
      activeCards: this.activeCards.map((c) => ({ title: c.title, rarity: c.rarity })),
      ownedRelics: this.ownedRelics.map((r) => ({
        id: r.id,
        title: r.title,
        accentColor: r.accentColor,
      })),
      currentRoster: roster,
      selectedInspect,
      summaries: this.summaries,
      gaConfig: { ...this.gaConfig },
      onboarding: { ...this.onboarding },
      toastMessage: this.toastMessage,
      bonusAlphaActive: aliveEnemies.some((e) => e.isBonusAlpha),
      pillarStates: this.pillarStates.map((p) => ({
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        status: p.status,
      })),
      waveCards: this.waveCards,
      rerollCost: this.getRerollCost(),
      cardPicked: this.cardPicked,
      shrineUsed: this.shrineUsed,
      shrineResult: this.shrineResult,
      shrineEssenceCost: this.getShrineEssenceCost(),
      bossRelicChoices: this.bossRelicChoices,
      bossWarningText: this.bossWarningText,
      endSummary: this.endSummary,
      liveStats: {
        damage: Math.round(this.stats.damage),
        critChance: Math.round(Math.min(0.98, this.stats.critChance) * 100),
        critMultiplier: Number(this.stats.critMultiplier.toFixed(2)),
        fireRate: Number(this.stats.fireRate.toFixed(1)),
        extraVolatility: Math.round(this.gaConfig.extraVolatility * 100),
      },
    });
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.clearDynamicEntities();
    this.input.dispose();
    this.audio.dispose();
    this.sceneManager.dispose();
  }
}
