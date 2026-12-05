import { createListenerMiddleware } from '@reduxjs/toolkit';
import { piholeApi } from '../api/piholeApi';
import { selectActiveProfile } from './piholeSlice';
import type { SavedProfile } from '../types/pihole';
import type { RootState } from './index';

export const listenerMiddleware = createListenerMiddleware();

function sameServer(a: SavedProfile | null, b: SavedProfile | null): boolean {
  return a?.id === b?.id && a?.baseUrl === b?.baseUrl && a?.tokenOrPassword === b?.tokenOrPassword;
}

// Cached data belongs to one Pi-hole. When the active server (or how we reach
// it) changes, drop the cache so every screen refetches from the new one.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) =>
    !sameServer(selectActiveProfile(currentState as RootState), selectActiveProfile(previousState as RootState)),
  effect: (_action, listenerApi) => {
    listenerApi.dispatch(piholeApi.util.resetApiState());
  },
});
