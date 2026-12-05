/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateDomainAgainstRules } from '../../utils/piholeRules';
import { addRuleLine, formatRule, parseRuleLine, parseRuleList, removeRuleLine } from './rules';

test('parses the rule lines the app can show', () => {
  assert.deepEqual(parseRuleLine('||ads.example.com^'), {
    id: '||ads.example.com^',
    domain: 'ads.example.com',
    type: 'deny',
    kind: 'subdomains',
    enabled: true,
    createdAt: null,
  });
  assert.equal(parseRuleLine('@@good.example.com')?.type, 'allow');
  assert.equal(parseRuleLine('@@good.example.com')?.kind, 'exact');
  assert.equal(parseRuleLine('|exact.example.com^')?.kind, 'exact');
  assert.equal(parseRuleLine('@@||x.com^')?.kind, 'subdomains');
  assert.equal(parseRuleLine('/^ads?\./')?.domain, '^ads?\.');
  assert.equal(parseRuleLine('0.0.0.0 hosts.example.com')?.domain, 'hosts.example.com');
});

test('skips lines the app cannot represent', () => {
  for (const line of ['', '! comment', '# comment', 'x.com$important', '||*.x.com^', 'ads', '||x.com^|']) {
    assert.equal(parseRuleLine(line), null, line);
  }
});

test('formats rules in AdGuard syntax', () => {
  assert.equal(formatRule({ domain: 'a.com', type: 'deny', kind: 'exact' }), 'a.com');
  assert.equal(formatRule({ domain: 'a.com', type: 'allow', kind: 'subdomains' }), '@@||a.com^');
  assert.equal(formatRule({ domain: '^a', type: 'allow', kind: 'regex' }), '@@/^a/');
});

test('comments above a rule are kept with it', () => {
  const rules = parseRuleList(['! note for x', 'x.com', 'y.com']);
  assert.equal(rules[0].comment, 'note for x');
  assert.equal(rules[1].comment, '');
  assert.deepEqual(addRuleLine(['a'], 'b', 'why\nnot'), ['a', '! why not', 'b']);
  assert.deepEqual(addRuleLine(['a', 'b'], 'b', ''), ['a', 'b']);
  assert.deepEqual(removeRuleLine(['a', '! about b', 'b', 'c'], 'b'), ['a', 'c']);
  assert.deepEqual(removeRuleLine(['a', 'c'], 'b'), ['a', 'c']);
});

test('subdomain rules in the match tester', () => {
  const rules = parseRuleList(['||example.com^', '@@ok.example.com']);
  assert.equal(evaluateDomainAgainstRules('deep.ads.example.com', rules).outcome, 'blocked');
  assert.equal(evaluateDomainAgainstRules('example.com', rules).outcome, 'blocked');
  assert.equal(evaluateDomainAgainstRules('notexample.com', rules).outcome, 'permitted');
  assert.equal(evaluateDomainAgainstRules('ok.example.com', rules).outcome, 'permitted');
});
