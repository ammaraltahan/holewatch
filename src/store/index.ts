import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query/react';
import { AppState } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { serverApi } from '../api/serverApi';
import { listenerMiddleware } from './listeners';
import piholeUiReducer from './piholeSlice';
import sessionReducer from './sessionSlice';

export function createAppStore() {
  return configureStore({
    reducer: {
      piholeUi: piholeUiReducer,
      session: sessionReducer,
      [serverApi.reducerPath]: serverApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(listenerMiddleware.middleware).concat(serverApi.middleware),
  });
}

export const store = createAppStore();

// Drive RTK Query's refetchOnFocus from the app coming back to the foreground.
setupListeners(store.dispatch, (dispatch, { onFocus, onFocusLost }) => {
  const subscription = AppState.addEventListener('change', (status) => {
    dispatch(status === 'active' ? onFocus() : onFocusLost());
  });
  return () => subscription.remove();
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
