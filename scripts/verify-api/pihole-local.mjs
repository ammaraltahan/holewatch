/**
 * The checks behind `pihole-local.sh`. Run that, not this file: it prepares the
 * isolated filesystem Pi-hole needs.
 */
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { verify } from '../verify-api.mjs';
import { lookup, startFakeUpstream } from './local-dns.mjs';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const binary = positionals[0];

const WEB = 'http://127.0.0.1:3380';
const DNS = '127.0.0.1:5353';
const PASSWORD = 'holewatch-local-test'; // for the throwaway instance only
const BLOCKED = 'blocked.holewatch.example';
const TAG = 'holewatch-temp:ab12cd34:1760000000';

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

const upstream = await startFakeUpstream();
let server;
let sid;

/** Starts Pi-hole and signs in. Settings given here override the config file. */
async function start(settings = {}) {
  server = spawn(binary, ['-f'], {
    stdio: 'ignore',
    env: {
      ...process.env,
      FTLCONF_dns_port: '5353',
      FTLCONF_dns_upstreams: `127.0.0.1#${upstream.port}`,
      FTLCONF_dns_rateLimit_count: '0',
      FTLCONF_webserver_port: '3380',
      FTLCONF_webserver_api_password: PASSWORD,
      FTLCONF_ntp_ipv4_active: 'false',
      FTLCONF_ntp_ipv6_active: 'false',
      FTLCONF_ntp_sync_active: 'false',
      // dnsmasq can't switch user inside the namespace.
      FTLCONF_misc_dnsmasq_lines: 'no-daemon',
      ...settings,
    },
  });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await sleep(200);
    try {
      await fetch(WEB);
      // At privacy level 3 and below, blocking still works, so DNS shows it's ready.
      if ((await lookup(DNS, '127.0.0.1', BLOCKED))[0] === '0.0.0.0') return signIn();
    } catch {
      // not listening yet
    }
  }
  throw new Error('Pi-hole did not start.');
}

/** One sign-in per call: Pi-hole only allows 16 sessions at a time. */
async function signIn() {
  const login = await api('/api/auth', { method: 'POST', body: { password: PASSWORD }, session: null });
  if (!login.data.session?.valid) throw new Error(`Could not sign in: status ${login.status}`);
  sid = login.data.session.sid;
}

async function stop() {
  if (!server || server.exitCode !== null) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}

