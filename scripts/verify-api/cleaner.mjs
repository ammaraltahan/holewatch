/**
 * Cleans API responses before they're saved as captures.
 *
 * Captures from a real server hold device names, addresses and every domain the
 * household looked up, and captures end up in the repository. So this fails
 * closed: a string is kept only when it's known to be harmless, and everything
 * else is replaced. Field names, numbers, booleans and the shape of the response
 * are kept, which is what the captures are for.
 *
 * The same value always gets the same replacement within one cleaner, so
 * relationships (which device asked for which domain) stay visible.
 */
import { isIP } from 'node:net';

/** Fields that hold credentials. Their value is dropped whatever it looks like. */
const SECRET_KEYS = /pass|sid$|^csrf$|token|secret|totp|hash|^key_pem$|private_key/i;

/** Fields holding fixed words such as `FORWARDED`, `A` or `NotFilteredNotFound`. */
const WORD_KEYS = new Set(['type', 'status', 'reason', 'kind', 'class', 'dnssec', 'blocking', 'time_units']);
const WORD = /^[A-Za-z0-9_-]{0,64}$/;

/** Fields whose value is kept only when it has exactly the expected format. */
const FORMATTED_KEYS = {
  version: /^v?\d+(\.\d+)+(-[A-Za-z0-9.]+)?$/,
  time: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/,
  oldest: /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d))?$/,
  elapsedMs: /^\d+(\.\d+)?$/,
  // Where AdGuard Home learned about a client.
  source: /^(ARP|DHCP|rDNS|WHOIS|etc\/hosts)$/,
};

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z][a-z0-9-]{0,61}\.?$/i;
/** Rules and domains the verification script creates itself, safe to keep. */
const OWN_TAG = /^holewatch-(phase0|temp):[A-Za-z0-9:_-]+$/;
const OWN_DOMAIN = /(^|\.)holewatch\.example$/i;
/** An AdGuard Home rule made of one plain domain, with optional `@@`, `||`, `^` and modifiers. */
const SIMPLE_RULE = /^(@@)?(\|\|)?([a-z0-9_.-]+)(\^)?(\$.+)?$/i;

export function createCleaner() {
  const replacements = new Map();
  const counters = {};

  /** The replacement for `value`, numbered within its category. */
  function replace(category, value, format) {
    const id = `${category}:${value.toLowerCase()}`;
    if (!replacements.has(id)) {
      counters[category] = (counters[category] ?? 0) + 1;
      replacements.set(id, format(counters[category]));
    }
    return replacements.get(id);
  }

  // Documentation ranges (RFC 5737, RFC 3849, RFC 7042): never a real device.
  const ipv4 = (v) => replace('ipv4', v, (n) => `192.0.2.${((n - 1) % 254) + 1}`);
  const ipv6 = (v) => replace('ipv6', v, (n) => `2001:db8::${n.toString(16)}`);
  const mac = (v) => replace('mac', v, (n) => `00:00:5e:00:53:${(n % 256).toString(16).padStart(2, '0')}`);
  const device = (v) => replace('device', v, (n) => `device-${n}`);
  const domain = (v) => (OWN_DOMAIN.test(v) ? v : replace('domain', v, (n) => `domain-${n}.example`));
  const text = (v) => replace('text', v, (n) => `text-${n}`);

  /** Addresses, MACs and domains are recognised by their shape; null for anything else. */
  function byShape(value) {
    if (isIP(value) === 4) return ipv4(value);
    if (isIP(value) === 6) return ipv6(value);
    if (MAC.test(value)) return mac(value);
    if (DOMAIN.test(value)) return domain(value);
    return null;
  }

  /** One line of AdGuard Home's custom rules, keeping its syntax where it's simple. */
  function rule(line) {
    if (line === '') return line;
    if (line.startsWith('!') || line.startsWith('#')) {
      const comment = line.slice(1).trim();
      return OWN_TAG.test(comment) ? line : `${line[0]} ${text(comment)}`;
    }
    const match = line.match(SIMPLE_RULE);
    if (!match || !(DOMAIN.test(match[3]) || isIP(match[3]))) return text(line);
    const [, allow = '', anchor = '', host, end = '', modifiers = ''] = match;
    const cleanedModifiers = modifiers.replace(
      /(client=)([^,]+)/g,
      (_all, name, value) => `${name}${byShape(value.replace(/^['"]|['"]$/g, '')) ?? device(value)}`
    );
    // Other modifiers can carry names or addresses too, so keep only the ones without a value.
    const safeModifiers = cleanedModifiers
      .slice(1)
      .split(',')
      .filter(Boolean)
      .map((m) => (m.startsWith('client=') || !m.includes('=') ? m : `${m.split('=')[0]}=${text(m)}`))
      .join(',');
    return `${allow}${anchor}${byShape(host)}${end}${safeModifiers ? `$${safeModifiers}` : ''}`;
  }

  function string(value, key, parent) {
    if (SECRET_KEYS.test(key)) return '[removed]';
    if (value === '' || OWN_TAG.test(value)) return value;
    if (key === 'user_rules' || (key === 'text' && parent === 'rules')) return rule(value);
    if (WORD_KEYS.has(key) && WORD.test(value)) return value;
    if (Object.hasOwn(FORMATTED_KEYS, key) && FORMATTED_KEYS[key].test(value)) return value;
    const shaped = byShape(value);
    if (shaped) return shaped;
    // A device name has no dots, so it can't be told apart by shape.
    if (key === 'name') return device(value);
    return text(value);
  }

  function walk(value, key, parent) {
    if (typeof value === 'string') return string(value, key, parent);
    if (Array.isArray(value)) return value.map((item) => walk(item, key, parent));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => {
          // AdGuard Home's top lists use the domain or address itself as the key.
          const cleanedKey = byShape(k) ?? k;
          return [cleanedKey, SECRET_KEYS.test(k) && v !== null ? '[removed]' : walk(v, k, key)];
        })
      );
    }
    return value;
  }

  return (response) => walk(response, '', '');
}
