/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DomainRule } from '../types/pihole';
import {
  evaluateDomainAgainstRules,
  filterQueries,
  matchesDomainRule,
  suggestRegexFromDomain,
  validateConnectionUrl,
  validateDomainInput,
} from './piholeRules';

test('mobile validateDomainInput validates literal domains and regex syntax', () => {
  const exactOk = validateDomainInput('Tracking.Example.COM.', 'exact');
  assert.equal(exactOk.valid, true);
  assert.equal(exactOk.normalized, 'tracking.example.com');

  const exactBad = validateDomainInput('invalid domain', 'exact');
  assert.equal(exactBad.valid, false);

  const regexOk = validateDomainInput('^ad[sx]?[0-9]*\\.', 'regex');
  assert.equal(regexOk.valid, true);

  const regexBad = validateDomainInput('^(unclosed', 'regex');
  assert.equal(regexBad.valid, false);
});

test('mobile evaluateDomainAgainstRules prioritizes exact allowlist over regex denylist', () => {
  const rules: DomainRule[] = [
    {
      id: '1',
      domain: '^api\\.',
      type: 'deny',
      kind: 'regex',
      enabled: true,
      comment: '',
      createdAt: 0,
      hitCount: 0,
    },
    {
      id: '2',
      domain: 'api.github.com',
      type: 'allow',
      kind: 'exact',
      enabled: true,
      comment: '',
      createdAt: 0,
      hitCount: 0,
    },
  ];

  assert.equal(matchesDomainRule('api.tracker.io', rules[0]), true);
  const allowed = evaluateDomainAgainstRules('api.github.com', rules);
  assert.equal(allowed.outcome, 'permitted');
  const blocked = evaluateDomainAgainstRules('api.telemetry.net', rules);
  assert.equal(blocked.outcome, 'blocked');
});

test('mobile helpers validate URLs, suggest regexes, and filter queries', () => {
  assert.equal(suggestRegexFromDomain('ads.metrics.example.com', 'subdomains'), '(^|\\.)example\\.com$');
  assert.equal(validateConnectionUrl('http://192.168.1.50/').normalized, 'http://192.168.1.50');
  assert.equal(validateConnectionUrl('192.168.1.50').valid, false);

  const filtered = filterQueries(
    [
      {
        id: '1',
        timestamp: 1,
        domain: 'ads.doubleclick.net',
        queryType: 'A',
        clientIp: '192.168.1.22',
        clientName: 'iPhone',
        status: 'blocked',
        statusDetail: 'Blocked',
        replyTimeMs: 0.3,
        upstream: '0.0.0.0',
      },
      {
        id: '2',
        timestamp: 2,
        domain: 'api.github.com',
        queryType: 'HTTPS',
        clientIp: '192.168.1.14',
        clientName: 'MacBook',
        status: 'permitted',
        statusDetail: 'Forwarded',
        replyTimeMs: 4.1,
        upstream: '1.1.1.1',
      },
    ],
    { search: 'doubleclick', status: 'blocked' }
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.id, '1');
});
