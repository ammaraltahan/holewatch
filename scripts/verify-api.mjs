/**
 * Checks how real Pi-hole and AdGuard Home servers answer the API calls
 * HoleWatch relies on, and optionally saves cleaned copies of the responses.
 *
 *   npm run verify:api                            against the built-in demo server
 *   npm run verify:api -- --out docs/api-captures also save cleaned responses
 *
 * To check real servers, set these first (either server, or both):
 *   PIHOLE_URL, PIHOLE_PASSWORD
 *   ADGUARD_URL, ADGUARD_USERNAME, ADGUARD_PASSWORD
 *
 * It only reads: the one write it makes is signing in to Pi-hole, and it signs
 * out again when it's done. Passwords are never printed or saved.
 * `--demo` uses the demo server even when the variables are set.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createDemoServer } from './demo-server.mjs';
import { createCleaner } from './verify-api/cleaner.mjs';

const TIMEOUT_MS = 10_000;

/** A request to one server. Redirects are refused, so credentials only go where they were meant to. */
async function request(baseUrl, path, { method = 'GET', headers = {}, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The body isn't included in the error: it can hold private data.
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`);
  return response.status === 204 ? null : response.json();
}

/** Throws unless every dotted path exists. `a[].b` means `b` in every item of the list `a`. */
function expectFields(data, paths) {
  for (const path of paths) {
    let values = [data];
    for (const part of path.split('.')) {
      const isList = part.endsWith('[]');
      const name = isList ? part.slice(0, -2) : part;
      values = values.flatMap((value) => {
        if (!value || typeof value !== 'object' || !(name in value)) throw new Error(`missing field ${path}`);
        if (!isList) return [value[name]];
        if (!Array.isArray(value[name])) throw new Error(`field ${path} is not a list`);
        return value[name];
      });
    }
  }
}

// Each check reads one endpoint the app already uses and confirms the fields it relies on.
// `question` is the Phase 0 question the capture helps answer.

const PIHOLE_CHECKS = [
  {
    id: 'query-log',
    question: 1,
    path: '/api/queries?length=20',
    fields: ['queries[].id', 'queries[].time', 'queries[].domain', 'queries[].type', 'queries[].status', 'queries[].client.ip', 'queries[].list_id', 'queries[].cname'],
  },
  {
    id: 'rules',
    question: 3,
    path: '/api/domains',
    fields: ['domains[].domain', 'domains[].type', 'domains[].kind', 'domains[].comment', 'domains[].enabled'],
  },
  { id: 'privacy', question: 6, path: '/api/config/misc/privacylevel', fields: ['config.misc.privacylevel'] },
  {
    id: 'devices',
    question: 7,
    path: '/api/network/devices',
    fields: ['devices[].hwaddr', 'devices[].lastQuery', 'devices[].ips[].ip', 'devices[].ips[].lastSeen'],
  },
];

const ADGUARD_CHECKS = [
  { id: 'status', question: 6, path: '/control/status', fields: ['version', 'protection_enabled'] },
  {
    id: 'query-log',
    question: 1,
    path: '/control/querylog?limit=20',
    fields: ['data[].time', 'data[].question.name', 'data[].question.type', 'data[].client', 'data[].reason', 'data[].rules'],
  },
  { id: 'rules', question: 3, path: '/control/filtering/status', fields: ['user_rules'] }, // null when there are no rules
  {
    id: 'query-log-settings',
    question: 6,
    path: '/control/querylog/config',
    fields: ['enabled', 'anonymize_client_ip', 'interval'],
  },
  { id: 'clients', question: 7, path: '/control/clients', fields: ['auto_clients'] },
];

/** Signs in to Pi-hole. Returns the headers to send and a way to sign out again. */
async function piholeSession({ url, password }) {
  if (!password) return { headers: {}, close: async () => {} };
  const { session } = await request(url, '/api/auth', { method: 'POST', body: { password } });
  if (!session?.valid) throw new Error('Pi-hole refused the password');
  const headers = { 'X-FTL-SID': session.sid };
  return {
    headers,
    // Pi-hole allows only a few sessions at once, so don't leave this one open.
    close: () => request(url, '/api/auth', { method: 'DELETE', headers }),
  };
}

async function adguardSession({ username, password }) {
  const credentials = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
  return { headers: { Authorization: `Basic ${credentials}` }, close: async () => {} };
}

const SERVERS = {
  pihole: { name: 'Pi-hole', open: piholeSession, checks: PIHOLE_CHECKS },
  adguard: { name: 'AdGuard Home', open: adguardSession, checks: ADGUARD_CHECKS },
};

/**
 * Runs every check against the given servers.
 *
 * @param targets `{ pihole?: { url, password }, adguard?: { url, username, password } }`
 * @param options `out`: folder for cleaned captures; `source`: noted in each capture
 * @returns the number of checks that failed
 */
export async function verify(targets, { out, source = 'live', log = console.log } = {}) {
  const clean = createCleaner();
  let failures = 0;

  for (const [type, target] of Object.entries(targets)) {
    const server = SERVERS[type];
    const config = { ...target, url: target.url.replace(/\/+$/, '') };
    log(`\n${server.name}`);

    let session;
    try {
      session = await server.open(config);
    } catch (error) {
      log(`  FAIL  sign in: ${describe(error)}`);
      failures += 1;
      continue;
    }

    try {
      for (const check of server.checks) {
        try {
          const response = await request(config.url, check.path, { headers: session.headers });
          if (out) await saveCapture(out, type, check, source, clean(response));
          expectFields(response, check.fields);
          log(`  ok    question ${check.question}: ${check.id}`);
        } catch (error) {
          log(`  FAIL  question ${check.question}: ${check.id}: ${describe(error)}`);
          failures += 1;
        }
      }
    } finally {
      await session.close().catch((error) => log(`  note  couldn't sign out: ${describe(error)}`));
    }
  }
  return failures;
}

