import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { SavedProfile } from '../types/pihole';

export type MobileTab = 'overview' | 'queries' | 'rules' | 'connection';

/** Legacy single-profile key (v1). Read once for migration. */
export const LEGACY_PROFILE_STORAGE_KEY = 'holewatch_mobile_profile_v1';
/** Stores `{ profiles: SavedProfile[]; activeProfileId: string }`. */
export const PROFILES_STORAGE_KEY = 'holewatch_mobile_profiles_v2';
export const THEME_STORAGE_KEY = 'holewatch_mobile_theme_v1';

export function newProfileId(): string {
  return `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export const DEFAULT_PROFILE: SavedProfile = {
  id: 'default',
  mode: 'sandbox',
  label: 'Home Network Pi-hole',
  baseUrl: '',
  apiVersion: 'v6',
  tokenOrPassword: '',
  pollIntervalMs: 3000,
};

export interface PersistedProfiles {
  profiles: SavedProfile[];
  activeProfileId: string;
}

export interface PiHoleUiState {
  activeTab: MobileTab;
  /** All saved Pi-hole servers. Always has at least one entry. */
  profiles: SavedProfile[];
  activeProfileId: string;
  /** The active profile (kept in sync with `profiles` / `activeProfileId`). */
  profile: SavedProfile;
  theme: 'light' | 'dark';
  isLivePolling: boolean;
  sheetDomain: string | null;
  actionBanner: string | null;
  hydrated: boolean;
}

const initialState: PiHoleUiState = {
  activeTab: 'overview',
  profiles: [DEFAULT_PROFILE],
  activeProfileId: DEFAULT_PROFILE.id,
  profile: DEFAULT_PROFILE,
  theme: 'light',
  isLivePolling: true,
  sheetDomain: null,
  actionBanner: null,
  hydrated: false,
};

function syncActive(state: PiHoleUiState) {
  if (state.profiles.length === 0) {
    state.profiles = [{ ...DEFAULT_PROFILE, id: newProfileId() }];
  }
  const active = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
  state.activeProfileId = active.id;
  state.profile = active;
}

export const piholeUiSlice = createSlice({
  name: 'piholeUi',
  initialState,
  reducers: {
    hydrateState(
      state,
      action: PayloadAction<{
        profiles?: SavedProfile[];
        activeProfileId?: string;
        theme?: 'light' | 'dark';
      }>
    ) {
      const { profiles, activeProfileId, theme } = action.payload;
      if (profiles && profiles.length > 0) {
        state.profiles = profiles.map((p) => ({ ...DEFAULT_PROFILE, ...p, id: p.id || newProfileId() }));
        state.activeProfileId = activeProfileId ?? state.profiles[0].id;
      }
      syncActive(state);
      if (theme === 'light' || theme === 'dark') {
        state.theme = theme;
      }
      state.hydrated = true;
    },
    setActiveTab(state, action: PayloadAction<MobileTab>) {
      state.activeTab = action.payload;
    },
    /** Insert or update a saved profile (matched by id) and make it active. */
    saveProfile(state, action: PayloadAction<SavedProfile>) {
      const idx = state.profiles.findIndex((p) => p.id === action.payload.id);
      if (idx >= 0) {
        state.profiles[idx] = action.payload;
      } else {
        state.profiles.push(action.payload);
      }
      state.activeProfileId = action.payload.id;
      syncActive(state);
    },
    selectProfile(state, action: PayloadAction<string>) {
      if (state.profiles.some((p) => p.id === action.payload)) {
        state.activeProfileId = action.payload;
        syncActive(state);
      }
    },
    deleteProfile(state, action: PayloadAction<string>) {
      state.profiles = state.profiles.filter((p) => p.id !== action.payload);
      syncActive(state);
    },
    toggleTheme(state) {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
    },
    setIsLivePolling(state, action: PayloadAction<boolean>) {
      state.isLivePolling = action.payload;
    },
    toggleLivePolling(state) {
      state.isLivePolling = !state.isLivePolling;
    },
    setSheetDomain(state, action: PayloadAction<string | null>) {
      state.sheetDomain = action.payload;
    },
    setActionBanner(state, action: PayloadAction<string | null>) {
      state.actionBanner = action.payload;
    },
  },
});

export const {
  hydrateState,
  setActiveTab,
  saveProfile,
  selectProfile,
  deleteProfile,
  toggleTheme,
  setIsLivePolling,
  toggleLivePolling,
  setSheetDomain,
  setActionBanner,
} = piholeUiSlice.actions;

export default piholeUiSlice.reducer;
