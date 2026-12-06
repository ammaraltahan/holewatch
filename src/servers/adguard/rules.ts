import type { DomainRule, RuleKind, RuleType } from '../../types/models';

/**
 * Maps AdGuard Home custom filtering rules (one rule per line, AdGuard DNS
 * filtering syntax) to and from the app's DomainRule model.
 *
 *   example.org          exact      (the domain only)
 *   ||example.org^       subdomains (the domain and all subdomains)
 *   /ads?\./             regex
 *   @@<any of the above> allow instead of block
 *
 * Also understood when reading: `|example.org^` and hosts-style
 * `0.0.0.0 example.org` (both exact). Lines that don't fit, such as rules
 * with `$` modifiers, are not shown in the app but are always preserved
 * when the list is written back.
 */

const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const HOSTS_LINE = /^(?:0\.0\.0\.0|127\.0\.0\.1|::|::1)\s+(\S+)$/;

function isComment(line: string): boolean {
  return line.startsWith('!') || line.startsWith('#');
}

function parsePattern(pattern: string): { kind: RuleKind; domain: string } | null {
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
    return { kind: 'regex', domain: pattern.slice(1, -1) };
  }
  const subdomains = pattern.match(/^\|\|([^|^*]+)\^$/);
  if (subdomains && DOMAIN.test(subdomains[1])) return { kind: 'subdomains', domain: subdomains[1].toLowerCase() };

  const anchored = pattern.match(/^\|([^|^*]+)\^$/);
  if (anchored && DOMAIN.test(anchored[1])) return { kind: 'exact', domain: anchored[1].toLowerCase() };

  if (DOMAIN.test(pattern)) return { kind: 'exact', domain: pattern.toLowerCase() };
  return null;
}

/** Parses one rule line, or returns null if the app can't represent it. */
export function parseRuleLine(line: string): Omit<DomainRule, 'comment'> | null {
  const text = line.trim();
  if (!text || isComment(text) || text.includes('$')) return null;

  const hosts = text.match(HOSTS_LINE);
  if (hosts) {
    return DOMAIN.test(hosts[1])
      ? { id: text, domain: hosts[1].toLowerCase(), type: 'deny', kind: 'exact', enabled: true, createdAt: null }
      : null;
  }

  const allow = text.startsWith('@@');
  const parsed = parsePattern(allow ? text.slice(2) : text);
  if (!parsed) return null;
  return { id: text, ...parsed, type: allow ? 'allow' : 'deny', enabled: true, createdAt: null };
}

/** Parses a whole custom-rules list. A `!` comment directly above a rule becomes its comment. */
export function parseRuleList(lines: string[]): DomainRule[] {
  const rules: DomainRule[] = [];
  lines.forEach((line, index) => {
    const rule = parseRuleLine(line);
    if (!rule) return;
    const previous = index > 0 ? lines[index - 1].trim() : '';
    const comment = previous.startsWith('!') ? previous.slice(1).trim() : '';
    rules.push({ ...rule, comment });
  });
  return rules;
}

/** Formats a rule as an AdGuard filtering rule line. */
export function formatRule(rule: { domain: string; type: RuleType; kind: RuleKind }): string {
  const pattern =
    rule.kind === 'regex' ? `/${rule.domain}/` : rule.kind === 'subdomains' ? `||${rule.domain}^` : rule.domain;
  return rule.type === 'allow' ? `@@${pattern}` : pattern;
}

/** Returns the list with a rule (and optional `!` comment line) appended, unless it's already there. */
export function addRuleLine(lines: string[], rule: string, comment: string): string[] {
  if (lines.some((line) => line.trim() === rule)) return lines;
  const cleanComment = comment.replace(/[\r\n]+/g, ' ').trim();
  return cleanComment ? [...lines, `! ${cleanComment}`, rule] : [...lines, rule];
}

/** Returns the list without the rule line `id`, and without the `!` comment directly above it. */
export function removeRuleLine(lines: string[], id: string): string[] {
  const index = lines.findIndex((line) => line.trim() === id);
  if (index === -1) return lines;
  const hasComment = index > 0 && lines[index - 1].trim().startsWith('!');
  return lines.filter((_, i) => i !== index && !(hasComment && i === index - 1));
}
