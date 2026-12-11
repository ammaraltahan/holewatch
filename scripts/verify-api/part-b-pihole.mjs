/**
 * The Pi-hole checks behind `part-b.sh`. Run that, not this file: it prepares the
 * isolated filesystem and the fake devices.
 */
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { askFrom, check, finish, note, ping, saveCapture } from './part-b-common.mjs';
import { lookup, startFakeUpstream } from './local-dns.mjs';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const binary = positionals[0];
const WEB = 'http://127.0.0.1:3380';
const PASSWORD = 'holewatch-local-test'; // for the throwaway instance only
const full = (name) => `${name}.holewatch.example`;

const sql = (database, statement) => execFileSync(binary, ['sqlite3', `/etc/pihole/${database}`, statement]);

// Blocklists with known ids. "several" is on three of them.
const LISTS = { 1: ['single'], 3: ['several'], 5: ['several'], 7: ['several', 'target'], 40: ['forty'] };
for (const [id, domains] of Object.entries(LISTS)) {
  sql('gravity.db', `insert into adlist(id, address, enabled) values (${id}, 'file:///list-${id}', 1);`);
  for (const domain of domains) sql('gravity.db', `insert into gravity(domain, adlist_id) values ('${full(domain)}', ${id});`);
}
sql('gravity.db', "insert or replace into info(property, value) values ('updated', strftime('%s','now')), ('gravity_count', 7), ('antigravity_count', 0);");

const upstream = await startFakeUpstream({ cnames: { [full('alias')]: full('target') } });
const version = execFileSync(binary, ['-v']).toString().trim();
const source = `Pi-hole FTL ${version}, local test instance`;
let server;
let sid;

async function start() {
  server = spawn(binary, ['-f'], {
    stdio: 'ignore',
    env: {
      ...process.env,
      FTLCONF_dns_port: '5353',
      FTLCONF_dns_listeningMode: 'ALL',
      FTLCONF_dns_upstreams: `127.0.0.1#${upstream.port}`,
      FTLCONF_webserver_port: '3380',
      FTLCONF_webserver_api_password: PASSWORD,
      FTLCONF_ntp_ipv4_active: 'false',
      FTLCONF_ntp_ipv6_active: 'false',
      FTLCONF_ntp_sync_active: 'false',
      // dnsmasq can't switch user inside the namespace.
      FTLCONF_misc_dnsmasq_lines: 'no-daemon',
    },
  });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await sleep(300);
    try {
      await fetch(WEB);
      if ((await lookup('127.0.0.1:5353', '127.0.0.1', full('single')))[0] !== '0.0.0.0') continue;
      const login = await fetch(`${WEB}/api/auth`, { method: 'POST', body: JSON.stringify({ password: PASSWORD }) });
      sid = (await login.json()).session.sid;
      return;
    } catch {
      // not listening yet
    }
  }
  throw new Error('Pi-hole did not start.');
}

