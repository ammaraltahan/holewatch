import { createListenerMiddleware } from '@reduxjs/toolkit';
import { adguardApi } from '../servers/adguard/api';
import { piholeApi } from '../servers/pihole/api';
import { selectActiveProfile } from './piholeSlice';
import type { SavedProfile } from '../types/models';
import type { RootState } from './index';

export const listenerMiddleware = createListenerMiddleware();

function sameServer(a: SavedProfile | null, b: SavedProfile | null): boolean {
  return (
    a?.id === b?.id &&
    a?.serverType === b?.serverType &&
    a?.baseUrl === b?.baseUrl &&
    a?.username === b?.username &&
    a?.tokenOrPassword === b?.tokenOrPassword
  );
}

// Cached data belongs to one server. When the active server (or how we reach
// it) changes, drop the cache so every screen refetches from the new one.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) =>
    !sameServer(selectActiveProfile(currentState as RootState), selectActiveProfile(previousState as RootState)),
  effect: (_action, listenerApi) => {
    listenerApi.dispatch(piholeApi.util.resetApiState());
    listenerApi.dispatch(adguardApi.util.resetApiState());
  },
});
