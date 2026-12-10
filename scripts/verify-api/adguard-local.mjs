/**
 * Answers Phase 0 questions 1, 3, 5 and 6 on a real AdGuard Home that it starts
 * itself, in a temporary folder, with known traffic from several loopback
 * addresses. It changes that throwaway instance freely and never touches another.
 *
 * Needs Linux (or WSL). AdGuard Home insists on being root on first start, so run
 * it in a user namespace, which also cuts off the real network:
 *
 *   unshare --user --map-root-user --net bash -c \
 *     "ip link set lo up; node scripts/verify-api/adguard-local.mjs /path/to/AdGuardHome"
 *
 * Add `--out docs/api-captures/adguard-<version>` to save cleaned responses.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { verify } from '../verify-api.mjs';
import { lookup, startFakeUpstream } from './local-dns.mjs';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const binary = positionals[0];
if (!binary) throw new Error('Give the path to the AdGuardHome binary.');

const WEB = 'http://127.0.0.1:3333';
const DNS = '127.0.0.1:5353';
const USERNAME = 'admin';
const PASSWORD = 'holewatch-local-test'; // for the throwaway instance only
const HEADERS = {
  Authorization: `Basic ${Buffer.from(`${USERNAME}:${PASSWORD}`).toString('base64')}`,
  'Content-Type': 'application/json',
};

async function api(path, body, method = body ? 'POST' : 'GET') {
  const response = await fetch(`${WEB}${path}`, { method, headers: HEADERS, body: body && JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text.trim()}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

let failures = 0;
/** A behaviour HoleWatch will rely on. A failure means a new version changed it. */
function check(question, description, ok, detail = '') {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  question ${question}: ${description}${detail ? ` (${detail})` : ''}`);
}
/** Something observed that isn't pass or fail. */
function note(question, description) {
  console.log(`  note  question ${question}: ${description}`);
}

const queryLog = (params) => api(`/control/querylog?${new URLSearchParams(params)}`);
const entryKey = (e) => `${e.time}|${e.client}|${e.question.name}|${e.question.type}`;

/** Reads the whole log in pages. `next` returns the parameters for the following page, or null. */
async function readAll(pageSize, next, extra = {}) {
  const seen = new Set();
  let params = { limit: pageSize, ...extra };
  for (let page = 0; params && page < 200; page += 1) {
    const response = await queryLog(params);
    response.data.forEach((e) => seen.add(entryKey(e)));
    params = response.data.length ? next(params, response) : null;
  }
  return seen;
}
const byOlderThan = (params, response) => (response.oldest ? { ...params, older_than: response.oldest } : null);
const byOffset = (params, response) =>
  response.data.length === params.limit ? { ...params, offset: (params.offset ?? 0) + params.limit } : null;

async function question6() {
  const config = await api('/control/querylog/config');
  check(6, 'the query log is on by default', config.enabled === true);
  check(6, 'client addresses are not anonymised by default', config.anonymize_client_ip === false);
  note(6, `default retention is ${config.interval / 86_400_000} days`);

  const update = (changes) => api('/control/querylog/config/update', { ...config, ...changes }, 'PUT');
  await update({ anonymize_client_ip: true });
  await lookup(DNS, '127.0.0.2', 'anon.holewatch.example');
  await sleep(300);
  const [entry] = (await queryLog({ limit: 1 })).data;
  check(6, 'anonymising hides which device asked', entry.client !== '127.0.0.2', `127.0.0.2 shows as ${entry.client}`);

  await update({ enabled: false });
  await lookup(DNS, '127.0.0.2', 'while-off.holewatch.example');
  await sleep(300);
  const [newest] = (await queryLog({ limit: 1 })).data;
  check(6, 'nothing is logged while the log is off', newest.question.name !== 'while-off.holewatch.example');
  await update({});
}

async function question1() {
  await api('/control/querylog_clear', {});
  // More than the 1000 entries AdGuard Home holds in memory, so pages cross into the log file.
  const clients = ['127.0.0.1', '127.0.0.10', '127.0.0.100', '127.0.0.2'];
  const total = 2600;
  for (let i = 0; i < total; i += 50) {
    await Promise.all(
      Array.from({ length: 50 }, (_, j) => lookup(DNS, clients[(i + j) % 4], `q${i + j}.traffic.holewatch.example`))
    );
  }
  await sleep(1500);

  const everything = (await queryLog({ limit: 100_000 })).data;
  check(1, 'one request can return the whole log', everything.length === total, `${everything.length} of ${total}`);
  note(1, `timestamps look like ${everything[0].time}`);

  const offset = await readAll(500, byOffset);
  check(1, 'paging with offset returns every entry', offset.size === total, `${offset.size} of ${total}`);
  const olderThan = await readAll(100, byOlderThan);
  note(1, `paging with older_than returned ${olderThan.size} of ${total}`);

  const clientsIn = async (search) => [...new Set((await queryLog({ limit: 100_000, search })).data.map((e) => e.client))];
  const partial = await clientsIn('127.0.0.1');
  check(1, 'a plain search matches part of an address', partial.length > 1, `127.0.0.1 also finds ${partial.length - 1} other(s)`);
  const exact = await clientsIn('"127.0.0.1"');
  check(1, 'a quoted search matches one address exactly', exact.length === 1 && exact[0] === '127.0.0.1');
  const mine = everything.filter((e) => e.client === '127.0.0.2').length;
  const paged = await readAll(100, byOffset, { search: '"127.0.0.2"' });
  check(1, 'search and offset paging work together', paged.size === mine, `${paged.size} of ${mine}`);
}

const setRules = (rules) => api('/control/filtering/set_rules', { rules });

async function question3() {
  const rules = [
    '! holewatch-temp:ab12cd34:1760000000',
    '@@||allowed.holewatch.example^',
    '',
    '! unicode åäö "quotes" $ ^ |',
    `! ${'x'.repeat(2000)}`,
    '||twice.holewatch.example^',
    '||twice.holewatch.example^',
  ];
  await setRules(rules);
  const saved = (await api('/control/filtering/status')).user_rules;
  check(3, 'comments, blank lines, order and duplicates are kept exactly', JSON.stringify(saved) === JSON.stringify(rules));
}

const BLOCKED = 'blocked.holewatch.example';
const BLOCK_RULE = `||${BLOCKED}^`;

/** Which of the test devices get a real answer for the blocked domain. */
async function allowedDevices(devices) {
  const results = await Promise.all(devices.map((ip) => lookup(DNS, ip, BLOCKED)));
  return devices.filter((_, i) => results[i][0] !== '0.0.0.0').join(',');
}

async function question5() {
  const [a, b, c] = ['127.0.0.2', '127.0.0.20', '127.0.0.3'];
  const devices = [a, b, c];
  await setRules([BLOCK_RULE]);
  check(5, 'the test domain starts blocked for everyone', (await allowedDevices(devices)) === '');

  await setRules([BLOCK_RULE, `@@||${BLOCKED}^$client=${a}`]);
  check(5, '$client=<address> allows that device only, at once', (await allowedDevices(devices)) === a);

  const client = (ids) => ({ name: 'Kids Tablet', ids, use_global_settings: true, use_global_blocked_services: true });
  await api('/control/clients/add', client([c]));
  await setRules([BLOCK_RULE, `@@||${BLOCKED}^$client='Kids Tablet'`]);
  check(5, "$client='<name>' allows a saved client by name", (await allowedDevices(devices)) === c);
  await api('/control/clients/update', { name: 'Kids Tablet', data: client([b]) });
  check(5, 'a rule by name follows the client to a new address', (await allowedDevices(devices)) === b);
  await api('/control/clients/delete', { name: 'Kids Tablet' });

  await setRules([BLOCK_RULE, `@@||${BLOCKED}^$client=${a}|${b}`]);
  check(5, 'one rule can cover several addresses', (await allowedDevices(devices)) === `${a},${b}`);

  await setRules([BLOCK_RULE]);
  check(5, 'removing the rule blocks again', (await allowedDevices(devices)) === '');
}

const upstream = await startFakeUpstream();
const work = await mkdtemp(join(tmpdir(), 'holewatch-agh-'));
const server = spawn(
  binary,
  ['--work-dir', work, '--config', join(work, 'AdGuardHome.yaml'), '--web-addr', '127.0.0.1:3333', '--no-check-update'],
  { stdio: 'ignore' }
);

try {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fetch(WEB);
      break;
    } catch (error) {
      if (attempt > 50) throw new Error('AdGuard Home did not start. See the comment at the top of this file.', { cause: error });
      await sleep(200);
    }
  }
  await api('/control/install/configure', {
    web: { ip: '127.0.0.1', port: 3333 },
    dns: { ip: '127.0.0.1', port: 5353 },
    username: USERNAME,
    password: PASSWORD,
  });
  await sleep(1500);
  const fake = `127.0.0.1:${upstream.port}`;
  await api('/control/dns_config', { upstream_dns: [fake], bootstrap_dns: [fake], ratelimit: 0, cache_enabled: false });
  const { version } = await api('/control/status');
  console.log(`AdGuard Home ${version}`);

  await question6();
  await question1();
  await question3();
  await question5();

  // Leave one allowed and one blocked entry at the top of the log for the captures.
  await setRules(['! holewatch-phase0:capture', BLOCK_RULE]);
  await lookup(DNS, '127.0.0.2', 'allowed.holewatch.example');
  await lookup(DNS, '127.0.0.2', BLOCKED);
  await sleep(500);
  failures += await verify(
    { adguard: { url: WEB, username: USERNAME, password: PASSWORD } },
    { out: values.out, source: `AdGuard Home ${version}, local test instance` }
  );

  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
  process.exitCode = failures ? 1 : 0;
} finally {
  server.kill();
  upstream.close();
  await sleep(500);
  await rm(work, { recursive: true, force: true });
}