/** Stopping also writes every query to the long-term database. */
async function stop() {
  if (!server || server.exitCode !== null) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${WEB}${path}`, { method, headers: { 'X-FTL-SID': sid }, body: body && JSON.stringify(body) });
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const devices = async () => (await api('/api/network/devices?max_devices=100&max_addresses=10')).devices;
const deviceAt = (list, ip) => list.find((d) => d.ips.some((a) => a.ip === ip));
const lastSeen = (device, ip) => device.ips.find((a) => a.ip === ip).lastSeen;

/** Waits for Pi-hole's next look at the network (about once a minute). */
async function waitFor(condition) {
  for (let i = 0; i < 40; i += 1) {
    const list = await devices();
    if (condition(list)) return list;
    await sleep(5000);
  }
  return devices();
}

async function question7() {
  const [active, random, silent, elsewhere] = ['10.77.0.10', '10.77.0.11', '10.77.0.12', '10.77.0.13'];
  await ping('no-dns', '10.77.0.1');
  await ping('elsewhere', silent);
  await askFrom('uses-dns', full('first'));
  await askFrom('random-mac', full('first'));

  const first = await waitFor((list) => deviceAt(list, active) && deviceAt(list, random));
  check(7, 'a device that asks Pi-hole something is listed', Boolean(deviceAt(first, active)));
  check(7, 'a random MAC address is listed like any other', deviceAt(first, random)?.hwaddr === '5a:1f:c3:9e:00:0b');
  if (!deviceAt(first, active) || !deviceAt(first, random)) return;

  await sleep(2000);
  await askFrom('uses-dns', full('second'));
  const asked = deviceAt(first, active).lastQuery;
  const later = await waitFor(
    (list) => deviceAt(list, active).lastQuery > asked && lastSeen(deviceAt(list, random), random) > lastSeen(deviceAt(first, random), random)
  );
  await saveCapture(values.out, 'pihole-devices', { source, request: 'GET /api/network/devices', question: 7, response: { devices: later } });

  check(7, 'lastQuery moves when the device asks again', deviceAt(later, active).lastQuery > asked);
  const quiet = deviceAt(later, random);
  const stillSeen = lastSeen(quiet, random) > lastSeen(deviceAt(first, random), random);
  check(7, 'lastSeen also moves for a device that has gone silent', stillSeen && quiet.lastQuery === deviceAt(first, random).lastQuery);
  const neighbours = execFileSync('ip', ['neigh']).toString();
  check(7, 'a device that never asks is not listed, though the system knows it', !deviceAt(later, silent) && neighbours.includes(silent));
  check(7, 'a device that never reaches Pi-hole is not listed', !deviceAt(later, elsewhere));
}

const NAMES = ['single', 'several', 'forty', 'alias', 'denied', 'by.regex', 'allowed-by-nothing'];

/** The newest query for each test name, asked by one device. */
async function asked(extra = '') {
  const { queries } = await api(`/api/queries?length=200&client_ip=10.77.0.10${extra}`);
  return Object.fromEntries(NAMES.map((name) => [name, queries.find((q) => q.domain === full(name))]));
}

async function question2() {
  await api('/api/domains/deny/exact', { method: 'POST', body: { domain: full('denied') } });
  await api('/api/domains/deny/regex', { method: 'POST', body: { domain: '\\.regex\\.holewatch\\.example$' } });
  const { domains } = await api('/api/domains');
  const ruleId = (kind) => domains.find((d) => d.type === 'deny' && d.kind === kind).id;
  await sleep(1500);
  for (const name of NAMES) await askFrom('uses-dns', full(name));
  await sleep(1500);

  const q = await asked();
  const ids = [q.single.list_id, q.forty.list_id];
  check(2, 'a blocklist is reported as -(list id + 2)', ids.join() === '-3,-42', `lists 1 and 40 show as ${ids.join(' and ')}`);
  check(2, 'only one list is reported when three hold the domain', [-5, -7, -9].includes(q.several.list_id), `${q.several.list_id}`);
  check(2, 'a deny rule is reported by its own id', q.denied.status === 'DENYLIST' && q.denied.list_id === ruleId('exact'));
  check(2, 'a regex rule is reported by its own id', q['by.regex']?.status === 'REGEX' && q['by.regex'].list_id === ruleId('regex'));
  check(2, 'a CNAME block names the domain that was on the list', q.alias.status === 'GRAVITY_CNAME' && q.alias.cname === full('target'));
  check(2, 'a query that was not blocked has no list', q['allowed-by-nothing'].list_id === null);
  await saveCapture(values.out, 'pihole-blocked-queries', {
    source,
    request: 'GET /api/queries?client_ip=…',
    question: 2,
    response: { queries: Object.values(q).filter(Boolean) },
  });

  const search = await api(`/api/search/${full('several')}`);
  const found = search.search.gravity.map((entry) => entry.id).sort((a, b) => a - b);
  check(2, '/api/search lists every blocklist that holds a domain', found.join() === '3,5,7', found.join());
  const alias = await api(`/api/search/${full('alias')}`);
  check(2, '/api/search finds nothing for the alias itself, so search the CNAME', alias.search.results.total === 0);
  await saveCapture(values.out, 'pihole-search', { source, request: 'GET /api/search/{domain}', question: 2, response: search });

  await stop();
  await start();
  const stored = await asked('&disk=true');
  check(2, 'the long-term database keeps list_id', stored.single?.list_id === -3 && stored.denied?.list_id === ruleId('exact'));
}

const DAYS = 30;
const PER_DAY = 50_000;

/** Writes a month of made-up history straight into the long-term database. */
function seedHistory(now) {
  const total = DAYS * PER_DAY;
  sql(
    'pihole-FTL.db',
    `insert into domain_by_id(id, domain) with recursive n(i) as (select 1 union all select i + 1 from n where i < 2000)
       select 100000 + i, 'd' || i || '.history.holewatch.example' from n;
     insert into domain_by_id(id, domain) values (99999, '${full('wanted')}');
     insert into client_by_id(id, ip, name) with recursive n(i) as (select 0 union all select i + 1 from n where i < 19)
       select 100000 + i, '10.78.0.' || i, null from n;
     insert into query_storage(timestamp, type, status, domain, client, reply_type, reply_time, dnssec, list_id)
       with recursive n(i) as (select 0 union all select i + 1 from n where i < ${total - 1})
       select ${now - DAYS * 86_400} + cast(i * ${86_400 / PER_DAY} as int), 1,
         case when i % 5000 = 2500 then 1 else 2 end,
         case when i % 5000 = 2500 then 99999 else 100001 + abs(random()) % 2000 end,
         case when i % 5000 = 2500 then 100003 else 100000 + i % 20 end,
         4, 0.001, 0, case when i % 5000 = 2500 then -3 else null end
       from n;`
  );
}

async function question8() {
  const { config } = await api('/api/config/database/maxDBdays');
  note(8, `queries are kept for ${config.database.maxDBdays} days by default`);
  await stop();
  const now = Math.floor(Date.now() / 1000);
  seedHistory(now);
  await start();

  const params = { domain: full('wanted'), client_ip: '10.78.0.3', from: now - 7 * 86_400, until: now, length: 1000, disk: true };
  const began = performance.now();
  const week = await api(`/api/queries?${new URLSearchParams(params)}`);
  const ms = Math.round(performance.now() - began);
  const expected = (7 * PER_DAY) / 5000;
  check(8, 'a 7-day lookup for one domain and device finds everything', week.queries.length === expected, `${week.queries.length} of ${expected}`);
  check(8, 'and returns within 3 seconds', ms < 3000, `${ms} ms with ${(DAYS * PER_DAY).toLocaleString('en')} queries stored`);
  check(8, 'history keeps list_id', week.queries.every((q) => q.list_id === -3));
  const recent = await api(`/api/queries?${new URLSearchParams({ ...params, disk: false })}`);
  check(8, 'without disk=true only the last day is searched', recent.queries.length < expected / 3, `${recent.queries.length} found`);
}

try {
  await start();
  console.log(`Pi-hole FTL ${version}`);
  await question7();
  await question2();
  await question8();
  finish();
} finally {
  await stop();
  upstream.close();
}
