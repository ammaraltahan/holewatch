import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  QueryOutcome,
  RuleKind,
  RuleType,
  TelemetrySnapshot,
} from '../types/pihole';
import { validateConnectionUrl, validateDomainInput } from '../utils/piholeRules';

interface RemoteSession {
  sid: string;
  expiresAt: number;
}

const sessionCache = new Map<string, RemoteSession>();

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getV6Sid(profile: ConnectionProfile): Promise<string | null> {
  if (!profile.tokenOrPassword.trim()) {
    return null;
  }
  const cacheKey = `${profile.baseUrl}::${profile.tokenOrPassword}`;
  const cached = sessionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 15_000) {
    return cached.sid;
  }

  const res = await fetchWithTimeout(`${profile.baseUrl}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: profile.tokenOrPassword }),
  });

  if (!res.ok) {
    throw new Error(`Pi-hole v6 authentication failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { session?: { valid?: boolean; sid?: string; validity?: number } };
  if (!data.session?.valid || !data.session.sid) {
    throw new Error('Pi-hole v6 rejected the password or app password.');
  }

  const ttlMs = (data.session.validity ?? 300) * 1000;
  sessionCache.set(cacheKey, { sid: data.session.sid, expiresAt: Date.now() + ttlMs });
  return data.session.sid;
}

async function v6Request<T>(profile: ConnectionProfile, path: string, init: RequestInit = {}): Promise<T> {
  const sid = await getV6Sid(profile);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (sid) {
    headers['X-FTL-SID'] = sid;
  }

  const res = await fetchWithTimeout(`${profile.baseUrl}${path}`, { ...init, headers });
  if (res.status === 401 && sid) {
    sessionCache.delete(`${profile.baseUrl}::${profile.tokenOrPassword}`);
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(`Pi-hole API error (${res.status}): ${bodyText.slice(0, 140) || res.statusText}`);
  }
  return (await res.json()) as T;
}

function mapPiHoleStatus(statusNum: number | string): { outcome: QueryOutcome; detail: string } {
  const s = String(statusNum).toUpperCase();
  if (
    s === 'GRAVITY' ||
    s === 'REGEX' ||
    s === 'DENYLIST' ||
    s === 'EXTERNAL_BLOCKED_IP' ||
    s === '1' ||
    s === '4' ||
    s === '5'
  ) {
    return { outcome: 'blocked', detail: `Blocked (${s})` };
  }
  if (s === 'CACHE' || s === 'CACHE_STALE' || s === '3') {
    return { outcome: 'cached', detail: 'Answered from DNS cache' };
  }
  return { outcome: 'permitted', detail: 'Forwarded upstream' };
}

