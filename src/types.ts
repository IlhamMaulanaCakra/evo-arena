export type HeroId = 'knight' | 'witch';
export type DifficultyId = 'normal' | 'expert';
export type CompanionStance = 'adaptive' | 'protect' | 'hunt';
export type SpeciesId = 'basilisk' | 'spider' | 'wasp' | 'wolf';
export type PatternType = 'aimed' | 'predictive' | 'spiral' | 'fan' | 'ring' | 'cross';

export type ModelKey =
  | 'knight'
  | 'witch'
  | 'basilisk'
  | 'spider'
  | 'wasp'
  | 'wolf'
  | 'boss_chimera'
  | 'boss_behemoth'
  | 'column'
  | 'column_broken'
  | 'candelabrum'
  | 'book'
  | 'chest_gold'
  | 'wall_arched'
  | 'banner_red'
  | 'weapon_crossbow'
  | 'weapon_staff'
  | 'weapon_blade'
  | 'weapon_axe'
  | 'weapon_shield';

export type GamePhase =
  | 'title'
  | 'playing'
  | 'boss_warning'
  | 'evolution'
  | 'relic_draft'
  | 'paused'
  | 'victory'
  | 'gameover';

export interface GeneVector {
  patternType: PatternType;
  bulletSpeed: number;     // 0.08..1.0
  fireRate: number;        // 0.08..1.0
  burstCount: number;      // 0.08..1.0
  spreadAngle: number;     // 0.08..1.0
  leadPrediction: number;  // 0.08..1.0
  moveSpeed: number;       // 0.08..1.0
  orbitRadius: number;     // 0.08..1.0
  strafeBias: number;      // -1.0..1.0 (CW vs CCW)
  dodgeReflex: number;     // 0.08..1.0
  vitality: number;        // 0.08..1.0
}

export interface Genome {
  id: string;
  generation: number;
  genes: GeneVector;
  energyCost: number;
  budgetCap: number;
  species: SpeciesId;
  archetypeName: string;
  emissiveColor: number;
  scaleMultiplier: number;
  isElite: boolean;
  isImmigrant: boolean;
  parentIds: [string, string] | null;
  fitness: number;
  lastMetrics?: CombatMetrics;
}

export interface BossGenome extends Genome {
  bossTier: 1 | 2;
  modelKey: 'boss_chimera' | 'boss_behemoth';
  macroTitle: string;
  spellCardP1: string;
  spellCardP2: string;
  secondaryPattern: PatternType;
  counterPattern: PatternType;
  slamCadence: number;
}

export interface CombatMetrics {
  damageDealt: number;
  grazeCaused: number;
  effectivePressureTime: number;
  dodgeCount: number;
  coverFlushBonus: number;
  passiveHidePenalty: number;
  survivalTime: number;
  playerDamageTakenFromThis: number;
}

export interface PlayerProfile {
  cwRatio: number;             // 0..1 tendency to circle clockwise
  avgCombatRange: number;      // distance in world units
  pillarCoverRatio: number;    // 0..1 fraction of time near cover pillars
  focusRatio: number;          // 0..1 fraction of time holding Focus
  dashRate: number;            // dashes per 10 seconds
  edgeRatio: number;           // 0..1 fraction of time near arena rim
  avgPlayerSpeed: number;      // units per second
  damageBySpecies: Record<SpeciesId, number>;
  sampleCount: number;
}

export interface GeneAverages {
  bulletSpeed: number;
  fireRate: number;
  burstCount: number;
  spreadAngle: number;
  leadPrediction: number;
  moveSpeed: number;
  orbitRadius: number;
  strafeBias: number;
  dodgeReflex: number;
  vitality: number;
}

export interface GenerationSummary {
  generation: number;
  populationSize: number;
  maxFitness: number;
  avgFitness: number;
  minFitness: number;
  diversityIndex: number;
  volatilityApplied: number;
  immigrantCount: number;
  budgetCap: number;
  waveDurationSec: number;
  avgGenes: GeneAverages;
  dominantSpecies: SpeciesId;
  topElites: Genome[];
  counterInsights: string[];
  companionAdaptationNote: string;
  profileSnapshot: PlayerProfile;
  isBossWave: boolean;
}

export interface GAConfig {
  baseMutationRate: number;    // 0.08..0.45
  populationScale: number;     // 0.7..1.4
  extraVolatility: number;     // from cursed cards / shrine
  difficulty: DifficultyId;
}

export type CardRarity = 'common' | 'rare' | 'mythic' | 'cursed';

export interface PlayerStats {
  maxHp: number;
  damage: number;
  fireRate: number;
  moveSpeed: number;
  focusSpeed: number;
  bulletSpeed: number;
  critChance: number;
  critMultiplier: number;
  grazeRadiusMult: number;
  dashCooldown: number;
  dashDistance: number;
  hitboxRadius: number;
  bombChargeMult: number;
  maxBombs: number;
  essenceMult: number;
  scoreMult: number;
  focusDamageMult: number;
  companionStaminaMult: number;
  companionDamageMult: number;
  extraVolatility: number;
  rngLuck: number;
  // Special flags from cursed cards & relics
  aetherDice: boolean;
  unstableFocus: boolean;
  grazeCritBoost: boolean;
  homingEveryThird: boolean;
  grazeDetonate: boolean;
  dashMirrorVolley: boolean;
  corrosionDot: boolean;
  focusOverclock: boolean;
  ricochetSigil: boolean;
  catalystBomb: boolean;
  pillarBastion: boolean;
}

