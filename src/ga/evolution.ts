import { SPECIES_META } from '../engine/constants.ts';
import type {
  GAConfig,
  GeneAverages,
  GeneVector,
  GenerationSummary,
  Genome,
  PlayerProfile,
  SpeciesId,
} from '../types.ts';
import {
  buildGenome,
  clamp,
  createRandomArchetypeGenes,
  PATTERN_LABELS_ID,
  PATTERN_TYPES,
} from './genome.ts';
import type { SeededRng } from './seededRng.ts';

const NUMERIC_GENES: Array<Exclude<keyof GeneVector, 'patternType'>> = [
  'bulletSpeed',
  'fireRate',
  'burstCount',
  'spreadAngle',
  'leadPrediction',
  'moveSpeed',
  'orbitRadius',
  'strafeBias',
  'dodgeReflex',
  'vitality',
];

export function computeGeneAverages(genomes: Genome[]): GeneAverages {
  if (genomes.length === 0) {
    return {
      bulletSpeed: 0.5,
      fireRate: 0.5,
      burstCount: 0.5,
      spreadAngle: 0.5,
      leadPrediction: 0.5,
      moveSpeed: 0.5,
      orbitRadius: 0.5,
      strafeBias: 0,
      dodgeReflex: 0.5,
      vitality: 0.5,
    };
  }
  const sums: GeneAverages = {
    bulletSpeed: 0,
    fireRate: 0,
    burstCount: 0,
    spreadAngle: 0,
    leadPrediction: 0,
    moveSpeed: 0,
    orbitRadius: 0,
    strafeBias: 0,
    dodgeReflex: 0,
    vitality: 0,
  };
  for (const g of genomes) {
    for (const k of NUMERIC_GENES) {
      sums[k] += g.genes[k];
    }
  }
  const n = genomes.length;
  for (const k of NUMERIC_GENES) {
    sums[k] = Number((sums[k] / n).toFixed(3));
  }
  return sums;
}

/** Normalized average pairwise Euclidean distance across numeric genes. */
export function computeDiversityIndex(genomes: Genome[]): number {
  if (genomes.length < 2) return 0;
  let totalDist = 0;
  let pairs = 0;
  const maxPossible = Math.sqrt(NUMERIC_GENES.length);
  for (let i = 0; i < genomes.length; i++) {
    for (let j = i + 1; j < genomes.length; j++) {
      let sq = 0;
      for (const k of NUMERIC_GENES) {
        const scale = k === 'strafeBias' ? 0.5 : 1.0;
        const diff = (genomes[i].genes[k] - genomes[j].genes[k]) * scale;
        sq += diff * diff;
      }
      totalDist += Math.sqrt(sq) / maxPossible;
      pairs += 1;
    }
  }
  return Number((totalDist / Math.max(1, pairs)).toFixed(3));
}

function tournamentSelect(population: Genome[], rng: SeededRng, k = 3): Genome {
  let best = rng.pick(population);
  for (let i = 1; i < k; i++) {
    const candidate = rng.pick(population);
    if (candidate.fitness > best.fitness) best = candidate;
  }
  return best;
}

/** BLX-alpha crossover with explicit player-habit selection bias nudge. */
function crossoverBLX(
  p1: GeneVector,
  p2: GeneVector,
  alpha: number,
  rng: SeededRng
): GeneVector {
  const child: GeneVector = {
    patternType: rng.chance(0.5) ? p1.patternType : p2.patternType,
    bulletSpeed: 0.5,
    fireRate: 0.5,
    burstCount: 0.5,
    spreadAngle: 0.5,
    leadPrediction: 0.5,
    moveSpeed: 0.5,
    orbitRadius: 0.5,
    strafeBias: 0,
    dodgeReflex: 0.5,
    vitality: 0.5,
  };
  for (const k of NUMERIC_GENES) {
    const a = p1[k];
    const b = p2[k];
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const span = hi - lo;
    child[k] = rng.range(lo - span * alpha, hi + span * alpha);
  }
  return child;
}

