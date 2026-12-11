/**
 * The AdGuard Home checks behind `part-b.sh`. Run that, not this file: it prepares
 * the isolated filesystem and the fake devices.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { askFrom, check, finish, note, ping, saveCapture } from './part-b-common.mjs';
import { startFakeUpstream } from './local-dns.mjs';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
const binary = positionals[0];
const WEB = 'http://127.0.0.1:3333';
const PASSWORD = 'holewatch-local-test'; // for the throwaway instance only
const HEADERS = {
  Authorization: `Basic ${Buffer.from(`admin:${PASSWORD}`).toString('base64')}`,
  'Content-Type': 'application/json',
};
const full = (name) => `${name}.holewatch.example`;

const upstream = await startFakeUpstream({ cnames: { [full('alias')]: full('several') } });
const LISTS = {
  '/one.txt': `! Title: one\n||${full('several')}^\n||${full('both')}^\n0.0.0.0 ${full('hosts-style')}\n`,
  '/two.txt': `! Title: two\n||${full('several')}^\n`,
};
const listServer = createServer((request, response) => response.end(LISTS[request.url] ?? ''));
await new Promise((resolve) => listServer.listen(8099, '127.0.0.1', resolve));

const work = await mkdtemp(join(tmpdir(), 'holewatch-agh-'));
let server;

async function start() {
  server = spawn(
    binary,
    ['--work-dir', work, '--config', join(work, 'AdGuardHome.yaml'), '--web-addr', '127.0.0.1:3333', '--no-check-update'],
    { stdio: 'ignore' }
  );
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await sleep(200);
    try {
      await fetch(WEB);
      return;
    } catch {
      // not listening yet
    }
  }
  throw new Error('AdGuard Home did not start.');
}

async function stop() {
  if (!server || server.exitCode !== null) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}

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
const queryLog = (params) => api(`/control/querylog?${new URLSearchParams(params)}`);

async function setUp() {
  await api('/control/install/configure', {
    web: { ip: '127.0.0.1', port: 3333 },
    dns: { ip: '0.0.0.0', port: 5353 },
    username: 'admin',
    password: PASSWORD,
  });
  await sleep(1500);
  const fake = `127.0.0.1:${upstream.port}`;
  await api('/control/dns_config', { upstream_dns: [fake], bootstrap_dns: [fake], ratelimit: 0, cache_enabled: false });
  for (const { url, name } of (await api('/control/filtering/status')).filters) {
    await api('/control/filtering/set_url', { url, whitelist: false, data: { name, url, enabled: false } });
  }
}

async function question7() {
  await askFrom('uses-dns', full('first'));
  await askFrom('random-mac', full('first'));
  await sleep(3000);
  const response = await api('/control/clients');
  const auto = response.auto_clients.filter((c) => c.ip.startsWith('10.77.'));
  await saveCapture(values.out, 'adguard-clients', { source, request: 'GET /control/clients', question: 7, response: { auto_clients: auto } });

  const fields = [...new Set(auto.flatMap((c) => Object.keys(c)))].sort().join(', ');
  check(7, 'the client list has no last-seen time', fields === 'ip, name, source, whois_info', fields);
  note(7, `listed: ${auto.map((c) => `${c.ip} from ${c.source}`).join(', ')}`);
  note(7, `the device that just asked from 10.77.0.11 is ${auto.some((c) => c.ip === '10.77.0.11') ? '' : 'not '}listed`);
  const asked = (await queryLog({ search: '"10.77.0.11"', limit: 1, offset: 0 })).data;
  check(7, 'the query log does say when a device last asked', Boolean(asked[0]?.time));
}

async function question2() {
  for (const name of ['one', 'two']) {
    await api('/control/filtering/add_url', { name, url: `http://127.0.0.1:8099/${name}.txt`, whitelist: false });
  }
  await api('/control/filtering/set_rules', { rules: [`||${full('custom')}^`, `||${full('both')}^`] });
  await api('/control/blocked_services/update', { ids: ['tiktok'], schedule: { time_zone: 'UTC' } }, 'PUT');
  await sleep(1500);
  const { filters } = await api('/control/filtering/status');
  const listId = (name) => filters.find((f) => f.name === name).id;

  const names = [full('several'), full('hosts-style'), full('custom'), full('both'), full('alias'), 'www.tiktok.com'];
  for (const name of names) await askFrom('uses-dns', name);
  await sleep(1000);
  const { data } = await queryLog({ search: '"10.77.0.10"', limit: 50, offset: 0 });
  const entry = (name) => data.find((e) => e.question.name === name);
  const ruleOf = (name) => entry(name)?.rules ?? [];
  const from = (name, id) => ruleOf(name).length === 1 && ruleOf(name)[0].filter_list_id === id;

  check(2, 'a blocklist rule names its list', from(full('hosts-style'), listId('one')));
  check(2, 'only one rule is reported when two lists hold the domain', from(full('several'), listId('one')) || from(full('several'), listId('two')));
  check(2, 'custom rules are list 0', from(full('custom'), 0));
  check(2, 'a custom rule is reported ahead of a list', from(full('both'), 0));
  check(2, 'blocked services are list -2', from('www.tiktok.com', -2));
  const alias = entry(full('alias'));
  check(2, 'a CNAME block keeps the original answer', alias?.original_answer?.some((a) => a.type === 'CNAME'));
  const host = await api(`/control/filtering/check_host?name=${full('alias')}`);
  check(2, 'check_host does not follow the CNAME', host.reason === 'NotFilteredNotFound', host.reason);
  await saveCapture(values.out, 'adguard-blocked-queries', { source, request: 'GET /control/querylog', question: 2, response: { data } });

  const removed = listId('one');
  await api('/control/filtering/remove_url', { url: 'http://127.0.0.1:8099/one.txt', whitelist: false });
  await sleep(1000);
  const old = (await queryLog({ search: `"${full('hosts-style')}"`, limit: 1, offset: 0 })).data[0];
  check(2, 'old entries keep the id of a list that has been removed', old.rules[0].filter_list_id === removed);
}

const DAYS = 7;
const PER_DAY = 50_000;
const FOUND = 70;

/** Replaces the log file with a week of made-up history, copying the format of a real line. */
async function seedHistory(now) {
  const file = join(work, 'data', 'querylog.json');
  const real = JSON.parse((await readFile(file, 'utf8')).trim().split('\n').at(-1));
  const total = DAYS * PER_DAY;
  const lines = Array.from({ length: total }, (_, i) => {
    const wanted = i % (total / FOUND) === 100;
    return JSON.stringify({
      ...real,
      T: new Date(now - (total - i) * ((DAYS * 86_400_000 - 60_000) / total)).toISOString(),
      IP: wanted ? '10.78.0.3' : `10.78.0.${i % 20}`,
      QH: wanted ? full('wanted') : `d${i % 2000}.history.holewatch.example`,
    });
  });
  await writeFile(file, `${lines.join('\n')}\n`);
}

