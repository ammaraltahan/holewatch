import type {
  BlockingState,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  QueryOutcome,
  RuleKind,
  RuleType,
  TelemetrySnapshot,
} from '../types/pihole';
import { evaluateDomainAgainstRules, validateDomainInput } from '../utils/piholeRules';

interface ClientDevice {
  ip: string;
  name: string;
}

const CLIENTS: ClientDevice[] = [
  { ip: '192.168.1.14', name: 'MacBook Pro' },
  { ip: '192.168.1.22', name: 'iPhone 16' },
  { ip: '192.168.1.35', name: 'Apple TV 4K' },
  { ip: '192.168.1.48', name: 'Home Assistant' },
  { ip: '192.168.1.60', name: 'Synology NAS' },
  { ip: '192.168.1.74', name: 'Work ThinkPad' },
];

const QUERY_POOL: Array<{ domain: string; queryType: string; gravityBlocked?: boolean }> = [
  { domain: 'api.github.com', queryType: 'HTTPS' },
  { domain: 'cdn.cloudflare.net', queryType: 'A' },
  { domain: 'fonts.googleapis.com', queryType: 'HTTPS' },
  { domain: 'ntp.ubuntu.com', queryType: 'AAAA' },
  { domain: 'registry.npmjs.org', queryType: 'HTTPS' },
  { domain: 'weather.service.home', queryType: 'A' },
  { domain: 'caldav.icloud.com', queryType: 'HTTPS' },
  { domain: 'ads.doubleclick.net', queryType: 'HTTPS', gravityBlocked: true },
  { domain: 'pixel.facebook.com', queryType: 'A', gravityBlocked: true },
  { domain: 'telemetry.sdk.inmobi.com', queryType: 'A', gravityBlocked: true },
  { domain: 'metrics.icloud.com', queryType: 'HTTPS' },
  { domain: 'adservice.google.com', queryType: 'A' },
  { domain: 'tracking.analytics-hub.io', queryType: 'HTTPS' },
  { domain: 'app-measurement.com', queryType: 'A', gravityBlocked: true },
  { domain: 'push.services.mozilla.com', queryType: 'HTTPS' },
  { domain: 'ad12.media-cdn.net', queryType: 'A' },
  { domain: 'connectivity.check.local', queryType: 'A' },
  { domain: 'telemetry-v2.mobile.net', queryType: 'HTTPS' },
];

class MobilePiHoleSandbox {
  private rules: DomainRule[] = [];
  private queries: QueryLogEntry[] = [];
  private history: HistoryBucket[] = [];
  private blocking: BlockingState = {
    enabled: true,
    timerSeconds: null,
    statusText: 'enabled',
  };
  private disableUntil: number | null = null;
  private domainsOnBlocklist = 148920;
  private seq = 1000;
  private lastTickAt = 0;

  constructor() {
    this.seedInitialState();
  }

  private seedInitialState() {
    const now = Date.now();
    this.lastTickAt = now;

    this.rules = [
      {
        id: 'rule-exact-1',
        domain: 'metrics.icloud.com',
        type: 'deny',
        kind: 'exact',
        enabled: true,
        comment: 'Block Apple metrics telemetry',
        createdAt: now - 86400_000 * 3,
        hitCount: 142,
      },
      {
        id: 'rule-exact-2',
        domain: 'tracking.analytics-hub.io',
        type: 'deny',
        kind: 'exact',
        enabled: true,
        comment: 'Third-party behavioral tracker',
        createdAt: now - 86400_000 * 2,
        hitCount: 89,
      },
      {
        id: 'rule-regex-1',
        domain: '^ad[sx]?[0-9]*\\.',
        type: 'deny',
        kind: 'regex',
        enabled: true,
        comment: 'Block numbered ad subdomains (ad1., ads., adx.)',
        createdAt: now - 86400_000 * 5,
        hitCount: 318,
      },
      {
        id: 'rule-regex-2',
        domain: '^telemetry(-v[0-9]+)?\\.',
        type: 'deny',
        kind: 'regex',
        enabled: true,
        comment: 'Block generic telemetry subdomains',
        createdAt: now - 86400_000 * 4,
        hitCount: 204,
      },
      {
        id: 'rule-allow-1',
        domain: 'api.github.com',
        type: 'allow',
        kind: 'exact',
        enabled: true,
        comment: 'Developer workflow essential',
        createdAt: now - 86400_000 * 7,
        hitCount: 54,
      },
    ];

    this.history = [];
    for (let i = 23; i >= 0; i--) {
      const ts = now - i * 10 * 60 * 1000;
      const d = new Date(ts);
      const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const baseTotal = 420 + ((i * 73) % 290);
      const blocked = Math.round(baseTotal * (0.24 + (i % 5) * 0.025));
      const cached = Math.round((baseTotal - blocked) * 0.32);
      const permitted = baseTotal - blocked;
      this.history.push({
        timestamp: ts,
        label,
        total: baseTotal,
        permitted,
        blocked,
        cached,
      });
    }

    this.queries = [];
    for (let i = 47; i >= 0; i--) {
      const sample = QUERY_POOL[i % QUERY_POOL.length];
      const client = CLIENTS[(i * 3) % CLIENTS.length];
      this.recordQuery(sample.domain, sample.queryType, client, sample.gravityBlocked ?? false, now - i * 3200);
    }
  }