function mutateGenes(
  genes: GeneVector,
  mutationRate: number,
  profile: PlayerProfile,
  rng: SeededRng
): GeneVector {
  const out: GeneVector = { ...genes };

  // Pattern mutation biased subtly by observed player habit.
  if (rng.chance(mutationRate * 0.55)) {
    if (profile.pillarCoverRatio > 0.3 && rng.chance(0.55)) {
      out.patternType = rng.pick(['spiral', 'ring', 'cross']);
    } else if (profile.avgPlayerSpeed > 4.6 && rng.chance(0.5)) {
      out.patternType = rng.pick(['predictive', 'fan']);
    } else {
      out.patternType = rng.pick(PATTERN_TYPES);
    }
  }

  for (const k of NUMERIC_GENES) {
    if (rng.chance(mutationRate)) {
      const sigma = k === 'strafeBias' ? 0.38 : 0.17;
      out[k] += rng.gaussian(0, sigma);
    }
  }

  // Adaptive epigenetic nudge so 10-15 gen runs clearly react to player habits.
  const habitStrength = 0.08 + mutationRate * 0.25;
  if (profile.cwRatio > 0.6) out.strafeBias -= habitStrength * 0.9;
  else if (profile.cwRatio < 0.4) out.strafeBias += habitStrength * 0.9;

  if (profile.pillarCoverRatio > 0.28) {
    out.spreadAngle += habitStrength * 0.5;
    out.burstCount += habitStrength * 0.35;
    out.orbitRadius -= habitStrength * 0.35;
  }
  if (profile.avgPlayerSpeed > 4.5) {
    out.leadPrediction += habitStrength * 0.55;
  }
  if (profile.avgCombatRange > 8.5) {
    out.bulletSpeed += habitStrength * 0.4;
    out.moveSpeed += habitStrength * 0.35;
  }
  if (profile.focusRatio > 0.45) {
    out.dodgeReflex += habitStrength * 0.45;
  }

  return out;
}

function getDominantSpecies(genomes: Genome[]): SpeciesId {
  const counts: Record<SpeciesId, number> = { basilisk: 0, spider: 0, wasp: 0, wolf: 0 };
  for (const g of genomes) counts[g.species] += 1;
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as SpeciesId) ?? 'basilisk';
}

