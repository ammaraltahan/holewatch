import type { BlockingState } from '../../types/pihole';
import { piholeApi } from '../piholeApi';
import type { BlockingDto } from '../piholeDtos';

function toBlockingState(dto: BlockingDto): BlockingState {
  return { enabled: dto.blocking === 'enabled', timerSeconds: dto.timer };
}

export const blockingApi = piholeApi.injectEndpoints({
  endpoints: (build) => ({
    getBlocking: build.query<BlockingState, void>({
      query: () => '/dns/blocking',
      transformResponse: toBlockingState,
      providesTags: ['Blocking'],
    }),

    /** Enables or disables blocking; `timerSeconds` reverts it after that long. */
    setBlocking: build.mutation<BlockingState, { enabled: boolean; timerSeconds: number | null }>({
      query: ({ enabled, timerSeconds }) => ({
        url: '/dns/blocking',
        method: 'POST',
        body: { blocking: enabled, timer: timerSeconds },
      }),
      transformResponse: toBlockingState,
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