export interface UpgradeCard {
  id: string;
  title: string;
  rarity: CardRarity;
  prosText: string;
  consText?: string;
  lore: string;
  apply: (stats: PlayerStats, state: { hp: number; maxHpDelta: number; bombs: number }) => void;
}

export interface RelicDef {
  id: string;
  title: string;
  shortDesc: string;
  effectText: string;
  lore: string;
  accentColor: string;
  apply: (stats: PlayerStats) => { heal?: number; addBomb?: number };
}

export type ShrineOutcomeType = 'jackpot' | 'mixed' | 'wrath';

export interface ShrineResult {
  outcome: ShrineOutcomeType;
  betType: 'essence' | 'heart';
  title: string;
  description: string;
  bonusCrit?: number;
  bonusDamageMult?: number;
  grantMythicCard?: UpgradeCard;
  fullBomb?: boolean;
  spawnBonusAlpha?: boolean;
  tempVolatility?: number;
  heal?: number;
  essenceGain?: number;
}

export interface DamageCalcContext {
  isFocused: boolean;
  isTandemMarked: boolean;
  comboMult: number;
  recentGrazeBoost: boolean;
}

export interface DamageCalcResult {
  amount: number;
  tier: 'normal' | 'crit' | 'overcrit' | 'jackpot';
  diceRoll?: 'low' | 'mid' | 'jackpot';
}

export interface PillarState {
  id: number;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  status: 'intact' | 'cracked' | 'broken';
}

export interface DamagePopup {
  id: number;
  x: number;
  y: number;
  z: number;
  amount: number;
  label?: string;
  kind: 'normal' | 'crit' | 'overcrit' | 'dot' | 'graze' | 'tandem' | 'heal' | 'chest';
  age: number;
  duration: number;
  vx: number;
  vy: number;
}

export interface EnemyInspectView {
  genome: Genome;
  isBoss: boolean;
  hp: number;
  maxHp: number;
  isTandemMarked: boolean;
}

export interface RunRecord {
  date: string;
  hero: HeroId;
  difficulty: DifficultyId;
  victory: boolean;
  maxGeneration: number;
  score: number;
  maxCombo: number;
  kills: number;
  grazes: number;
  killerSpecies?: string;
}

export interface WorldHpBarView {
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  isElite: boolean;
  isBonusAlpha: boolean;
  isTandem: boolean;
  isLocked: boolean;
  windupProgress: number; // 0..1
  traits: string;
}

export interface UISnapshot {
  phase: GamePhase;
  hero: HeroId;
  companionHero: HeroId;
  difficulty: DifficultyId;
  endlessMode: boolean;
  generation: number;
  maxCampaignGen: number;
  isBossWave: boolean;
  hp: number;
  maxHp: number;
  bombs: number;
  maxBombs: number;
  bombCharge: number; // 0..1
  grazeCount: number;
  comboMult: number;
  comboLabel: string;
  comboTimer: number; // 0..1
  essence: number;
  score: number;
  bestScore: number;
  kills: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  waveSubIndex?: number;
  autoFire: boolean;
  autoAim: boolean;
  autoAimTargetName: string | null;
  muted: boolean;
  bgmEnabled: boolean;
  dashCooldownRatio: number; // 0 ready, 1 cooling
  companionStance: CompanionStance;
  companionEffectiveStance: string;
  companionStamina: number; // 0..1
  companionRecovering: boolean;
  companionRecoverySec: number;
  tandemTargetName: string | null;
  boss: {
    title: string;
    spellCard: string;
    hp: number;
    maxHp: number;
    phase: 1 | 2;
    tier: 1 | 2;
  } | null;
  activeCards: { title: string; rarity: CardRarity }[];
  ownedRelics: { id: string; title: string; accentColor: string }[];
  currentRoster: EnemyInspectView[];
  selectedInspect: EnemyInspectView | null;
  summaries: GenerationSummary[];
  gaConfig: GAConfig;
  onboarding: {
    moved: boolean;
    focused: boolean;
    dashed: boolean;
    grazed: boolean;
  };
  toastMessage: string | null;
  bonusAlphaActive: boolean;
  pillarStates: { hp: number; maxHp: number; status: PillarState['status'] }[];
  // Intermission & endgame payloads
  waveCards: UpgradeCard[];
  rerollCost: number;
  cardPicked: boolean;
  shrineUsed: boolean;
  shrineResult: ShrineResult | null;
  shrineEssenceCost: number;
  bossRelicChoices: RelicDef[];
  bossWarningText: { title: string; spell: string; tier: 1 | 2 } | null;
  endSummary: {
    victory: boolean;
    killerSpecies: string;
    runTimeSec: number;
    maxCombo: number;
    damageDealtTotal: number;
    bestFitGen: number;
    isNewRecord: boolean;
    history: RunRecord[];
  } | null;
  liveStats: {
    damage: number;
    critChance: number;
    critMultiplier: number;
    fireRate: number;
    extraVolatility: number;
  };
}