export async function fetchRemoteSnapshot(profile: ConnectionProfile): Promise<TelemetrySnapshot> {
  const checkedUrl = validateConnectionUrl(profile.baseUrl);
  if (!checkedUrl.valid) {
    throw new Error(checkedUrl.error ?? 'Invalid Pi-hole URL.');
  }
  const cleanProfile: ConnectionProfile = { ...profile, baseUrl: checkedUrl.normalized };

  if (cleanProfile.apiVersion === 'v6') {
    const [
      summaryRes,
      historyRes,
      topBlockedRes,
      topPermittedRes,
      topClientsRes,
      queriesRes,
      blockingRes,
      denyExact,
      denyRegex,
      allowExact,
      allowRegex,
    ] = await Promise.all([
      v6Request<any>(cleanProfile, '/api/stats/summary'),
      v6Request<any>(cleanProfile, '/api/history').catch(() => ({ history: [] })),
      v6Request<any>(cleanProfile, '/api/stats/top_domains?blocked=true&count=6').catch(() => ({ domains: [] })),
      v6Request<any>(cleanProfile, '/api/stats/top_domains?blocked=false&count=6').catch(() => ({ domains: [] })),
      v6Request<any>(cleanProfile, '/api/stats/top_clients?count=6').catch(() => ({ clients: [] })),
      v6Request<any>(cleanProfile, '/api/queries?length=100').catch(() => ({ queries: [] })),
      v6Request<any>(cleanProfile, '/api/dns/blocking').catch(() => ({ blocking: 'enabled', timer: null })),
      v6Request<any>(cleanProfile, '/api/domains/deny/exact').catch(() => ({ domains: [] })),
      v6Request<any>(cleanProfile, '/api/domains/deny/regex').catch(() => ({ domains: [] })),
      v6Request<any>(cleanProfile, '/api/domains/allow/exact').catch(() => ({ domains: [] })),
      v6Request<any>(cleanProfile, '/api/domains/allow/regex').catch(() => ({ domains: [] })),
    ]);

    const qStats = summaryRes?.queries ?? {};
    const totalQueries = Number(qStats.total ?? 0);
    const blockedQueries = Number(qStats.blocked ?? 0);
    const percentBlocked = Number(
      qStats.percent_blocked ?? (totalQueries > 0 ? (blockedQueries / totalQueries) * 100 : 0)
    );
    const queriesCached = Number(qStats.cached ?? 0);
    const queriesForwarded = Number(qStats.forwarded ?? Math.max(0, totalQueries - blockedQueries - queriesCached));

    const history: HistoryBucket[] = (historyRes?.history ?? []).slice(-24).map((h: any) => {
      const ts = Number(h.timestamp ?? 0) * 1000;
      const d = new Date(ts || Date.now());
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const total = Number(h.total ?? 0);
      const blocked = Number(h.blocked ?? 0);
      const cached = Number(h.cached ?? 0);
      return {
        timestamp: ts,
        label,
        total,
        blocked,
        cached,
        permitted: Math.max(0, total - blocked),
      };
    });

    const recentQueries: QueryLogEntry[] = (queriesRes?.queries ?? []).map((q: any, idx: number) => {
      const mapped = mapPiHoleStatus(q.status ?? 'FORWARDED');
      return {
        id: String(q.id ?? `v6-${idx}`),
        timestamp: Number(q.time ?? Date.now() / 1000) * 1000,
        domain: String(q.domain ?? ''),
        queryType: String(q.type ?? 'A').toUpperCase(),
        clientIp: String(q.client?.ip ?? '0.0.0.0'),
        clientName: String(q.client?.name || q.client?.ip || 'Client'),
        status: mapped.outcome,
        statusDetail: mapped.detail,
        replyTimeMs: Number(((q.reply?.time ?? 0.004) * 1000).toFixed(1)),
        upstream: String(q.upstream ?? (mapped.outcome === 'blocked' ? '0.0.0.0' : 'upstream')),
      };
    });

    const mapDomains = (list: any[], type: RuleType, kind: RuleKind): DomainRule[] =>
      (list ?? []).map((item: any) => ({
        id: `${type}-${kind}-${item.id ?? item.domain}`,
        domain: String(item.domain ?? ''),
        type,
        kind,
        enabled: item.enabled !== false,
        comment: String(item.comment ?? ''),
        createdAt: Number(item.date_added ?? Date.now() / 1000) * 1000,
        hitCount: 0,
      }));

    const rules: DomainRule[] = [
      ...mapDomains(denyExact?.domains, 'deny', 'exact'),
      ...mapDomains(denyRegex?.domains, 'deny', 'regex'),
      ...mapDomains(allowExact?.domains, 'allow', 'exact'),
      ...mapDomains(allowRegex?.domains, 'allow', 'regex'),
    ];

    return {
      summary: {
        totalQueries,
        blockedQueries,
        percentBlocked: Number(percentBlocked.toFixed(1)),
        domainsOnBlocklist: Number(summaryRes?.gravity?.domains_being_blocked ?? 0),
        activeClients: Number(summaryRes?.clients?.active ?? 0),
        queriesCached,
        queriesForwarded,
        avgLatencyMs:
          recentQueries.length > 0
            ? Number((recentQueries.reduce((acc, q) => acc + q.replyTimeMs, 0) / recentQueries.length).toFixed(1))
            : 0,
        blocking: {
          enabled: blockingRes?.blocking === 'enabled',
          timerSeconds: blockingRes?.timer ?? null,
          statusText: blockingRes?.blocking === 'enabled' ? 'enabled' : 'disabled',
        },
        updatedAt: Date.now(),
      },
      history,
      topBlocked: (topBlockedRes?.domains ?? []).map((d: any) => ({
        domain: String(d.domain ?? ''),
        count: Number(d.count ?? 0),
      })),
      topPermitted: (topPermittedRes?.domains ?? []).map((d: any) => ({
        domain: String(d.domain ?? ''),
        count: Number(d.count ?? 0),
      })),
      topClients: (topClientsRes?.clients ?? []).map((c: any) => ({
        ip: String(c.ip ?? ''),
        name: String(c.name || c.ip || 'Client'),
        count: Number(c.count ?? 0),
      })),
      recentQueries,
      rules,
    };
  }

  // Pi-hole v5 legacy API (/admin/api.php)
  const authQuery = cleanProfile.tokenOrPassword ? `&auth=${encodeURIComponent(cleanProfile.tokenOrPassword)}` : '';
  const baseApi = `${cleanProfile.baseUrl}/admin/api.php`;

  const [summaryRaw, overTimeRaw, topItemsRaw, queriesRaw, blackRaw, regexBlackRaw, whiteRaw] = await Promise.all([
    fetchWithTimeout(`${baseApi}?summaryRaw${authQuery}`).then((r) => r.json()),
    fetchWithTimeout(`${baseApi}?overTimeData10mins${authQuery}`).then((r) => r.json()).catch(() => ({})),
    fetchWithTimeout(`${baseApi}?topItems=6${authQuery}`).then((r) => r.json()).catch(() => ({})),
    fetchWithTimeout(`${baseApi}?getAllQueries=100${authQuery}`).then((r) => r.json()).catch(() => ({ data: [] })),
    fetchWithTimeout(`${baseApi}?list=black${authQuery}`).then((r) => r.json()).catch(() => ({ data: [] })),
    fetchWithTimeout(`${baseApi}?list=regex_black${authQuery}`).then((r) => r.json()).catch(() => ({ data: [] })),
    fetchWithTimeout(`${baseApi}?list=white${authQuery}`).then((r) => r.json()).catch(() => ({ data: [] })),
  ]);

  const totalQueries = Number(summaryRaw?.dns_queries_today ?? 0);
  const blockedQueries = Number(summaryRaw?.ads_blocked_today ?? 0);
  const percentBlocked = Number(summaryRaw?.ads_percentage_today ?? 0);
  const queriesCached = Number(summaryRaw?.queries_cached ?? 0);
  const queriesForwarded = Number(summaryRaw?.queries_forwarded ?? 0);

  const overDomains: Record<string, number> = overTimeRaw?.domains_over_time ?? {};
  const overAds: Record<string, number> = overTimeRaw?.ads_over_time ?? {};
  const history: HistoryBucket[] = Object.keys(overDomains)
    .slice(-24)
    .map((key) => {
      const ts = Number(key) * 1000;
      const d = new Date(ts || Date.now());
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const total = Number(overDomains[key] ?? 0);
      const blocked = Number(overAds[key] ?? 0);
      return { timestamp: ts, label, total, blocked, cached: 0, permitted: Math.max(0, total - blocked) };
    });

  const recentQueries: QueryLogEntry[] = (queriesRaw?.data ?? [])
    .slice(-100)
    .reverse()
    .map((row: any[], idx: number) => {
      const mapped = mapPiHoleStatus(row[4] ?? 2);
      return {
        id: `v5-${idx}-${row[0]}`,
        timestamp: Number(row[0] ?? Date.now() / 1000) * 1000,
        queryType: String(row[1] ?? 'A').toUpperCase(),
        domain: String(row[2] ?? ''),
        clientIp: String(row[3] ?? '0.0.0.0'),
        clientName: String(row[3] ?? 'Client'),
        status: mapped.outcome,
        statusDetail: mapped.detail,
        replyTimeMs: Number((Number(row[7] ?? 4) / 10).toFixed(1)),
        upstream: String(row[8] ?? (mapped.outcome === 'blocked' ? '0.0.0.0' : 'upstream')),
      };
    });

  const mapV5List = (list: any[], type: RuleType, kind: RuleKind): DomainRule[] =>
    (list ?? []).map((item: any, idx: number) => ({
      id: `${type}-${kind}-${item.id ?? idx}`,
      domain: String(item.domain ?? item),
      type,
      kind,
      enabled: item.enabled !== 0,
      comment: String(item.comment ?? ''),
      createdAt: Date.now(),
      hitCount: 0,
    }));

  const topAdsObj: Record<string, number> = topItemsRaw?.top_ads ?? {};
  const topQueriesObj: Record<string, number> = topItemsRaw?.top_queries ?? {};

  return {
    summary: {
      totalQueries,
      blockedQueries,
      percentBlocked: Number(percentBlocked.toFixed(1)),
      domainsOnBlocklist: Number(summaryRaw?.domains_being_blocked ?? 0),
      activeClients: Number(summaryRaw?.unique_clients ?? 0),
      queriesCached,
      queriesForwarded,
      avgLatencyMs: 3.2,
      blocking: {
        enabled: summaryRaw?.status === 'enabled',
        timerSeconds: null,
        statusText: summaryRaw?.status === 'enabled' ? 'enabled' : 'disabled',
      },
      updatedAt: Date.now(),
    },
    history,
    topBlocked: Object.entries(topAdsObj).map(([domain, count]) => ({
      domain,
      count: Number(count),
    })),
    topPermitted: Object.entries(topQueriesObj).map(([domain, count]) => ({
      domain,
      count: Number(count),
    })),
    topClients: [],
    recentQueries,
    rules: [
      ...mapV5List(blackRaw?.data, 'deny', 'exact'),
      ...mapV5List(regexBlackRaw?.data, 'deny', 'regex'),
      ...mapV5List(whiteRaw?.data, 'allow', 'exact'),
    ],
  };
}