/** `fetch` hides the real reason (refused, unknown host…) in `cause`. */
function describe(error) {
  return error.cause?.code ?? error.cause?.message ?? error.message;
}

async function saveCapture(folder, type, check, source, response) {
  await mkdir(folder, { recursive: true });
  const capture = { source, request: `GET ${check.path}`, question: check.question, response };
  await writeFile(join(folder, `${type}-${check.id}.json`), `${JSON.stringify(capture, null, 2)}\n`);
}

function targetsFromEnvironment(env) {
  const targets = {};
  if (env.PIHOLE_URL) targets.pihole = { url: env.PIHOLE_URL, password: env.PIHOLE_PASSWORD ?? '' };
  if (env.ADGUARD_URL) {
    targets.adguard = { url: env.ADGUARD_URL, username: env.ADGUARD_USERNAME ?? '', password: env.ADGUARD_PASSWORD ?? '' };
  }
  return targets;
}

async function main() {
  const { values } = parseArgs({ options: { demo: { type: 'boolean' }, out: { type: 'string' } } });
  let targets = values.demo ? {} : targetsFromEnvironment(process.env);
  let demo;

  if (Object.keys(targets).length === 0) {
    demo = createDemoServer();
    await new Promise((resolve) => demo.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${demo.address().port}`;
    targets = { pihole: { url, password: 'demo' }, adguard: { url, username: 'admin', password: 'demo' } };
    console.log('Checking the built-in demo server (set PIHOLE_URL or ADGUARD_URL to check real ones).');
  }

  try {
    const failures = await verify(targets, { out: values.out, source: demo ? 'demo' : 'live' });
    console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
    if (values.out) console.log(`Cleaned responses saved in ${values.out}. Read them before committing.`);
    process.exitCode = failures ? 1 : 0;
  } finally {
    demo?.closeAllConnections();
    demo?.close();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await main();
}