async function api(path, { method = 'GET', body, session = sid } = {}) {
  const response = await fetch(`${WEB}${path}`, {
    method,
    headers: session ? { 'X-FTL-SID': session } : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const queries = async (params) => (await api(`/api/queries?${new URLSearchParams(params)}`)).data;
const clientsOf = (list) => [...new Set(list.map((q) => q.client.ip))].sort();

const CLIENTS = ['127.0.0.1', '127.0.0.10', '127.0.0.100', '127.0.0.2'];
async function sendTraffic(count, label) {
  for (let i = 0; i < count; i += 50) {
    await Promise.all(
      Array.from({ length: Math.min(50, count - i) }, (_, j) =>
        lookup(DNS, CLIENTS[(i + j) % 4], `${label}-${i + j}.traffic.holewatch.example`)
      )
    );
  }
}

async function question1() {
  await sendTraffic(1000, 'before');
  await sleep(1100);
  const from = Date.now() / 1000;
  await sendTraffic(600, 'window');
  const until = Date.now() / 1000;
  await sleep(1100);
  await sendTraffic(1000, 'after');
  await sleep(1000);

  const inWindow = (await queries({ length: 10_000, from, until })).queries;
  const exact = inWindow.length === 600 && inWindow.every((q) => q.domain.startsWith('window-'));
  check(1, 'from and until return exactly the queries in that window', exact, `${inWindow.length} of 600`);

  const one = (await queries({ length: 10_000, client_ip: '127.0.0.1' })).queries;
  check(1, 'client_ip matches one address exactly', clientsOf(one).join() === '127.0.0.1');
  const combined = (await queries({ length: 10_000, from, until, client_ip: '127.0.0.2' })).queries;
  check(1, 'time and client filters combine', combined.length === 150, `${combined.length} of 150`);
  const ignored = (await queries({ length: 10_000, client: '127.0.0.10' })).queries;
  note(1, `a "client" parameter returned ${clientsOf(ignored).length} different clients (1 would mean it filters)`);

  const all = (await queries({ length: 100_000, client_ip: '127.0.0.2' })).queries;
  note(1, `one request returned ${all.length} queries; timestamps look like ${all[0].time}`);

  /** Pages through one client's queries while more keep arriving. */
  async function paged(useCursor) {
    const { cursor } = await queries({ length: 1, client_ip: '127.0.0.2' });
    const ids = [];
    for (let start = 0; start < 5000; start += 100) {
      const page = await queries({ length: 100, start, client_ip: '127.0.0.2', ...(useCursor ? { cursor } : {}) });
      if (!page.queries.length) break;
      ids.push(...page.queries.map((q) => q.id));
      if (start < 300) {
        await sendTraffic(40, `during-${useCursor}-${start}`);
        await sleep(200);
      }
    }
    return ids;
  }
  const before = (await queries({ length: 100_000, client_ip: '127.0.0.2' })).queries.map((q) => q.id);
  const withCursor = await paged(true);
  const complete = before.every((id) => withCursor.includes(id)) && new Set(withCursor).size === withCursor.length;
  check(1, 'paging with start and cursor has no gaps or repeats while queries arrive', complete);
  const without = await paged(false);
  note(1, `without the cursor, paging repeated ${without.length - new Set(without).size} queries`);
}

const addRule = (body, { type = 'allow', kind = 'exact', session } = {}) =>
  api(`/api/domains/${type}/${kind}`, { method: 'POST', body, session });
const deleteRule = (domain, { type = 'allow', kind = 'exact', session } = {}) =>
  api(`/api/domains/${type}/${kind}/${domain}`, { method: 'DELETE', session });
const findRule = async (domain, type = 'allow') =>
  (await api('/api/domains')).data.domains.find((d) => d.domain === domain && d.type === type && d.kind === 'exact');

async function question3() {
  const domain = 'tagged.holewatch.example';
  await addRule({ domain, comment: TAG });
  check(3, 'a tag in the comment is kept exactly', (await findRule(domain))?.comment === TAG);

  const again = await addRule({ domain, comment: 'replacement' });
  const untouched = (await findRule(domain))?.comment === TAG;
  check(3, 'adding an existing rule is refused and leaves it alone', again.status === 400 && untouched, `status ${again.status}`);
  const other = await addRule({ domain }, { type: 'deny' });
  check(3, 'the same domain can have an allow and a deny rule', other.status === 201);

  await api(`/api/domains/allow/exact/${domain}`, { method: 'PUT', body: { enabled: true } });
  check(3, 'an update that leaves out the comment erases it', !(await findRule(domain))?.comment);

  const long = `å "quoted" ${'x'.repeat(3000)}`;
  await addRule({ domain: 'long.holewatch.example', comment: long });
  check(3, 'a 3,000-character comment with non-ASCII text is kept', (await findRule('long.holewatch.example'))?.comment === long);

  await deleteRule(domain);
  await deleteRule(domain, { type: 'deny' });
  await deleteRule('long.holewatch.example');
  check(3, 'deleting a rule that is gone answers 404', (await deleteRule(domain)).status === 404);
}

/** Which of the test devices get a real answer for the blocked domain. */
async function allowedDevices(devices) {
  const results = await Promise.all(devices.map((ip) => lookup(DNS, ip, BLOCKED)));
  return devices.filter((_, i) => results[i][0] !== '0.0.0.0').join(',');
}

/** Milliseconds until `allowedDevices` gives `expected`, or null if it doesn't within 10 s. */
async function timeUntil(devices, expected) {
  const began = Date.now();
  while (Date.now() - began < 10_000) {
    if ((await allowedDevices(devices)) === expected) return Date.now() - began;
    await sleep(100);
  }
  return null;
}

async function question5() {
  const [a, b] = ['127.0.0.2', '127.0.0.20'];
  const devices = [a, b];
  check(5, 'the test domain starts blocked for everyone', (await allowedDevices(devices)) === '');

  await addRule({ domain: BLOCKED, comment: TAG });
  let ms = await timeUntil(devices, `${a},${b}`);
  check(5, 'a normal allow rule overrides the blocklist', ms !== null, `after ${ms} ms`);
  await deleteRule(BLOCKED);
  ms = await timeUntil(devices, '');
  check(5, 'removing it blocks again', ms !== null, `after ${ms} ms`);

  // One device: a group holding the rule, and the device in that group as well as the default one (0).
  const group = 'holewatch-temp-ab12cd34';
  await api('/api/groups', { method: 'POST', body: { name: group, comment: TAG } });
  const { id } = (await api('/api/groups')).data.groups.find((g) => g.name === group);
  await api('/api/clients', { method: 'POST', body: { client: a, comment: TAG, groups: [0, id] } });
  await addRule({ domain: BLOCKED, comment: TAG, groups: [id] });
  ms = await timeUntil(devices, a);
  check(5, 'a rule in a group allows only the device in that group', ms !== null, `after ${ms} ms`);

  await deleteRule(BLOCKED);
  await api(`/api/clients/${a}`, { method: 'DELETE' });
  await api(`/api/groups/${group}`, { method: 'DELETE' });
  ms = await timeUntil(devices, '');
  check(5, 'deleting the rule, client and group restores blocking', ms !== null, `after ${ms} ms`);
}

async function appPassword() {
  const { app } = (await api('/api/auth/app')).data;
  await api('/api/config', { method: 'PATCH', body: { config: { webserver: { api: { app_pwhash: app.hash } } } } });
  await sleep(2000);
  const old = await api('/api/domains');
  note(3, `after a new app password is saved, an existing session gets status ${old.status}`);
  if (old.status === 401) await signIn();
  const login = await api('/api/auth', { method: 'POST', body: { password: app.password }, session: null });
  const session = login.data.session?.sid;
  check(3, 'an app password can sign in', Boolean(session));

  const can = async (what, request, status) => {
    const response = await request;
    check(3, `an app password can ${what}`, response.status === status, `status ${response.status}`);
  };
  const domain = 'by-app.holewatch.example';
  await can('add a rule', addRule({ domain, comment: TAG }, { session }), 201);
  await can('delete a rule', deleteRule(domain, { session }), 204);
  await can('create a group', api('/api/groups', { method: 'POST', body: { name: 'holewatch-app' }, session }), 201);
  await can('create a client', api('/api/clients', { method: 'POST', body: { client: '127.0.0.30', groups: [0] }, session }), 201);
  await can('delete a client', api('/api/clients/127.0.0.30', { method: 'DELETE', session }), 204);
  await can('delete a group', api('/api/groups/holewatch-app', { method: 'DELETE', session }), 204);
  await can('pause blocking', api('/api/dns/blocking', { method: 'POST', body: { blocking: false, timer: 2 }, session }), 200);
  await api('/api/dns/blocking', { method: 'POST', body: { blocking: true } });
  await can('read the settings', api('/api/config/misc/privacylevel', { session }), 200);

  const change = await api('/api/config', { method: 'PATCH', body: { config: { misc: { privacylevel: 0 } } }, session });
  check(3, 'an app password cannot change settings', change.status === 403, `status ${change.status}`);
}

async function question6() {
  const { config } = (await api('/api/config')).data;
  check(6, 'the default privacy level is 0 (everything shown)', config.misc.privacylevel === 0);
  check(6, 'query logging is on by default', config.dns.queryLogging === true);
  note(6, `default long-term retention is ${config.database.maxDBdays} days; session limit ${config.webserver.api.max_sessions}`);
}

/** Restarts at each privacy level and looks only at a query made under it. */
async function privacyLevels() {
  for (const level of [1, 2, 3]) {
    await stop();
    await start({ FTLCONF_misc_privacylevel: String(level) });
    const from = Date.now() / 1000;
    await lookup(DNS, '127.0.0.2', `level-${level}.holewatch.example`);
    await sleep(1000);
    const recent = (await queries({ length: 100, from })).queries;
    const mine = (await queries({ length: 100, from, client_ip: '127.0.0.2' })).queries;
    const entry = recent.find((q) => q.client.ip !== '127.0.0.1');
    const shown = entry ? `domain "${entry.domain}", client "${entry.client.ip}"` : 'nothing';
    note(6, `privacy level ${level} shows ${shown}; filtering by the device finds ${mine.length}`);
  }
}

try {
  await start();
  const version = execFileSync(binary, ['-v']).toString().trim();
  console.log(`Pi-hole FTL ${version}`);

  await question6();
  await question1();
  await question3();
  await question5();
  await appPassword();

  // Leave one blocked entry at the top of the log, and a tagged rule, for the captures.
  const sample = await addRule({ domain: 'allowed.holewatch.example', comment: TAG });
  if (sample.status !== 201) throw new Error(`Could not add the sample rule: status ${sample.status}`);
  await lookup(DNS, '127.0.0.2', 'allowed.holewatch.example');
  if ((await timeUntil(['127.0.0.2'], '')) === null) throw new Error('Blocking did not come back on.');
  await sleep(1000);
  failures += await verify(
    { pihole: { url: WEB, password: PASSWORD } },
    { out: values.out, source: `Pi-hole FTL ${version}, local test instance` }
  );

  console.log('\nPrivacy levels');
  await privacyLevels();

  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
  process.exitCode = failures ? 1 : 0;
} finally {
  await stop();
  upstream.close();
}
