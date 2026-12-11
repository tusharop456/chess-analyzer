export type ImportTab = 'pgn' | 'chesscom' | 'lichess' | 'vault';
export type ProfilePlatform = 'chesscom' | 'lichess';

export interface SavedProfilesState {
  chessComUsername: string;
  lichessUsername: string;
  lastImportTab: ImportTab;
  autoFetchOnOpen: boolean;
}

export interface UiPreferences extends SavedProfilesState {
  orientation: 'white' | 'black';
  showArrows: boolean;
}

const STORAGE_KEY = 'chess_ui_prefs_v2';
const VALID_TABS: ReadonlySet<string> = new Set(['pgn', 'chesscom', 'lichess', 'vault']);

const DEFAULT_PREFS: UiPreferences = {
  orientation: 'white',
  showArrows: true,
  chessComUsername: '',
  lichessUsername: '',
  lastImportTab: 'pgn',
  autoFetchOnOpen: true,
};

function sanitizeTab(tab: unknown): ImportTab {
  return typeof tab === 'string' && VALID_TABS.has(tab) ? (tab as ImportTab) : 'pgn';
}

export const StateStore = {
  load(): UiPreferences {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw) as Partial<UiPreferences>;
      return {
        orientation: parsed.orientation === 'black' ? 'black' : 'white',
        showArrows: parsed.showArrows !== false,
        chessComUsername:
          typeof parsed.chessComUsername === 'string' ? parsed.chessComUsername.trim() : '',
        lichessUsername:
          typeof parsed.lichessUsername === 'string' ? parsed.lichessUsername.trim() : '',
        lastImportTab: sanitizeTab(parsed.lastImportTab),
        autoFetchOnOpen: parsed.autoFetchOnOpen !== false,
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

  getSavedProfiles(): SavedProfilesState {
    const prefs = this.load();
    return {
      chessComUsername: prefs.chessComUsername,
      lichessUsername: prefs.lichessUsername,
      lastImportTab: prefs.lastImportTab,
      autoFetchOnOpen: prefs.autoFetchOnOpen,
    };
  },

  saveProfileUsername(platform: ProfilePlatform, username: string): UiPreferences {
    const prefs = this.load();
    const cleaned = username.trim();
    const next: UiPreferences = {
      ...prefs,
      ...(platform === 'chesscom'
        ? { chessComUsername: cleaned }
        : { lichessUsername: cleaned }),
    };
    this.save(next);
    return next;
  },

  clearProfileUsername(platform: ProfilePlatform): UiPreferences {
    return this.saveProfileUsername(platform, '');
  },

  setLastImportTab(tab: ImportTab): UiPreferences {
    const prefs = this.load();
    const next: UiPreferences = {
      ...prefs,
      lastImportTab: sanitizeTab(tab),
    };
    this.save(next);
    return next;
  },
};
