import { useState } from 'react';

/**
 * Pull-to-refresh state for a screen backed by several queries. Unlike
 * `isFetching`, `refreshing` is only true for a user-started refresh, so
 * background polling doesn't flash the spinner.
 */
export function usePullToRefresh(refetchers: Array<() => unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled(refetchers.map((refetch) => refetch()));
    } finally {
      setRefreshing(false);
    }
  };
  return { refreshing, onRefresh };
}