export async function setRemoteBlocking(
  profile: ConnectionProfile,
  enabled: boolean,
  timerSeconds: number | null
): Promise<BlockingState> {
  const checkedUrl = validateConnectionUrl(profile.baseUrl);
  if (!checkedUrl.valid) throw new Error(checkedUrl.error ?? 'Invalid Pi-hole URL.');
  const cleanProfile: ConnectionProfile = { ...profile, baseUrl: checkedUrl.normalized };

  if (cleanProfile.apiVersion === 'v6') {
    const res = await v6Request<any>(cleanProfile, '/api/dns/blocking', {
      method: 'POST',
      body: JSON.stringify({ blocking: enabled, timer: timerSeconds }),
    });
    return {
      enabled: res?.blocking === 'enabled' || enabled,
      timerSeconds: res?.timer ?? timerSeconds,
      statusText: enabled ? 'enabled' : 'disabled',
    };
  }

  const authQuery = cleanProfile.tokenOrPassword ? `&auth=${encodeURIComponent(cleanProfile.tokenOrPassword)}` : '';
  const action = enabled ? 'enable' : timerSeconds ? `disable=${timerSeconds}` : 'disable';
  const res = await fetchWithTimeout(`${cleanProfile.baseUrl}/admin/api.php?${action}${authQuery}`);
  if (!res.ok) throw new Error(`Failed to toggle Pi-hole v5 blocking (${res.status}).`);
  return { enabled, timerSeconds, statusText: enabled ? 'enabled' : 'disabled' };
}

