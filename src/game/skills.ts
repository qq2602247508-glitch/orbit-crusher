import type { SaveState } from './state';

export interface SkillDef {
  id: string;
  name: string;
  icon: string;
  x: number; // logical 920x620 constellation space
  y: number;
  maxLevel: number;
  baseCost: number;
  costGrowth: number;
  requires?: string;
  describe: (level: number) => string;
}

export const SKILLS: SkillDef[] = [
  {
    id: 'beam_power',
    name: 'Plasma Core',
    icon: '⚡',
    x: 460,
    y: 310,
    maxLevel: 10,
    baseCost: 10,
    costGrowth: 1.72,
    describe: (lvl) => `Beam damage +48% per level (Current: ${Math.round((1 + lvl * 0.48) * 100)}%).`,
  },
  {
    id: 'cutter_radius',
    name: 'Orbit Reach',
    icon: '🎯',
    x: 310,
    y: 250,
    maxLevel: 8,
    baseCost: 16,
    costGrowth: 1.78,
    requires: 'beam_power',
    describe: (lvl) => `Expands cutter lock-on ring and shard magnet pull (+${lvl * 14}px).`,
  },
  {
    id: 'multi_beam',
    name: 'Multi-Lock',
    icon: '🔱',
    x: 610,
    y: 250,
    maxLevel: 5,
    baseCost: 30,
    costGrowth: 2.35,
    requires: 'beam_power',
    describe: (lvl) => `Lock onto ${1 + lvl} crystals simultaneously with parallel plasma beams.`,
  },
  {
    id: 'shard_value',
    name: 'Crystal Yield',
    icon: '💎',
    x: 460,
    y: 435,
    maxLevel: 10,
    baseCost: 20,
    costGrowth: 1.82,
    requires: 'beam_power',
    describe: (lvl) => `+50% shard value per level (Current: ${Math.round((1 + lvl * 0.5) * 100)}%) & higher Gold crystal chance.`,
  },
  {
    id: 'run_timer',
    name: 'Reactor Time',
    icon: '⏳',
    x: 460,
    y: 185,
    maxLevel: 6,
    baseCost: 26,
    costGrowth: 1.95,
    requires: 'beam_power',
    describe: (lvl) => `Extends each run by +3.5 seconds (Current: ${(20 + lvl * 3.5).toFixed(1)}s).`,
  },
  {
    id: 'nova_shatter',
    name: 'Nova Shatter',
    icon: '💥',
    x: 165,
    y: 195,
    maxLevel: 6,
    baseCost: 75,
    costGrowth: 2.05,
    requires: 'cutter_radius',
    describe: (lvl) =>
      lvl === 0
        ? 'Shattered crystals detonate in a glowing shockwave dealing splash damage.'
        : `Shockwave blast deals ${Math.round((0.4 + lvl * 0.35) * 100)}% beam DPS in a ${68 + lvl * 16}px radius.`,
  },
  {
    id: 'gravity_well',
    name: 'Gravity Pulse',
    icon: '🌀',
    x: 165,
    y: 350,
    maxLevel: 5,
    baseCost: 95,
    costGrowth: 2.1,
    requires: 'cutter_radius',
    describe: (lvl) =>
      lvl === 0
        ? 'Periodically pulls surrounding crystals right into your orbital ring.'
        : `Gravity wave fires every ${Math.max(1.8, 5.2 - lvl * 0.65).toFixed(1)}s, clustering nearby crystals.`,
  },
  {
    id: 'chain_arc',
    name: 'Chain Arc',
    icon: '🌩️',
    x: 755,
    y: 195,
    maxLevel: 5,
    baseCost: 85,
    costGrowth: 2.15,
    requires: 'multi_beam',
    describe: (lvl) =>
      lvl === 0
        ? 'Plasma beams arc lightning to adjacent crystals for rapid chain clears.'
        : `Lightning arcs to ${lvl} extra nearby crystal${lvl > 1 ? 's' : ''} for ${Math.round((0.35 + lvl * 0.12) * 100)}% damage.`,
  },
  {
    id: 'crit_lens',
    name: 'Crit Prism',
    icon: '✨',
    x: 755,
    y: 350,
    maxLevel: 6,
    baseCost: 90,
    costGrowth: 2.0,
    requires: 'multi_beam',
    describe: (lvl) =>
      lvl === 0
        ? 'Unlocks high-impact golden Critical Strikes.'
        : `${lvl * 10}% crit chance dealing ${(2.2 + lvl * 0.45).toFixed(1)}x damage.`,
  },
  {
    id: 'spawn_surge',
    name: 'Density Surge',
    icon: '🌌',
    x: 300,
    y: 505,
    maxLevel: 6,
    baseCost: 55,
    costGrowth: 1.9,
    requires: 'shard_value',
    describe: (lvl) => `Increases arena crystal density (+${lvl * 6} max crystals) and faster respawns.`,
  },
  {
    id: 'auto_drones',
    name: 'Orbit Drones',
    icon: '🛰️',
    x: 620,
    y: 505,
    maxLevel: 5,
    baseCost: 135,
    costGrowth: 2.25,
    requires: 'shard_value',
    describe: (lvl) =>
      lvl === 0
        ? 'Deploys autonomous laser drones that orbit and vaporize crystals.'
        : `${lvl} autonomous orbit drone${lvl > 1 ? 's' : ''} zapping crystals automatically.`,
  },
  {
    id: 'boss_beacon',
    name: 'Megalith Core',
    icon: '👑',
    x: 460,
    y: 72,
    maxLevel: 4,
    baseCost: 180,
    costGrowth: 2.4,
    requires: 'run_timer',
    describe: (lvl) =>
      lvl === 0
        ? 'Summons Giant Megalith Bosses dropping massive shards & Dark Matter.'
        : `Up to ${lvl} Megalith Boss${lvl > 1 ? 'es' : ''} per run (+${lvl} Dark Matter per boss).`,
  },
];

