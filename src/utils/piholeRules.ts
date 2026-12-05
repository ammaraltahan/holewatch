import type { DomainRule, QueryLogEntry, QueryOutcome, RuleKind } from '../types/models';

/** How each rule kind is named in the UI. */
export const RULE_KIND_LABELS: Record<RuleKind, { label: string; filter: string; badge: string; placeholder: string }> = {
  exact: { label: 'Exact Domain', filter: 'Exact', badge: 'EXACT', placeholder: 'tracker.example.com' },
  subdomains: { label: 'Domain + Subdomains', filter: 'Domain', badge: '+ SUBDOMAINS', placeholder: 'example.com' },
  regex: { label: 'Regex Pattern', filter: 'Regex', badge: 'REGEX', placeholder: '^telemetry(-v[0-9]+)?\\.' },
};

const LITERAL_DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function validateDomainInput(
  rawInput: string,
  kind: RuleKind
): { valid: boolean; normalized: string; error?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: kind === 'regex' ? 'Enter a regular expression pattern.' : 'Enter a domain name (e.g. ads.example.com).',
    };
  }

  if (kind === 'exact' || kind === 'subdomains') {
    const lower = trimmed.toLowerCase().replace(/\.+$/, '');
    if (/\s/.test(lower)) {
      return { valid: false, normalized: lower, error: 'Domain names cannot contain spaces.' };
    }
    if (!LITERAL_DOMAIN_REGEX.test(lower)) {
      return {
        valid: false,
        normalized: lower,
        error: 'Enter a valid domain such as tracker.example.com.',
      };
    }
    return { valid: true, normalized: lower };
  }

  try {
    new RegExp(trimmed, 'i');
    return { valid: true, normalized: trimmed };
  } catch (err) {
    return {
      valid: false,
      normalized: trimmed,
      error: err instanceof Error ? `Invalid regex: ${err.message}` : 'Invalid regular expression syntax.',
    };
  }
}

export function matchesDomainRule(domain: string, rule: DomainRule): boolean {
  if (!rule.enabled) return false;
  const normalizedDomain = domain.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalizedDomain) return false;

  if (rule.kind === 'exact') {
    return normalizedDomain === rule.domain.trim().toLowerCase();
  }
  if (rule.kind === 'subdomains') {
    const ruleDomain = rule.domain.trim().toLowerCase();
    return normalizedDomain === ruleDomain || normalizedDomain.endsWith(`.${ruleDomain}`);
  }
  try {
    return new RegExp(rule.domain, 'i').test(normalizedDomain);
  } catch {
    return false;
  }
}

export function evaluateDomainAgainstRules(
  domain: string,
  rules: DomainRule[]
): { outcome: 'blocked' | 'permitted'; reason: string; matchedRule: DomainRule | null } {
  const groups: Array<{ type: 'allow' | 'deny'; kind: RuleKind; label: string }> = [
    { type: 'allow', kind: 'exact', label: 'Exact allowlist' },
    { type: 'allow', kind: 'subdomains', label: 'Domain allowlist' },
    { type: 'allow', kind: 'regex', label: 'Regex allowlist' },
    { type: 'deny', kind: 'exact', label: 'Exact denylist' },
    { type: 'deny', kind: 'subdomains', label: 'Domain denylist' },
    { type: 'deny', kind: 'regex', label: 'Regex denylist' },
  ];

  for (const group of groups) {
    const match = rules.find(
      (r) => r.enabled && r.type === group.type && r.kind === group.kind && matchesDomainRule(domain, r)
    );
    if (match) {
      return {
        outcome: group.type === 'allow' ? 'permitted' : 'blocked',
        reason: `${group.label}: ${match.domain}`,
        matchedRule: match,
      };
    }
  }

  return { outcome: 'permitted', reason: 'No matching local rule (forwarded upstream)', matchedRule: null };
}

export function suggestRegexFromDomain(domain: string, scope: 'exact' | 'subdomains' = 'subdomains'): string {
  const clean = domain.trim().toLowerCase().replace(/\.+$/, '');
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (scope === 'exact') return `^${escaped}$`;
  const parts = clean.split('.');
  const root = parts.length >= 2 ? parts.slice(-2).join('.') : clean;
  const escapedRoot = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `(^|\\.)${escapedRoot}$`;
}

export function filterQueries(
  queries: QueryLogEntry[],
  options: { search: string; status: 'all' | QueryOutcome }
): QueryLogEntry[] {
  const needle = options.search.trim().toLowerCase();
  return queries.filter((entry) => {
    if (options.status !== 'all' && entry.status !== options.status) return false;
    if (!needle) return true;
    return (
      entry.domain.toLowerCase().includes(needle) ||
      entry.clientName.toLowerCase().includes(needle) ||
      entry.clientIp.toLowerCase().includes(needle)
    );
  });
}

export function validateConnectionUrl(url: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Enter your server URL (e.g. http://192.168.1.10).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalized: trimmed, error: 'URL must start with http:// or https://.' };
    }
    return { valid: true, normalized: trimmed };
  } catch {
    return { valid: false, normalized: trimmed, error: 'Enter a valid URL including http:// or https://.' };
  }
}

/** Formats a count with thousands separators; `null` (not reported by the server) shows as a dash. */
export function formatNumber(n: number | null): string {
  if (n === null) return '—';
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatRelativeTime(ts: number, now = Date.now()): string {
  const sec = Math.max(0, Math.floor((now - ts) / 1000));
  if (sec < 5) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}
