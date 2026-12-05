import type { BlockingState } from '../../types/models';
import { operation } from '../baseQuery';
import { serverApi } from '../serverApi';

export const blockingApi = serverApi.injectEndpoints({
  endpoints: (build) => ({
    getBlocking: build.query<BlockingState, void>({
      query: () => operation('getBlocking'),
      providesTags: ['Blocking'],
    }),

    /** Enables or disables blocking; `timerSeconds` reverts it after that long. */
    setBlocking: build.mutation<BlockingState, { enabled: boolean; timerSeconds: number | null }>({
      query: (args) => operation('setBlocking', args),
      // Optimistic update, then replace with the server's answer (no refetch needed).
      async onQueryStarted(request, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          blockingApi.util.updateQueryData('getBlocking', undefined, () => ({
            enabled: request.enabled,
            timerSeconds: request.timerSeconds,
          }))
        );
        try {
          const { data } = await queryFulfilled;
          dispatch(blockingApi.util.upsertQueryData('getBlocking', undefined, data));
        } catch {
          patch.undo();
        }
      },
    }),
  }),
});

export const { useGetBlockingQuery, useSetBlockingMutation } = blockingApi;
