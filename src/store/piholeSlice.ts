import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ConnectionProfile } from '../types/pihole';

export type MobileTab = 'overview' | 'queries' | 'rules' | 'connection';

export const PROFILE_STORAGE_KEY = 'holewatch_mobile_profile_v1';
export const THEME_STORAGE_KEY = 'holewatch_mobile_theme_v1';

export const DEFAULT_PROFILE: ConnectionProfile = {
  mode: 'sandbox',
  label: 'Home Network Pi-hole',
  baseUrl: '',
  apiVersion: 'v6',
  tokenOrPassword: '',
  pollIntervalMs: 3000,
};

export interface PiHoleUiState {
  activeTab: MobileTab;
  profile: ConnectionProfile;
  theme: 'light' | 'dark';
  isLivePolling: boolean;
  sheetDomain: string | null;
  actionBanner: string | null;
  hydrated: boolean;
}

const initialState: PiHoleUiState = {
  activeTab: 'overview',
  profile: DEFAULT_PROFILE,
  theme: 'light',
  isLivePolling: true,
  sheetDomain: null,
  actionBanner: null,
  hydrated: false,
};

export const piholeUiSlice = createSlice({
  name: 'piholeUi',
  initialState,
  reducers: {
    hydrateState(
      state,
      action: PayloadAction<{ profile?: ConnectionProfile; theme?: 'light' | 'dark' }>
    ) {
      if (action.payload.profile) {
        state.profile = { ...DEFAULT_PROFILE, ...action.payload.profile };
      }
      if (action.payload.theme === 'light' || action.payload.theme === 'dark') {
        state.theme = action.payload.theme;
      }
      state.hydrated = true;
    },
    setActiveTab(state, action: PayloadAction<MobileTab>) {
      state.activeTab = action.payload;
    },
    setProfile(state, action: PayloadAction<ConnectionProfile>) {
      state.profile = action.payload;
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
  setProfile,
  toggleTheme,
  setIsLivePolling,
  toggleLivePolling,
  setSheetDomain,
  setActionBanner,
} = piholeUiSlice.actions;

export default piholeUiSlice.reducer;