  private checkBlockingTimer() {
    if (!this.blocking.enabled && this.disableUntil && Date.now() >= this.disableUntil) {
      this.blocking = { enabled: true, timerSeconds: null, statusText: 'enabled' };
      this.disableUntil = null;
    } else if (!this.blocking.enabled && this.disableUntil) {
      const remaining = Math.max(0, Math.ceil((this.disableUntil - Date.now()) / 1000));
      this.blocking = { enabled: false, timerSeconds: remaining, statusText: 'disabled' };
    }
  }

  private advanceTickIfDue() {
    const now = Date.now();
    if (now - this.lastTickAt < 2000) return;
    this.lastTickAt = now;
    const burstCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < burstCount; i++) {
      const sample = QUERY_POOL[Math.floor(Math.random() * QUERY_POOL.length)];
      const client = CLIENTS[Math.floor(Math.random() * CLIENTS.length)];
      this.recordQuery(sample.domain, sample.queryType, client, sample.gravityBlocked ?? false, now);
    }
  }

  public recordQuery(
    domain: string,
    queryType: string,
    client: ClientDevice,
    gravityBlocked = false,
    timestamp = Date.now()
  ): QueryLogEntry {
    this.checkBlockingTimer();
    this.seq += 1;

    let status: QueryOutcome = 'permitted';
    let statusDetail = 'Forwarded to 1.1.1.1#53';
    let upstream = '1.1.1.1';
    let replyTimeMs = Number((2.1 + Math.random() * 14.5).toFixed(1));

    if (this.blocking.enabled) {
      const evaluation = evaluateDomainAgainstRules(domain, this.rules);
      if (evaluation.matchedRule) {
        evaluation.matchedRule.hitCount += 1;
        if (evaluation.outcome === 'blocked') {
          status = 'blocked';
          statusDetail =
            evaluation.matchedRule.kind === 'regex' ? 'Blocked (Regex filter)' : 'Blocked (Exact denylist)';
          upstream = '0.0.0.0';
          replyTimeMs = Number((0.2 + Math.random() * 0.5).toFixed(1));
        } else {
          status = 'permitted';
          statusDetail = 'Allowed (Local allowlist)';
        }
      } else if (gravityBlocked) {
        status = 'blocked';
        statusDetail = 'Blocked (Gravity list)';
        upstream = '0.0.0.0';
        replyTimeMs = Number((0.2 + Math.random() * 0.4).toFixed(1));
      } else if (Math.random() < 0.28) {
        status = 'cached';
        statusDetail = 'Answered from DNS cache';
        upstream = 'cache';
        replyTimeMs = Number((0.3 + Math.random() * 0.6).toFixed(1));
      }
    } else {
      statusDetail = 'Forwarded (Blocking paused)';
    }

    const entry: QueryLogEntry = {
      id: `q-${this.seq}`,
      timestamp,
      domain: domain.toLowerCase(),
      queryType,
      clientIp: client.ip,
      clientName: client.name,
      status,
      statusDetail,
      replyTimeMs,
      upstream,
    };

    this.queries.unshift(entry);
    if (this.queries.length > 200) {
      this.queries.length = 200;
    }

    const latestBucket = this.history[this.history.length - 1];
    if (latestBucket) {
      latestBucket.total += 1;
      if (status === 'blocked') {
        latestBucket.blocked += 1;
      } else {
        latestBucket.permitted += 1;
        if (status === 'cached') {
          latestBucket.cached += 1;
        }
      }
    }

    return entry;
  }

  public getSnapshot(): TelemetrySnapshot {
    this.checkBlockingTimer();
    this.advanceTickIfDue();

    const totalQueries = this.history.reduce((acc, b) => acc + b.total, 0);
    const blockedQueries = this.history.reduce((acc, b) => acc + b.blocked, 0);
    const queriesCached = this.history.reduce((acc, b) => acc + b.cached, 0);
    const queriesForwarded = Math.max(0, totalQueries - blockedQueries - queriesCached);
    const percentBlocked = totalQueries > 0 ? Number(((blockedQueries / totalQueries) * 100).toFixed(1)) : 0;

    const avgLatencyMs =
      this.queries.length > 0
        ? Number((this.queries.reduce((acc, q) => acc + q.replyTimeMs, 0) / this.queries.length).toFixed(1))
        : 0;

    const blockedMap = new Map<string, number>();
    const permittedMap = new Map<string, number>();
    const clientMap = new Map<string, { ip: string; name: string; count: number }>();

    for (const q of this.queries) {
      const clientStat = clientMap.get(q.clientIp) ?? { ip: q.clientIp, name: q.clientName, count: 0 };
      clientStat.count += 1;
      clientMap.set(q.clientIp, clientStat);

      if (q.status === 'blocked') {
        blockedMap.set(q.domain, (blockedMap.get(q.domain) ?? 0) + 1);
      } else {
        permittedMap.set(q.domain, (permittedMap.get(q.domain) ?? 0) + 1);
      }
    }

    return {
      summary: {
        totalQueries,
        blockedQueries,
        percentBlocked,
        domainsOnBlocklist: this.domainsOnBlocklist + this.rules.filter((r) => r.enabled && r.type === 'deny').length,
        activeClients: clientMap.size,
        queriesCached,
        queriesForwarded,
        avgLatencyMs,
        blocking: { ...this.blocking },
        updatedAt: Date.now(),
      },
      history: this.history.map((b) => ({ ...b })),
      topBlocked: Array.from(blockedMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([domain, count]) => ({ domain, count })),
      topPermitted: Array.from(permittedMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([domain, count]) => ({ domain, count })),
      topClients: Array.from(clientMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      recentQueries: this.queries.slice(0, 100).map((q) => ({ ...q })),
      rules: this.rules.map((r) => ({ ...r })),
    };
  }

  public setBlocking(enabled: boolean, timerSeconds: number | null = null): BlockingState {
    if (enabled) {
      this.disableUntil = null;
      this.blocking = { enabled: true, timerSeconds: null, statusText: 'enabled' };
    } else {
      this.disableUntil = timerSeconds && timerSeconds > 0 ? Date.now() + timerSeconds * 1000 : null;
      this.blocking = { enabled: false, timerSeconds, statusText: 'disabled' };
    }
    return { ...this.blocking };
  }

  public addRule(domain: string, type: RuleType, kind: RuleKind, comment = ''): DomainRule {
    const validation = validateDomainInput(domain, kind);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Invalid domain rule.');
    }

    const existing = this.rules.find(
      (r) => r.domain.toLowerCase() === validation.normalized.toLowerCase() && r.type === type && r.kind === kind
    );
    if (existing) {
      existing.enabled = true;
      if (comment.trim()) existing.comment = comment.trim();
      return { ...existing };
    }

    const created: DomainRule = {
      id: `rule-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      domain: validation.normalized,
      type,
      kind,
      enabled: true,
      comment: comment.trim() || (kind === 'regex' ? 'Custom regex filter' : 'Custom literal rule'),
      createdAt: Date.now(),
      hitCount: 0,
    };

    this.rules.unshift(created);
    return { ...created };
  }

  public toggleRule(id: string, enabled: boolean): DomainRule {
    const found = this.rules.find((r) => r.id === id);
    if (!found) {
      throw new Error('Rule not found.');
    }
    found.enabled = enabled;
    return { ...found };
  }

  public deleteRule(id: string): void {
    const idx = this.rules.findIndex((r) => r.id === id);
    if (idx === -1) {
      throw new Error('Rule not found.');
    }
    this.rules.splice(idx, 1);
  }

  public simulateQuery(domain: string, clientIp?: string): QueryLogEntry {
    const validation = validateDomainInput(domain, 'exact');
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Invalid test domain.');
    }
    const client = CLIENTS.find((c) => c.ip === clientIp) ?? CLIENTS[0];
    return this.recordQuery(validation.normalized, 'HTTPS', client, false, Date.now());
  }
}

export const piholeSandbox = new MobilePiHoleSandbox();
