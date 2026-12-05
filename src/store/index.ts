import { configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { piholeApi } from './piholeApi';
import piholeUiReducer from './piholeSlice';

export function createAppStore() {
  return configureStore({
    reducer: {
      piholeUi: piholeUiReducer,
      [piholeApi.reducerPath]: piholeApi.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(piholeApi.middleware),
  });
}

export const store = createAppStore();

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
