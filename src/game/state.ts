export interface SaveState {
  version: number;
  shards: number;
  lifetimeShards: number;
  darkMatter: number;
  prestigeCount: number;
  runsCompleted: number;
  bestRunShards: number;
  totalShattered: number;
  skills: Record<string, number>;
}

export function createDefaultState(): SaveState {
  return {
    version: 1,
    shards: 0,
    lifetimeShards: 0,
    darkMatter: 0,
    prestigeCount: 0,
    runsCompleted: 0,
    bestRunShards: 0,
    totalShattered: 0,
    skills: {},
  };
}

export function parseSaveState(raw: string | null): SaveState {
  if (!raw) return createDefaultState();
  try {
    const data = JSON.parse(raw) as Partial<SaveState>;
    const base = createDefaultState();
    return {
      version: 1,
      shards: typeof data.shards === 'number' && Number.isFinite(data.shards) ? Math.max(0, data.shards) : base.shards,
      lifetimeShards:
        typeof data.lifetimeShards === 'number' && Number.isFinite(data.lifetimeShards)
          ? Math.max(0, data.lifetimeShards)
          : base.lifetimeShards,
      darkMatter:
        typeof data.darkMatter === 'number' && Number.isFinite(data.darkMatter)
          ? Math.max(0, Math.floor(data.darkMatter))
          : base.darkMatter,
      prestigeCount:
        typeof data.prestigeCount === 'number' && Number.isFinite(data.prestigeCount)
          ? Math.max(0, Math.floor(data.prestigeCount))
          : base.prestigeCount,
      runsCompleted:
        typeof data.runsCompleted === 'number' && Number.isFinite(data.runsCompleted)
          ? Math.max(0, Math.floor(data.runsCompleted))
          : base.runsCompleted,
      bestRunShards:
        typeof data.bestRunShards === 'number' && Number.isFinite(data.bestRunShards)
          ? Math.max(0, data.bestRunShards)
          : base.bestRunShards,
      totalShattered:
        typeof data.totalShattered === 'number' && Number.isFinite(data.totalShattered)
          ? Math.max(0, Math.floor(data.totalShattered))
          : base.totalShattered,
      skills: data.skills && typeof data.skills === 'object' ? { ...data.skills } : {},
    };
  } catch {
    return createDefaultState();
  }
}

export function serializeSaveState(state: SaveState): string {
  return JSON.stringify(state);
}