async function question8() {
  const config = await api('/control/querylog/config');
  note(8, `queries are kept for ${config.interval / 86_400_000} days by default`);
  await stop(); // writes the log file
  await seedHistory(Date.now());
  await start();
  await sleep(1500);

  const search = `"${full('wanted')}"`;
  const timed = async (params) => {
    const began = performance.now();
    const response = await queryLog(params);
    return { ...response, ms: Math.round(performance.now() - began) };
  };
  const week = await timed({ search, limit: 500, offset: 0 });
  check(8, 'with offset, one request searches the whole week', week.data.length === FOUND, `${week.data.length} of ${FOUND}`);
  check(8, 'and returns within 3 seconds', week.ms < 3000, `${week.ms} ms with ${(DAYS * PER_DAY).toLocaleString('en')} queries stored`);
  const without = await timed({ search, limit: 500 });
  note(8, `without offset, one request found ${without.data.length} of ${FOUND}`);
}

let source;
try {
  await ping('no-dns', '10.77.0.1'); // known to the system before AdGuard Home starts
  await ping('elsewhere', '10.77.0.12');
  await start();
  await setUp();
  const { version } = await api('/control/status');
  source = `AdGuard Home ${version}, local test instance`;
  console.log(`AdGuard Home ${version}`);
  await question7();
  await question2();
  await question8();
  finish();
} finally {
  await stop();
  upstream.close();
  listServer.close();
  await rm(work, { recursive: true, force: true });
}
