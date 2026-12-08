export interface UiPreferences {
  orientation: 'white' | 'black';
  showArrows: boolean;
}

const STORAGE_KEY = 'chess_ui_prefs_v2';
const DEFAULT_PREFS: UiPreferences = { orientation: 'white', showArrows: true };

export const StateStore = {
  load(): UiPreferences {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw) as Partial<UiPreferences>;
      return {
        orientation: parsed.orientation === 'black' ? 'black' : 'white',
        showArrows: parsed.showArrows !== false,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  },
  save(prefs: UiPreferences): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors in restricted modes
    }
  },
};
