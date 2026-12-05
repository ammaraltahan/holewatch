import type { ServerType } from '../types/models';
import { adguardAdapter } from './adguard';
import { piholeAdapter } from './pihole';
import type { ServerAdapter } from './types';

const ADAPTERS: Record<ServerType, ServerAdapter> = {
  pihole: piholeAdapter,
  adguard: adguardAdapter,
};

/** Supported services, in the order the app offers them. */
export const SERVER_ADAPTERS: ServerAdapter[] = [piholeAdapter, adguardAdapter];

export function getServerAdapter(type: ServerType): ServerAdapter {
  return ADAPTERS[type] ?? piholeAdapter;
}
