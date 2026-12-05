import { getServerAdapter } from '../servers/registry';
import type { OperationName, ServerAdapter } from '../servers/types';
import { useAppSelector } from '../store';
import { selectActiveProfile } from '../store/piholeSlice';

/** The adapter (name and features) of the active server's service, or null without a server. */
export function useServerAdapter(): ServerAdapter | null {
  const profile = useAppSelector(selectActiveProfile);
  return profile ? getServerAdapter(profile.serverType) : null;
}

/** Whether the active server's service supports an operation. */
export function useSupports(operation: OperationName): boolean {
  const adapter = useServerAdapter();
  return Boolean(adapter?.operations[operation]);
}