function buildInsights(
  prevAvg: GeneAverages,
  nextAvg: GeneAverages,
  profile: PlayerProfile,
  volatility: number,
  immigrantCount: number,
  nextGen: number,
  dominantSpecies: SpeciesId,
  topElite: Genome
): { counterInsights: string[]; companionAdaptationNote: string } {
  const insights: string[] = [];

  if (profile.cwRatio >= 0.62) {
    insights.push(
      `Gen ${nextGen}: Terdeteksi ${Math.round(profile.cwRatio * 100)}% putaran searah jarum jam → Kawah melahirkan pemotong arah berlawanan.`
    );
  } else if (profile.cwRatio <= 0.38) {
    insights.push(
      `Gen ${nextGen}: Terdeteksi ${Math.round((1 - profile.cwRatio) * 100)}% putaran lawan arah → monster mulai mencegat jalur kananmu.`
    );
  }

  if (profile.pillarCoverRatio >= 0.28) {
    insights.push(
      `Kamu sering berlindung dekat pilar (${Math.round(profile.pillarCoverRatio * 100)}%) → pola menyebar & spiral diperkuat untuk memojokkan.`
    );
  }

  const leadDelta = nextAvg.leadPrediction - prevAvg.leadPrediction;
  if (leadDelta > 0.04) {
    insights.push(
      `Akurasi prediktif naik +${Math.round(leadDelta * 100)}% membaca kecepatan gerakmu.`
    );
  }

  const speedDelta = nextAvg.moveSpeed - prevAvg.moveSpeed;
  if (speedDelta > 0.04) {
    insights.push(
      `Kecepatan kejar mutan naik +${Math.round(speedDelta * 100)}% mengecilkan jarak aman.`
    );
  }

  if (immigrantCount > 0) {
    insights.push(
      `Volatilitas Aether (${Math.round(volatility * 100)}%) memicu ${immigrantCount} mutan liar baru mencegah stagnasi.`
    );
  }

  if (insights.length < 2) {
    insights.push(
      `Garis dominan: ${SPECIES_META[dominantSpecies].name}. Alpha terkuat memakai pola ${PATTERN_LABELS_ID[topElite.genes.patternType]}.`
    );
  }

  // Companion adaptation note based on species that dealt highest damage.
  const damageEntries = (Object.entries(profile.damageBySpecies) as Array<[SpeciesId, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const topThreat = damageEntries[0][1] > 0 ? damageEntries[0][0] : dominantSpecies;
  const companionAdaptationNote = `Rekan AI kini memprioritaskan ${SPECIES_META[topThreat].name} (${SPECIES_META[topThreat].role.toLowerCase()}) sebagai ancaman utama.`;

  return { counterInsights: insights.slice(0, 4), companionAdaptationNote };
}

export interface EvolutionResult {
  nextPopulation: Genome[];
  summary: GenerationSummary;
}

/**
 * Evolves an evaluated generation into the next generation using:
 * Top-2 Elitism, Tournament Selection (k=3), BLX-alpha Crossover,
 * Adaptive Aether Volatility Mutation, Immigrant Injection, and Equivalent Exchange.
 */
export function evolveGeneration(
  evaluated: Genome[],
  profile: PlayerProfile,
  config: GAConfig,
  nextGeneration: number,
  targetPopulationSize: number,
  nextBudgetCap: number,
  waveDurationSec: number,
  isBossWave: boolean,
  rng: SeededRng
): EvolutionResult {
  const sorted = [...evaluated].sort((a, b) => b.fitness - a.fitness);
  const fitnesses = sorted.map((g) => g.fitness);
  const maxFitness = fitnesses[0] ?? 0;
  const minFitness = fitnesses[fitnesses.length - 1] ?? 0;
  const avgFitness =
    fitnesses.length > 0 ? fitnesses.reduce((a, b) => a + b, 0) / fitnesses.length : 0;

  const diversityIndex = computeDiversityIndex(sorted);
  const prevAvg = computeGeneAverages(sorted);

  // Adaptive Aether Volatility raises mutation when diversity drops or player clears too fast.
  let volatility = config.baseMutationRate + config.extraVolatility;
  const lowDiversity = diversityIndex < 0.18;
  const clearedFast = waveDurationSec > 0 && waveDurationSec < 12;
  if (lowDiversity) volatility += 0.14;
  if (clearedFast) volatility += 0.08;
  volatility = clamp(volatility, 0.08, 0.65);

  const immigrantCount = lowDiversity ? 2 : sorted.length >= 6 && rng.chance(0.55) ? 1 : 0;
  const eliteCount = Math.min(2, sorted.length);
  const nextPopulation: Genome[] = [];

  // 1) Top-2 Elitism preserved (re-budgeted cleanly under next wave's cap).
  for (let i = 0; i < eliteCount; i++) {
    const parent = sorted[i];
    const id = `G${nextGeneration}-#${String(nextPopulation.length + 1).padStart(2, '0')}`;
    nextPopulation.push(
      buildGenome(id, nextGeneration, { ...parent.genes }, nextBudgetCap, {
        isElite: true,
        parentIds: [parent.id, parent.id],
      })
    );
  }

  // 2) Immigrant wild mutants to fight premature convergence in small waves.
  const allSpecies: SpeciesId[] = ['basilisk', 'spider', 'wasp', 'wolf'];
  const effectiveImmigrants = Math.min(immigrantCount, Math.max(0, targetPopulationSize - eliteCount));
  for (let i = 0; i < effectiveImmigrants; i++) {
    const sp = rng.pick(allSpecies);
    const id = `G${nextGeneration}-#${String(nextPopulation.length + 1).padStart(2, '0')}`;
    nextPopulation.push(
      buildGenome(id, nextGeneration, createRandomArchetypeGenes(sp, rng), nextBudgetCap, {
        isImmigrant: true,
        parentIds: null,
      })
    );
  }

  // 3) Fill remainder with Tournament Selection + BLX-alpha Crossover + Adaptive Mutation.
  while (nextPopulation.length < targetPopulationSize) {
    const p1 = tournamentSelect(sorted, rng, 3);
    const p2 = tournamentSelect(sorted, rng, 3);
    const crossed = crossoverBLX(p1.genes, p2.genes, 0.35, rng);
    const mutated = mutateGenes(crossed, volatility, profile, rng);
    const id = `G${nextGeneration}-#${String(nextPopulation.length + 1).padStart(2, '0')}`;
    nextPopulation.push(
      buildGenome(id, nextGeneration, mutated, nextBudgetCap, {
        parentIds: [p1.id, p2.id],
      })
    );
  }

  const nextAvg = computeGeneAverages(nextPopulation);
  const dominantSpecies = getDominantSpecies(nextPopulation);
  const { counterInsights, companionAdaptationNote } = buildInsights(
    prevAvg,
    nextAvg,
    profile,
    volatility,
    effectiveImmigrants,
    nextGeneration,
    dominantSpecies,
    sorted[0]
  );

  const summary: GenerationSummary = {
    generation: evaluated[0]?.generation ?? Math.max(1, nextGeneration - 1),
    populationSize: sorted.length,
    maxFitness: Number(maxFitness.toFixed(1)),
    avgFitness: Number(avgFitness.toFixed(1)),
    minFitness: Number(minFitness.toFixed(1)),
    diversityIndex,
    volatilityApplied: Number(volatility.toFixed(3)),
    immigrantCount: effectiveImmigrants,
    budgetCap: Number(nextBudgetCap.toFixed(2)),
    waveDurationSec: Number(waveDurationSec.toFixed(1)),
    avgGenes: prevAvg,
    dominantSpecies,
    topElites: sorted.slice(0, 3),
    counterInsights,
    companionAdaptationNote,
    profileSnapshot: profile,
    isBossWave,
  };

  return { nextPopulation, summary };
}
