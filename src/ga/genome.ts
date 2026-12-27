import { SPECIES_META } from '../engine/constants.ts';
import type {
  BossGenome,
  GeneVector,
  Genome,
  PatternType,
  PlayerProfile,
  SpeciesId,
} from '../types.ts';
import type { SeededRng } from './seededRng.ts';

export const PATTERN_TYPES: readonly PatternType[] = [
  'aimed',
  'predictive',
  'spiral',
  'fan',
  'ring',
  'cross',
];

export const PATTERN_COST: Record<PatternType, number> = {
  aimed: 0.35,
  predictive: 0.55,
  fan: 0.5,
  spiral: 0.62,
  ring: 0.6,
  cross: 0.65,
};

export const PATTERN_LABELS_ID: Record<PatternType, string> = {
  aimed: 'Bidik Langsung',
  predictive: 'Prediktif',
  spiral: 'Spiral Rune',
  fan: 'Kipas Racun',
  ring: 'Cincin Kutukan',
  cross: 'Silang Aether',
};

const GENE_WEIGHTS: Record<Exclude<keyof GeneVector, 'patternType' | 'strafeBias'>, number> = {
  bulletSpeed: 0.9,
  fireRate: 1.05,
  burstCount: 0.9,
  spreadAngle: 0.35,
  leadPrediction: 0.85,
  moveSpeed: 0.8,
  orbitRadius: 0.25,
  dodgeReflex: 0.75,
  vitality: 1.05,
};

export const MIN_GENE = 0.08;
export const MAX_GENE = 1.0;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clampGenes(raw: GeneVector): GeneVector {
  return {
    patternType: PATTERN_TYPES.includes(raw.patternType) ? raw.patternType : 'aimed',
    bulletSpeed: clamp(raw.bulletSpeed, MIN_GENE, MAX_GENE),
    fireRate: clamp(raw.fireRate, MIN_GENE, MAX_GENE),
    burstCount: clamp(raw.burstCount, MIN_GENE, MAX_GENE),
    spreadAngle: clamp(raw.spreadAngle, MIN_GENE, MAX_GENE),
    leadPrediction: clamp(raw.leadPrediction, MIN_GENE, MAX_GENE),
    moveSpeed: clamp(raw.moveSpeed, MIN_GENE, MAX_GENE),
    orbitRadius: clamp(raw.orbitRadius, MIN_GENE, MAX_GENE),
    strafeBias: clamp(raw.strafeBias, -1, 1),
    dodgeReflex: clamp(raw.dodgeReflex, MIN_GENE, MAX_GENE),
    vitality: clamp(raw.vitality, MIN_GENE, MAX_GENE),
  };
}

/** Computes Prima Materia energy cost of a chromosome. */
export function computeEnergyCost(genes: GeneVector): number {
  const numericCost =
    genes.bulletSpeed * GENE_WEIGHTS.bulletSpeed +
    genes.fireRate * GENE_WEIGHTS.fireRate +
    genes.burstCount * GENE_WEIGHTS.burstCount +
    genes.spreadAngle * GENE_WEIGHTS.spreadAngle +
    genes.leadPrediction * GENE_WEIGHTS.leadPrediction +
    genes.moveSpeed * GENE_WEIGHTS.moveSpeed +
    genes.orbitRadius * GENE_WEIGHTS.orbitRadius +
    genes.dodgeReflex * GENE_WEIGHTS.dodgeReflex +
    genes.vitality * GENE_WEIGHTS.vitality;
  return PATTERN_COST[genes.patternType] + numericCost;
}

/**
 * Hukum Pertukaran Setara (Equivalent Exchange):
 * Normalizes genes proportionally if energy cost exceeds budgetCap,
 * forcing genuine tactical specialization instead of maxing every stat.
 */
