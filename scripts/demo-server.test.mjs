/**
 * The demo server has to behave like the real servers where HoleWatch depends on
 * it. Each test follows a finding in docs/API-VERIFICATION.md.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDemoServer } from './demo-server.mjs';

const server = createDemoServer();
let base;
let piholeHeaders;
const adguardHeaders = { Authorization: `Basic ${Buffer.from('admin:demo').toString('base64')}` };

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/auth`, { method: 'POST', body: JSON.stringify({ password: 'demo' }) });
  piholeHeaders = { 'X-FTL-SID': (await login.json()).session.sid };
});
after(() => server.close());

async function call(headers, path, method = 'GET', body) {
  const response = await fetch(`${base}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  const isJson = response.headers.get('content-type')?.includes('json');
  return { status: response.status, data: isJson ? JSON.parse(text) : text };
}
const pihole = (path, method, body) => call(piholeHeaders, path, method, body);
const adguard = (path, method, body) => call(adguardHeaders, path, method, body);

const PHONE = '192.168.1.42';

test('Pi-hole filters the query log by device and time', async () => {
  const all = (await pihole(`/api/queries?client_ip=${PHONE}&length=-1`)).data.queries;
  assert.ok(all.length > 100);
  assert.ok(all.every((q) => q.client.ip === PHONE));

  // A window between two real queries, well inside the log.
  const [until, from] = [all[10].time, all[60].time];
  const inWindow = (await pihole(`/api/queries?client_ip=${PHONE}&from=${from}&until=${until}&length=-1`)).data;
  assert.deepEqual(inWindow.queries.map((q) => q.id), all.slice(10, 61).map((q) => q.id));
  assert.equal(inWindow.recordsFiltered, 51);
});

test('Pi-hole ignores a "client" parameter and treats * as a wildcard', async () => {
  const ignored = (await pihole(`/api/queries?client=${PHONE}&length=200`)).data.queries;
  assert.ok(new Set(ignored.map((q) => q.client.ip)).size > 1);
  const wild = (await pihole('/api/queries?client_ip=192.168.1.4*&length=200')).data.queries;
  assert.deepEqual([...new Set(wild.map((q) => q.client.ip))].sort(), ['192.168.1.42', '192.168.1.43']);
});

test('Pi-hole pages stay put when the cursor is sent back', async () => {
  const first = (await pihole('/api/queries?length=10')).data;
  const older = `/api/queries?length=10&start=10&cursor=${first.cursor - 5}`;
  const page = (await pihole(older)).data.queries;
  assert.equal(page[0].id, first.cursor - 15);
});

test('Pi-hole refuses a duplicate rule, and an update without the comment erases it', async () => {
  const path = '/api/domains/allow/exact';
  const domain = 'tagged.holewatch.example';
  const find = async () => (await pihole('/api/domains')).data.domains.find((d) => d.domain === domain);

  assert.equal((await pihole(path, 'POST', { domain, comment: 'first' })).status, 201);
  const again = await pihole(path, 'POST', { domain, comment: 'second' });
  assert.equal(again.status, 400);
  assert.equal(again.data.error.hint, 'The item is already present');
  assert.equal((await find()).comment, 'first');

  assert.equal((await pihole(`${path}/${domain}`, 'PUT', { enabled: true })).status, 200);
  assert.equal((await find()).comment, null);

  assert.equal((await pihole(`${path}/${domain}`, 'DELETE')).status, 204);
  assert.equal((await pihole(`${path}/${domain}`, 'DELETE')).status, 404);
});

test('both servers report that per-device data is being kept', async () => {
  assert.equal((await pihole('/api/config/misc/privacylevel')).data.config.misc.privacylevel, 0);
  const config = (await adguard('/control/querylog/config')).data;
  assert.equal(config.enabled, true);
  assert.equal(config.anonymize_client_ip, false);
});

test('AdGuard Home search matches part of an address unless quoted', async () => {
  const clients = async (search) => {
    const query = new URLSearchParams({ search, limit: '1000' });
    const { data } = (await adguard(`/control/querylog?${query}`)).data;
    return [...new Set(data.map((entry) => entry.client))].sort();
  };
  assert.deepEqual(await clients('192.168.1.4'), ['192.168.1.42', '192.168.1.43']);
  assert.deepEqual(await clients('"192.168.1.4"'), []);
  assert.deepEqual(await clients(`"${PHONE}"`), [PHONE]);
});

test('AdGuard Home pages with offset, and older_than excludes the boundary', async () => {
  const log = async (query) => (await adguard(`/control/querylog?search=%22${PHONE}%22&${query}`)).data;
  const twenty = (await log('limit=20')).data;
  // New queries only arrive at the front, so compare by time rather than position.
  const second = await log(`limit=10&older_than=${encodeURIComponent(twenty[9].time)}`);
  assert.deepEqual(second.data, twenty.slice(10));
  assert.equal(second.oldest, twenty[19].time);

  const offset = (await log('limit=10&offset=10')).data;
  assert.equal(offset.length, 10);
  assert.ok(offset[0].time <= twenty[0].time);
});

test('AdGuard Home reports no custom rules as null', async () => {
  const before = (await adguard('/control/filtering/status')).data.user_rules;
  await adguard('/control/filtering/set_rules', 'POST', { rules: [] });
  assert.equal((await adguard('/control/filtering/status')).data.user_rules, null);
  await adguard('/control/filtering/set_rules', 'POST', { rules: before });
});