export async function addRemoteRule(
  profile: ConnectionProfile,
  domain: string,
  type: RuleType,
  kind: RuleKind,
  comment: string
): Promise<void> {
  const checkedUrl = validateConnectionUrl(profile.baseUrl);
  if (!checkedUrl.valid) throw new Error(checkedUrl.error ?? 'Invalid Pi-hole URL.');
  const validation = validateDomainInput(domain, kind);
  if (!validation.valid) throw new Error(validation.error ?? 'Invalid domain.');
  const cleanProfile: ConnectionProfile = { ...profile, baseUrl: checkedUrl.normalized };

  if (cleanProfile.apiVersion === 'v6') {
    await v6Request(cleanProfile, `/api/domains/${type}/${kind}`, {
      method: 'POST',
      body: JSON.stringify({ domain: validation.normalized, comment }),
    });
    return;
  }

  const listName =
    type === 'deny' ? (kind === 'regex' ? 'regex_black' : 'black') : kind === 'regex' ? 'regex_white' : 'white';
  const authQuery = cleanProfile.tokenOrPassword ? `&auth=${encodeURIComponent(cleanProfile.tokenOrPassword)}` : '';
  const res = await fetchWithTimeout(
    `${cleanProfile.baseUrl}/admin/api.php?list=${listName}&add=${encodeURIComponent(validation.normalized)}${authQuery}`
  );
  if (!res.ok) throw new Error(`Pi-hole v5 rejected rule (${res.status}).`);
}

export async function deleteRemoteRule(
  profile: ConnectionProfile,
  domain: string,
  type: RuleType,
  kind: RuleKind
): Promise<void> {
  const checkedUrl = validateConnectionUrl(profile.baseUrl);
  if (!checkedUrl.valid) throw new Error(checkedUrl.error ?? 'Invalid Pi-hole URL.');
  const cleanProfile: ConnectionProfile = { ...profile, baseUrl: checkedUrl.normalized };

  if (cleanProfile.apiVersion === 'v6') {
    await v6Request(cleanProfile, `/api/domains/${type}/${kind}/${encodeURIComponent(domain)}`, {
      method: 'DELETE',
    });
    return;
  }

  const listName =
    type === 'deny' ? (kind === 'regex' ? 'regex_black' : 'black') : kind === 'regex' ? 'regex_white' : 'white';
  const authQuery = cleanProfile.tokenOrPassword ? `&auth=${encodeURIComponent(cleanProfile.tokenOrPassword)}` : '';
  const res = await fetchWithTimeout(
    `${cleanProfile.baseUrl}/admin/api.php?list=${listName}&sub=${encodeURIComponent(domain)}${authQuery}`
  );
  if (!res.ok) throw new Error(`Pi-hole v5 failed to delete rule (${res.status}).`);
}