export function enforceEquivalentExchange(raw: GeneVector, budgetCap: number): GeneVector {
  const genes = clampGenes(raw);
  const patternBase = PATTERN_COST[genes.patternType];
  const targetNumericBudget = Math.max(1.2, budgetCap - patternBase);

  const numericKeys: Array<Exclude<keyof GeneVector, 'patternType' | 'strafeBias'>> = [
    'bulletSpeed',
    'fireRate',
    'burstCount',
    'spreadAngle',
    'leadPrediction',
    'moveSpeed',
    'orbitRadius',
    'dodgeReflex',
    'vitality',
  ];

  // Iteratively scale surplus above MIN_GENE so cost never exceeds budgetCap.
  for (let iter = 0; iter < 5; iter++) {
    let currentNumeric = 0;
    let minCost = 0;
    for (const k of numericKeys) {
      currentNumeric += genes[k] * GENE_WEIGHTS[k];
      minCost += MIN_GENE * GENE_WEIGHTS[k];
    }
    if (currentNumeric <= targetNumericBudget + 1e-6) break;

    const availableExcess = Math.max(1e-6, currentNumeric - minCost);
    const allowedExcess = Math.max(0, targetNumericBudget - minCost);
    const ratio = clamp(allowedExcess / availableExcess, 0, 1);

    for (const k of numericKeys) {
      genes[k] = clamp(MIN_GENE + (genes[k] - MIN_GENE) * ratio, MIN_GENE, MAX_GENE);
    }
  }

  return genes;
}

function blendColor(baseHex: number, accentHex: number, t: number): number {
  const r1 = (baseHex >> 16) & 0xff;
  const g1 = (baseHex >> 8) & 0xff;
  const b1 = baseHex & 0xff;
  const r2 = (accentHex >> 16) & 0xff;
  const g2 = (accentHex >> 8) & 0xff;
  const b2 = accentHex & 0xff;
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return (r << 16) | (g << 8) | b;
}

/**
 * Phenotype mapping: dominant genes determine visual species, Indonesian title,
 * emissive mutation tint, and body scale multiplier.
 */
export function classifyGenome(genes: GeneVector): {
  species: SpeciesId;
  archetypeName: string;
  emissiveColor: number;
  scaleMultiplier: number;
} {
  const sniperScore =
    genes.leadPrediction * 1.15 +
    genes.bulletSpeed * 0.75 +
    genes.orbitRadius * 0.5 +
    (genes.patternType === 'predictive' || genes.patternType === 'aimed' ? 0.55 : 0);

  const zonerScore =
    genes.burstCount * 0.9 +
    genes.spreadAngle * 0.95 +
    genes.fireRate * 0.45 +
    (genes.patternType === 'spiral' || genes.patternType === 'ring' || genes.patternType === 'cross'
      ? 0.6
      : 0);

  const flankerScore =
    genes.moveSpeed * 1.15 +
    genes.dodgeReflex * 0.85 +
    Math.abs(genes.strafeBias) * 0.5 +
    (genes.patternType === 'fan' ? 0.35 : 0) -
    genes.vitality * 0.25;

  const tankScore =
    genes.vitality * 1.45 + (1 - genes.orbitRadius) * 0.55 + (1 - genes.moveSpeed) * 0.25;

  const candidates: Array<{ id: SpeciesId; score: number }> = [
    { id: 'basilisk', score: sniperScore },
    { id: 'spider', score: zonerScore },
    { id: 'wasp', score: flankerScore },
    { id: 'wolf', score: tankScore },
  ];
  candidates.sort((a, b) => b.score - a.score);
  const species = candidates[0].id;

  const base = SPECIES_META[species];
  const mutAccent = genes.leadPrediction > 0.68 ? 0x00f5ff : genes.fireRate > 0.7 ? 0xff2a6d : 0xffe066;
  const emissiveColor = blendColor(base.baseColor, mutAccent, 0.28);
  const scaleMultiplier = clamp(0.88 + genes.vitality * 0.38, 0.88, 1.28);

  let prefix = '';
  if (genes.leadPrediction > 0.72) prefix = 'Pengintai ';
  else if (genes.fireRate > 0.72) prefix = 'Murka ';
  else if (genes.vitality > 0.72) prefix = 'Baja ';
  else if (genes.moveSpeed > 0.74) prefix = 'Kilas ';
  else if (genes.dodgeReflex > 0.72) prefix = 'Bayang ';

  return {
    species,
    archetypeName: `${prefix}${base.name}`,
    emissiveColor,
    scaleMultiplier,
  };
}

export function buildGenome(
  id: string,
  generation: number,
  rawGenes: GeneVector,
  budgetCap: number,
  options?: {
    isElite?: boolean;
    isImmigrant?: boolean;
    parentIds?: [string, string] | null;
  }
): Genome {
  const genes = enforceEquivalentExchange(rawGenes, budgetCap);
  const phenotype = classifyGenome(genes);
  return {
    id,
    generation,
    genes,
    energyCost: Number(computeEnergyCost(genes).toFixed(3)),
    budgetCap: Number(budgetCap.toFixed(3)),
    species: phenotype.species,
    archetypeName: phenotype.archetypeName,
    emissiveColor: phenotype.emissiveColor,
    scaleMultiplier: phenotype.scaleMultiplier,
    isElite: options?.isElite ?? false,
    isImmigrant: options?.isImmigrant ?? false,
    parentIds: options?.parentIds ?? null,
    fitness: 0,
  };
}

