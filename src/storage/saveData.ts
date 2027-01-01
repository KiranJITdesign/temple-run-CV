import type { SaveData } from '../types/game';

const STORAGE_KEY = 'temple_run_cv_save_v1';

export const DEFAULT_SAVE: SaveData = {
  highScore: 0,
  bestDistance: 0,
  totalCoins: 150,
  gems: 3,
  totalRuns: 0,
  upgrades: {
    magnet: 0,
    shield: 0,
    sprint: 0,
    multiplier: 0,
  },
  unlockedSkins: ['scout'],
  selectedSkin: 'scout',
  settings: {
    muted: false,
    cameraEnabled: true,
    showSkeleton: true,
    handsUpJump: true,
    jogMode: 'sprint_boost',
    sensitivity: 1.0,
    mirrorCamera: true,
  },
};

export function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      upgrades: {
        ...DEFAULT_SAVE.upgrades,
        ...(parsed.upgrades ?? {}),
      },
      settings: {
        ...DEFAULT_SAVE.settings,
        ...(parsed.settings ?? {}),
      },
      unlockedSkins:
        Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0
          ? parsed.unlockedSkins
          : ['scout'],
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
