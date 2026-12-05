import { useAppSelector } from '../store';
import { selectActiveProfile, selectIsLivePolling } from '../store/piholeSlice';

/**
 * Shared options for Pi-hole query hooks: skip when no server is configured,
 * and poll at the active profile's interval while live polling is on.
 */
export function usePiholeQueryOptions() {
  const profile = useAppSelector(selectActiveProfile);
  const isLivePolling = useAppSelector(selectIsLivePolling);
  return {
    skip: !profile,
    pollingInterval: isLivePolling && profile ? profile.pollIntervalMs : 0,
    skipPollingIfUnfocused: true,
  };
}