/** Generates a random specialist seed genome targeting a given species archetype. */
export function createRandomArchetypeGenes(species: SpeciesId, rng: SeededRng): GeneVector {
  switch (species) {
    case 'basilisk':
      return {
        patternType: rng.chance(0.6) ? 'predictive' : 'aimed',
        bulletSpeed: rng.range(0.55, 0.88),
        fireRate: rng.range(0.32, 0.56),
        burstCount: rng.range(0.18, 0.42),
        spreadAngle: rng.range(0.12, 0.34),
        leadPrediction: rng.range(0.58, 0.92),
        moveSpeed: rng.range(0.28, 0.52),
        orbitRadius: rng.range(0.64, 0.92),
        strafeBias: rng.chance(0.5) ? rng.range(0.2, 0.8) : rng.range(-0.8, -0.2),
        dodgeReflex: rng.range(0.25, 0.55),
        vitality: rng.range(0.28, 0.52),
      };
    case 'spider':
      return {
        patternType: rng.pick(['spiral', 'ring', 'cross']),
        bulletSpeed: rng.range(0.26, 0.52),
        fireRate: rng.range(0.45, 0.72),
        burstCount: rng.range(0.58, 0.9),
        spreadAngle: rng.range(0.62, 0.95),
        leadPrediction: rng.range(0.16, 0.42),
        moveSpeed: rng.range(0.22, 0.44),
        orbitRadius: rng.range(0.45, 0.72),
        strafeBias: rng.range(-0.55, 0.55),
        dodgeReflex: rng.range(0.2, 0.48),
        vitality: rng.range(0.4, 0.68),
      };
    case 'wasp':
      return {
        patternType: rng.pick(['fan', 'aimed', 'predictive']),
        bulletSpeed: rng.range(0.44, 0.72),
        fireRate: rng.range(0.52, 0.82),
        burstCount: rng.range(0.3, 0.58),
        spreadAngle: rng.range(0.32, 0.62),
        leadPrediction: rng.range(0.34, 0.64),
        moveSpeed: rng.range(0.68, 0.96),
        orbitRadius: rng.range(0.32, 0.58),
        strafeBias: rng.chance(0.5) ? rng.range(0.45, 0.95) : rng.range(-0.95, -0.45),
        dodgeReflex: rng.range(0.55, 0.9),
        vitality: rng.range(0.18, 0.4),
      };
    case 'wolf':
      return {
        patternType: rng.pick(['fan', 'ring', 'aimed']),
        bulletSpeed: rng.range(0.32, 0.58),
        fireRate: rng.range(0.35, 0.6),
        burstCount: rng.range(0.34, 0.62),
        spreadAngle: rng.range(0.38, 0.7),
        leadPrediction: rng.range(0.28, 0.58),
        moveSpeed: rng.range(0.42, 0.68),
        orbitRadius: rng.range(0.14, 0.36),
        strafeBias: rng.range(-0.6, 0.6),
        dodgeReflex: rng.range(0.22, 0.48),
        vitality: rng.range(0.65, 0.96),
      };
  }
}

export function createInitialPopulation(count: number, budgetCap: number, rng: SeededRng): Genome[] {
  const speciesOrder: SpeciesId[] = ['basilisk', 'spider', 'wasp', 'wolf'];
  const list: Genome[] = [];
  for (let i = 0; i < count; i++) {
    const sp = speciesOrder[i % speciesOrder.length];
    const id = `G1-#${String(i + 1).padStart(2, '0')}`;
    list.push(buildGenome(id, 1, createRandomArchetypeGenes(sp, rng), budgetCap));
  }
  return list;
}

