import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { deleteProfile, saveProfile } from './piholeSlice';

/** A login session for a service that uses one (Pi-hole v6). */
export interface ServerSession {
  /** Session token; null when the server has no password. */
  token: string | null;
  /** Epoch ms after which the session must be renewed. */
  expiresAt: number;
}

export interface SessionState {
  /** Sessions keyed by saved profile id. Kept in memory only, never persisted. */
  byProfileId: Record<string, ServerSession>;
}

const initialState: SessionState = {
  byProfileId: {},
};

export const sessionSlice = createSlice({
  name: 'session',
  initialState,
  reducers: {
    sessionStarted(state, action: PayloadAction<{ profileId: string; session: ServerSession }>) {
      state.byProfileId[action.payload.profileId] = action.payload.session;
    },
    sessionCleared(state, action: PayloadAction<string>) {
      delete state.byProfileId[action.payload];
    },
  },
  extraReducers: (builder) => {
    // Saved credentials may have changed, or the server is gone: drop its session.
    builder.addCase(saveProfile, (state, action) => {
      delete state.byProfileId[action.payload.id];
    });
    builder.addCase(deleteProfile, (state, action) => {
      delete state.byProfileId[action.payload];
    });
  },
  selectors: {
    selectSession: (state, profileId: string): ServerSession | undefined => state.byProfileId[profileId],
  },
});

export const { sessionStarted, sessionCleared } = sessionSlice.actions;
export const { selectSession } = sessionSlice.selectors;

export default sessionSlice.reducer;