export const SKILL_MAP = new Map<string, SkillDef>(SKILLS.map((s) => [s.id, s]));

export function getSkillLevel(state: SaveState, id: string): number {
  return state.skills[id] ?? 0;
}

export function isSkillUnlocked(state: SaveState, skill: SkillDef): boolean {
  if (!skill.requires) return true;
  return getSkillLevel(state, skill.requires) >= 1;
}

export function getSkillCost(skill: SkillDef, currentLevel: number): number {
  return Math.floor(skill.baseCost * Math.pow(skill.costGrowth, currentLevel));
}

export function countAffordableSkills(state: SaveState): number {
  let count = 0;
  for (const skill of SKILLS) {
    const lvl = getSkillLevel(state, skill.id);
    if (lvl >= skill.maxLevel) continue;
    if (!isSkillUnlocked(state, skill)) continue;
    if (state.shards >= getSkillCost(skill, lvl)) count++;
  }
  return count;
}

export function getPendingPrestigeDarkMatter(state: SaveState): number {
  if (state.lifetimeShards < 2000) return 0;
  const totalEarned = Math.floor(Math.sqrt(state.lifetimeShards / 700));
  return Math.max(0, totalEarned - state.prestigeCount);
}

export interface PlayerStats {
  beamDps: number;
  cutterRadius: number;
  magnetRadius: number;
  beamCount: number;
  shardMult: number;
  goldChance: number;
  runDuration: number;
  novaLevel: number;
  novaRadius: number;
  novaDamage: number;
  gravityLevel: number;
  gravityInterval: number;
  chainTargets: number;
  chainDamageRatio: number;
  critChance: number;
  critMult: number;
  maxCrystals: number;
  spawnRate: number;
  droneCount: number;
  bossLevel: number;
  prestigeMult: number;
}

export function computePlayerStats(state: SaveState): PlayerStats {
  const lv = (id: string) => getSkillLevel(state, id);
  const prestigeMult = 1 + state.darkMatter * 0.5;

  const beamDps = 34 * (1 + lv('beam_power') * 0.48) * prestigeMult;
  const cutterRadius = 106 + lv('cutter_radius') * 15;
  const magnetRadius = 165 + lv('cutter_radius') * 24;
  const beamCount = 1 + lv('multi_beam');
  const shardMult = (1 + lv('shard_value') * 0.5) * prestigeMult;
  const goldChance = 0.07 + lv('shard_value') * 0.025;
  const runDuration = 20 + lv('run_timer') * 3.5;

  const novaLevel = lv('nova_shatter');
  const novaRadius = novaLevel > 0 ? 68 + novaLevel * 16 : 0;
  const novaDamage = novaLevel > 0 ? beamDps * (0.4 + novaLevel * 0.35) : 0;

  const gravityLevel = lv('gravity_well');
  const gravityInterval = gravityLevel > 0 ? Math.max(1.8, 5.2 - gravityLevel * 0.65) : 999;

  const chainTargets = lv('chain_arc');
  const chainDamageRatio = chainTargets > 0 ? 0.35 + chainTargets * 0.12 : 0;

  const critLvl = lv('crit_lens');
  const critChance = critLvl * 0.1;
  const critMult = 2.2 + critLvl * 0.45;

  const spawnLvl = lv('spawn_surge');
  const maxCrystals = 24 + spawnLvl * 6;
  const spawnRate = 2.6 + spawnLvl * 0.9;

  const droneCount = lv('auto_drones');
  const bossLevel = lv('boss_beacon');

  return {
    beamDps,
    cutterRadius,
    magnetRadius,
    beamCount,
    shardMult,
    goldChance,
    runDuration,
    novaLevel,
    novaRadius,
    novaDamage,
    gravityLevel,
    gravityInterval,
    chainTargets,
    chainDamageRatio,
    critChance,
    critMult,
    maxCrystals,
    spawnRate,
    droneCount,
    bossLevel,
    prestigeMult,
  };
}
