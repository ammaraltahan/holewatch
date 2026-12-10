import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCleaner } from './cleaner.mjs';

test('replaces addresses, device names and domains consistently', () => {
  const clean = createCleaner();
  const out = clean({
    queries: [
      { id: 7, domain: 'private-bank.com', status: 'GRAVITY', type: 'A', client: { ip: '10.0.0.5', name: 'alices-phone' } },
      { id: 8, domain: 'private-bank.com', status: 'CACHE', type: 'AAAA', client: { ip: 'fd00::5', name: 'alices-phone.lan' } },
    ],
  });
  const [a, b] = out.queries;
  assert.equal(a.domain, 'domain-1.example');
  assert.equal(b.domain, a.domain);
  assert.equal(a.client.ip, '192.0.2.1');
  assert.equal(b.client.ip, '2001:db8::1');
  assert.equal(a.client.name, 'device-1');
  assert.deepEqual([a.id, a.status, a.type], [7, 'GRAVITY', 'A']);
});

test('removes credentials', () => {
  const out = createCleaner()({ session: { sid: 'abc123', csrf: 'def456', validity: 300 }, password: 'hunter2', app_pwhash: 'x' });
  assert.deepEqual(out, { session: { sid: '[removed]', csrf: '[removed]', validity: 300 }, password: '[removed]', app_pwhash: '[removed]' });
});

test('replaces strings in fields it does not know', () => {
  const out = createCleaner()({ brand_new_field: "Alice's laptop", note: 'call me on 555 0100' });
  assert.deepEqual(out, { brand_new_field: 'text-1', note: 'text-2' });
});

test('cleans keys that are domains or addresses', () => {
  const out = createCleaner()({ top_blocked_domains: [{ 'tracker.net': 4 }], top_clients: [{ '192.168.1.9': 2 }] });
  assert.deepEqual(out, { top_blocked_domains: [{ 'domain-1.example': 4 }], top_clients: [{ '192.0.2.1': 2 }] });
});

test('keeps rule syntax while replacing what is in it', () => {
  const out = createCleaner()({
    user_rules: ['! for the kids tablet', '||games.com^', "@@school.org$client='Kids Tablet',important", '/^secret-[0-9]+/', '0.0.0.0 nas.home.arpa'],
  });
  assert.deepEqual(out.user_rules, [
    '! text-1',
    '||domain-1.example^',
    '@@domain-2.example$client=device-1,important',
    'text-2',
    'text-3',
  ]);
});

test('keeps the tags and test domain the script creates', () => {
  const out = createCleaner()({
    user_rules: ['! holewatch-phase0:1760000000', '@@phase0.holewatch.example'],
    comment: 'holewatch-temp:ab12:1760000000',
  });
  assert.deepEqual(out.user_rules, ['! holewatch-phase0:1760000000', '@@phase0.holewatch.example']);
  assert.equal(out.comment, 'holewatch-temp:ab12:1760000000');
});

test('keeps versions and timestamps only in their expected format', () => {
  const clean = createCleaner();
  assert.deepEqual(clean({ version: 'v0.107.55', time: '2026-12-09T10:00:00.123456789Z' }), {
    version: 'v0.107.55',
    time: '2026-12-09T10:00:00.123456789Z',
  });
  assert.deepEqual(clean({ version: 'my.server.lan' }), { version: 'domain-1.example' });
});