/** Synthesizes the Magnum Opus Evolving Boss from Top Elites + Player Habit Profile. */
export function synthesizeBossGenome(
  elites: Genome[],
  profile: PlayerProfile,
  generation: number,
  budgetCap: number,
  rng: SeededRng
): BossGenome {
  const tier: 1 | 2 = generation === 3 ? 1 : 2;
  const pool = elites.length > 0 ? elites.slice(0, 3) : createInitialPopulation(3, budgetCap, rng);
  const bossBudget = budgetCap * (tier === 1 ? 1.18 : 1.28);

  const avg = (fn: (g: GeneVector) => number): number =>
    pool.reduce((acc, item) => acc + fn(item.genes), 0) / pool.length;

  // Counter player's preferred circular strafe direction.
  const counterStrafe = profile.cwRatio >= 0.5 ? -0.75 : 0.75;
  const coverBusterBoost = profile.pillarCoverRatio > 0.25 ? 0.2 : 0;
  const leadCounterBoost = profile.avgPlayerSpeed > 4.2 ? 0.16 : 0;

  const primaryPattern = pool[0]?.genes.patternType ?? 'spiral';
  const secondaryPattern: PatternType =
    pool[1]?.genes.patternType && pool[1].genes.patternType !== primaryPattern
      ? pool[1].genes.patternType
      : profile.pillarCoverRatio > 0.28
        ? 'spiral'
        : 'fan';
  const counterPattern: PatternType =
    profile.pillarCoverRatio > 0.3
      ? 'cross'
      : profile.avgCombatRange > 8.5
        ? 'predictive'
        : 'ring';

  const raw: GeneVector = {
    patternType: primaryPattern,
    bulletSpeed: clamp(avg((g) => g.bulletSpeed) + 0.08, 0.35, 0.88),
    fireRate: clamp(avg((g) => g.fireRate) + 0.1 + coverBusterBoost * 0.4, 0.45, 0.92),
    burstCount: clamp(avg((g) => g.burstCount) + 0.18, 0.5, 0.96),
    spreadAngle: clamp(avg((g) => g.spreadAngle) + 0.1 + coverBusterBoost * 0.5, 0.4, 0.96),
    leadPrediction: clamp(avg((g) => g.leadPrediction) + leadCounterBoost + 0.1, 0.38, 0.95),
    moveSpeed: clamp(avg((g) => g.moveSpeed) + 0.05, 0.3, 0.72),
    orbitRadius: clamp(profile.avgCombatRange / 14, 0.32, 0.72),
    strafeBias: counterStrafe,
    dodgeReflex: clamp(avg((g) => g.dodgeReflex) + 0.06, 0.25, 0.7),
    vitality: clamp(avg((g) => g.vitality) + 0.28, 0.72, 1.0),
  };

  const base = buildGenome(`G${generation}-BOSS`, generation, raw, bossBudget, {
    isElite: true,
    parentIds: [pool[0]?.id ?? 'G1-#01', pool[1]?.id ?? pool[0]?.id ?? 'G1-#02'],
  });

  // Macro-evolution title inspired by Warning Forever.
  let traitTitle = 'Pengintai';
  if (raw.burstCount > 0.76 && raw.spreadAngle > 0.7) traitTitle = 'Penjaring';
  else if (raw.leadPrediction > 0.72) traitTitle = 'Prediktif';
  else if (profile.pillarCoverRatio > 0.3) traitTitle = 'Penghancur Pilar';
  else if (raw.moveSpeed > 0.58) traitTitle = 'Pemburu';

  const roman = tier === 1 ? 'I' : generation === 6 ? 'II' : `${Math.floor(generation / 3)}`;
  const creatureName = tier === 1 ? 'Arch-Lich Kawah' : 'Titan Ouroboros';
  const macroTitle = `MAGNUM OPUS ${roman}: ${creatureName} ${traitTitle}`;

  return {
    ...base,
    archetypeName: macroTitle,
    emissiveColor: tier === 1 ? 0xd04bff : 0xffaa22,
    scaleMultiplier: 1.0,
    bossTier: tier,
    modelKey: tier === 1 ? 'boss_chimera' : 'boss_behemoth',
    macroTitle,
    spellCardP1: `SEGEL PERTAMA: ${PATTERN_LABELS_ID[primaryPattern].toUpperCase()} & ${PATTERN_LABELS_ID[secondaryPattern].toUpperCase()}`,
    spellCardP2:
      tier === 1
        ? `MUTASI PUNCAK: ${PATTERN_LABELS_ID[counterPattern].toUpperCase()} PEMBURU`
        : `OUROBOROS TERBANGUN: BADAI ${PATTERN_LABELS_ID[counterPattern].toUpperCase()}`,
    secondaryPattern,
    counterPattern,
    slamCadence: rng.range(7.0, 9.0) * (tier === 1 ? 1.0 : 0.85),
  };
}
