import type { RuleKind, ServerType } from '../types/models';

/** What differs between services in ways the UI cares about. */
export interface ServerInfo {
  type: ServerType;
  displayName: string;
  /** Whether the login form needs a username. */
  requiresUsername: boolean;
  /** Rule kinds the service can create and list, in display order. */
  ruleKinds: RuleKind[];
}

export const SERVER_INFO: Record<ServerType, ServerInfo> = {
  pihole: { type: 'pihole', displayName: 'Pi-hole', requiresUsername: false, ruleKinds: ['exact', 'regex'] },
  adguard: {
    type: 'adguard',
    displayName: 'AdGuard Home',
    requiresUsername: true,
    ruleKinds: ['exact', 'subdomains', 'regex'],
  },
};

/** Supported services, in the order the app offers them. */
export const SERVER_TYPES: ServerType[] = ['pihole', 'adguard'];

export function getServerInfo(type: ServerType): ServerInfo {
  return SERVER_INFO[type] ?? SERVER_INFO.pihole;
}
