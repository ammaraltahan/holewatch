/**
 * A fake Pi-hole v6 and AdGuard Home server with made-up data, for trying the
 * app, taking screenshots and developing without a real server.
 *
 *   npm run demo                 listen on port 8080
 *   npm run demo -- --port 9000  listen on another port
 *
 * Then, in the app's Connect tab, add:
 *   Pi-hole:       http://<this computer's address>:8080  password: demo
 *   AdGuard Home:  http://<this computer's address>:8080  username: admin  password: demo
 *
 * Both fake servers share one port: Pi-hole answers under /api and AdGuard Home
 * under /control. Everything is generated in memory; nothing is read from or
 * sent to any real server. Changes you make in the app (pausing blocking,
 * adding rules) last until the server stops. Don't expose it to the internet.
 */
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const PASSWORD = 'demo';
const USERNAME = 'admin';

// ---- fake network -----------------------------------------------------------

const CLIENTS = [
  { ip: '192.168.1.20', name: 'living-room-tv', weight: 26 },
  { ip: '192.168.1.31', name: 'work-laptop', weight: 22 },
  { ip: '192.168.1.42', name: 'phone-1', weight: 18 },
  { ip: '192.168.1.43', name: 'phone-2', weight: 12 },
  { ip: '192.168.1.55', name: 'game-console', weight: 9 },
  { ip: '192.168.1.60', name: 'smart-speaker', weight: 8 },
  { ip: '192.168.1.70', name: 'nas', weight: 5 },
];

const ALLOWED_DOMAINS = [
  { domain: 'api.example-music.com', weight: 16 },
  { domain: 'video.example-stream.net', weight: 14 },
  { domain: 'github.com', weight: 11 },
  { domain: 'www.wikipedia.org', weight: 9 },
  { domain: 'mail.example-mail.com', weight: 9 },
  { domain: 'cdn.example-assets.net', weight: 8 },
  { domain: 'time.example-ntp.org', weight: 7 },
  { domain: 'updates.example-os.com', weight: 6 },
  { domain: 'news.example-site.com', weight: 5 },
  { domain: 'api.weather.example.com', weight: 4 },
];

const BLOCKED_DOMAINS = [
  { domain: 'ads.example-tracker.com', weight: 22 },
  { domain: 'telemetry.example-vendor.com', weight: 16 },
  { domain: 'metrics.example-analytics.net', weight: 14 },
  { domain: 'pixel.example-social.com', weight: 11 },
  { domain: 'smart-tv-ads.example.com', weight: 9 },
  { domain: 'beacon.example-adnetwork.io', weight: 7 },
  { domain: 'crash-reports.example-app.com', weight: 5 },
];

const TYPES = ['A', 'A', 'A', 'AAAA', 'AAAA', 'HTTPS', 'PTR'];
const UPSTREAM = 'dns.example-resolver.net#853';

// Small seeded random generator, so every start looks the same.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(list, rand) {
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let roll = rand() * total;
  for (const item of list) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return list[list.length - 1];
}

// ---- shared traffic model ---------------------------------------------------

/**
 * Query traffic, generated on a schedule and shared by both fake servers, so
 * the numbers on each of them agree and the query log keeps moving.
 */
function createTraffic() {
  const rand = seeded(42);
  const queries = []; // newest last
  const topBlocked = new Map();
  const topAllowed = new Map();
  const topClients = new Map();
  const bucketMs = 10 * 60 * 1000;
  const buckets = new Map(); // bucket start (ms) -> { total, blocked, cached }
  let nextId = 1;
  const counts = { total: 0, blocked: 0, cached: 0 };

  function bump(map, key, by = 1) {
    map.set(key, (map.get(key) ?? 0) + by);
  }

  function addQuery(at) {
    const client = pick(CLIENTS, rand);
    const isBlocked = rand() < 0.19;
    const domainItem = isBlocked ? pick(BLOCKED_DOMAINS, rand) : pick(ALLOWED_DOMAINS, rand);
    const isCached = !isBlocked && rand() < 0.58;
    const status = isBlocked ? (rand() < 0.85 ? 'GRAVITY' : 'REGEX') : isCached ? 'CACHE' : 'FORWARDED';
    const replyMs = isBlocked ? 0.1 + rand() * 0.4 : isCached ? 0.2 + rand() * 0.8 : 8 + rand() * 40;
    queries.push({
      id: nextId++,
      at,
      type: TYPES[Math.floor(rand() * TYPES.length)],
      domain: domainItem.domain,
      status,
      client,
      replyMs,
      cached: isCached,
      blocked: isBlocked,
    });
    if (queries.length > 600) queries.shift();

    counts.total += 1;
    if (isBlocked) counts.blocked += 1;
    if (isCached) counts.cached += 1;
    bump(isBlocked ? topBlocked : topAllowed, domainItem.domain);
    bump(topClients, client.ip);
    const start = Math.floor(at / bucketMs) * bucketMs;
    const bucket = buckets.get(start) ?? { total: 0, blocked: 0, cached: 0 };
    bucket.total += 1;
    if (isBlocked) bucket.blocked += 1;
    if (isCached) bucket.cached += 1;
    buckets.set(start, bucket);
  }

  // Back-fill the last 24 hours with a daily rhythm: quiet at night, busy in the evening.
  const now = Date.now();
  const start = now - 24 * 3_600_000;
  for (let t = start; t < now; t += 800) {
    const hour = new Date(t).getHours();
    const busy = 0.25 + 0.75 * Math.max(0, Math.sin(((hour - 6) / 24) * Math.PI * 2 - 0.4) * 0.5 + 0.5);
    if (rand() < busy * 0.55) addQuery(t + Math.floor(rand() * 800));
  }
  // Keep the log in time order.
  queries.sort((a, b) => a.at - b.at);

  const timer = setInterval(() => {
    const burst = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < burst; i += 1) addQuery(Date.now());
  }, 1_200);
  timer.unref();

  return {
    counts,
    queries,
    topBlocked,
    topAllowed,
    topClients,
    buckets,
    bucketMs,
    stop: () => clearInterval(timer),
  };
}

function topList(map, count) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count);
}

function history(traffic, bucketCount) {
  const current = Math.floor(Date.now() / traffic.bucketMs) * traffic.bucketMs;
  const out = [];
  for (let i = bucketCount - 1; i >= 0; i -= 1) {
    const at = current - i * traffic.bucketMs;
    out.push({ at, ...(traffic.buckets.get(at) ?? { total: 0, blocked: 0, cached: 0 }) });
  }
  return out;
}

// ---- Pi-hole v6 ---------------------------------------------------------------

function createPihole(traffic) {
  const sessions = new Set();
  const blocking = { enabled: true, resumeAt: null };
  let nextRuleId = 3;
  let domains = [
    { id: 1, domain: 'cdn.example-assets.net', type: 'allow', kind: 'exact', comment: 'Needed by the video app', enabled: true, date_added: Math.floor(Date.now() / 1000) - 86400 * 9 },
    { id: 2, domain: '(\\.|^)telemetry\\.', type: 'deny', kind: 'regex', comment: 'Block telemetry hosts', enabled: true, date_added: Math.floor(Date.now() / 1000) - 86400 * 3 },
  ];

  function blockingState() {
    if (!blocking.enabled && blocking.resumeAt && Date.now() >= blocking.resumeAt) {
      blocking.enabled = true;
      blocking.resumeAt = null;
    }
    const timer = blocking.resumeAt ? Math.max(0, Math.ceil((blocking.resumeAt - Date.now()) / 1000)) : null;
    return { blocking: blocking.enabled ? 'enabled' : 'disabled', timer };
  }

  return async function handle(req, url, readBody) {
    const path = url.pathname;
    const method = req.method;

    if (path === '/api/auth' && method === 'POST') {
      const { password } = await readBody();
      if (password !== PASSWORD) {
        return [401, { session: { valid: false, sid: null, validity: -1, message: 'password incorrect' } }];
      }
      const sid = `demo-${Math.random().toString(36).slice(2)}`;
      sessions.add(sid);
      return [200, { session: { valid: true, sid, validity: 300, message: 'correct password' } }];
    }
    if (path === '/api/auth' && method === 'DELETE') {
      sessions.delete(req.headers['x-ftl-sid']);
      return [204];
    }

    if (!sessions.has(req.headers['x-ftl-sid'])) {
      return [401, { error: { key: 'unauthorized', message: 'Unauthorized', hint: null } }];
    }

    if (path === '/api/stats/summary' && method === 'GET') {
      const { total, blocked, cached } = traffic.counts;
      return [200, {
        queries: { total, blocked, percent_blocked: total ? (blocked / total) * 100 : 0, forwarded: total - blocked - cached, cached },
        clients: { active: CLIENTS.length, total: CLIENTS.length + 2 },
        gravity: { domains_being_blocked: 1_104_728 },
      }];
    }
    if (path === '/api/history' && method === 'GET') {
      return [200, {
        history: history(traffic, 144).map((b) => ({
          timestamp: Math.floor(b.at / 1000),
          total: b.total,
          cached: b.cached,
          blocked: b.blocked,
          forwarded: b.total - b.blocked - b.cached,
        })),
      }];
    }
    if (path === '/api/stats/top_domains' && method === 'GET') {
      const count = Number(url.searchParams.get('count') ?? 10);
      const map = url.searchParams.get('blocked') === 'true' ? traffic.topBlocked : traffic.topAllowed;
      return [200, { domains: topList(map, count).map(([domain, hits]) => ({ domain, count: hits })) }];
    }
    if (path === '/api/stats/top_clients' && method === 'GET') {
      const count = Number(url.searchParams.get('count') ?? 10);
      return [200, {
        clients: topList(traffic.topClients, count).map(([ip, hits]) => ({
          ip,
          name: CLIENTS.find((c) => c.ip === ip)?.name ?? null,
          count: hits,
        })),
      }];
    }
    if (path === '/api/queries' && method === 'GET') {
      const length = Number(url.searchParams.get('length') ?? 100);
      return [200, {
        queries: traffic.queries.slice(-length).reverse().map((q) => ({
          id: q.id,
          time: q.at / 1000,
          type: q.type,
          domain: q.domain,
          status: q.status,
          client: { ip: q.client.ip, name: q.client.name },
          reply: { type: 'IP', time: q.replyMs / 1000 },
          upstream: q.status === 'FORWARDED' ? UPSTREAM : null,
        })),
      }];
    }
    if (path === '/api/dns/blocking' && method === 'GET') return [200, blockingState()];
    if (path === '/api/dns/blocking' && method === 'POST') {
      const body = await readBody();
      blocking.enabled = Boolean(body.blocking);
      blocking.resumeAt = !blocking.enabled && body.timer ? Date.now() + body.timer * 1000 : null;
      return [200, blockingState()];
    }
    if (path === '/api/domains' && method === 'GET') return [200, { domains }];

    const rule = path.match(/^\/api\/domains\/(allow|deny)\/(exact|regex)(?:\/(.+))?$/);
    if (rule && method === 'POST') {
      const body = await readBody();
      domains.push({
        id: nextRuleId++,
        domain: body.domain,
        type: rule[1],
        kind: rule[2],
        comment: body.comment || null,
        enabled: true,
        date_added: Math.floor(Date.now() / 1000),
      });
      return [201, { domains: [], processed: { success: [], errors: [] } }];
    }
    if (rule && method === 'DELETE') {
      const wanted = decodeURIComponent(rule[3] ?? '');
      domains = domains.filter((d) => !(d.domain === wanted && d.type === rule[1] && d.kind === rule[2]));
      return [204];
    }
    return [404, { error: { key: 'not_found', message: 'Not found', hint: null } }];
  };
}

// ---- AdGuard Home -------------------------------------------------------------

const ADGUARD_REASONS = { GRAVITY: 'FilteredBlackList', REGEX: 'FilteredBlackList', CACHE: 'NotFilteredNotFound', FORWARDED: 'NotFilteredNotFound' };

function createAdguard(traffic) {
  const protection = { enabled: true, resumeAt: null };
  let userRules = [
    '! Needed by the video app',
    '@@cdn.example-assets.net',
    '! Block telemetry',
    '||telemetry.example-vendor.com^',
  ];
  const expected = `Basic ${Buffer.from(`${USERNAME}:${PASSWORD}`).toString('base64')}`;

  function status() {
    if (!protection.enabled && protection.resumeAt && Date.now() >= protection.resumeAt) {
      protection.enabled = true;
      protection.resumeAt = null;
    }
    return {
      protection_enabled: protection.enabled,
      protection_disabled_duration: protection.resumeAt ? Math.max(0, protection.resumeAt - Date.now()) : 0,
      running: true,
      version: 'v0.107.0-demo',
    };
  }

  function toEntries(map, count) {
    return topList(map, count).map(([key, hits]) => ({ [key]: hits }));
  }

  return async function handle(req, url, readBody) {
    const path = url.pathname;
    const method = req.method;
    if (req.headers.authorization !== expected) return [401, 'Unauthorized', true];

    if (path === '/control/status' && method === 'GET') return [200, status()];
    if (path === '/control/protection' && method === 'POST') {
      const body = await readBody();
      protection.enabled = Boolean(body.enabled);
      protection.resumeAt = !protection.enabled && body.duration ? Date.now() + body.duration : null;
      return [200, 'OK', true];
    }
    if (path === '/control/stats' && method === 'GET') {
      const hours = history(traffic, 24 * 6); // 10-minute buckets
      const perHour = (pick) =>
        Array.from({ length: 24 }, (_, h) => hours.slice(h * 6, h * 6 + 6).reduce((sum, b) => sum + pick(b), 0));
      const { total, blocked } = traffic.counts;
      return [200, {
        time_units: 'hours',
        num_dns_queries: total,
        num_blocked_filtering: blocked,
        num_replaced_safebrowsing: 0,
        num_replaced_safesearch: 0,
        num_replaced_parental: 0,
        avg_processing_time: 0.012,
        top_queried_domains: toEntries(traffic.topAllowed, 12),
        top_blocked_domains: toEntries(traffic.topBlocked, 12),
        top_clients: toEntries(traffic.topClients, 12),
        dns_queries: perHour((b) => b.total),
        blocked_filtering: perHour((b) => b.blocked),
        replaced_safebrowsing: Array(24).fill(0),
        replaced_parental: Array(24).fill(0),
      }];
    }
    if (path === '/control/querylog' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit') ?? 100);
      return [200, {
        oldest: '',
        data: traffic.queries.slice(-limit).reverse().map((q) => ({
          time: new Date(q.at).toISOString(),
          question: { name: q.domain, type: q.type, class: 'IN' },
          client: q.client.ip,
          client_info: { name: q.client.name },
          elapsedMs: q.replyMs.toFixed(6),
          reason: ADGUARD_REASONS[q.status],
          status: 'NOERROR',
          upstream: q.status === 'FORWARDED' ? `https://${UPSTREAM.split('#')[0]}/dns-query` : '',
          cached: q.cached,
        })),
      }];
    }
    if (path === '/control/filtering/status' && method === 'GET') {
      return [200, {
        enabled: true,
        interval: 24,
        user_rules: userRules,
        whitelist_filters: [],
        filters: [
          { id: 1, name: 'Demo ad and tracker list', url: 'https://example.com/ads.txt', enabled: true, rules_count: 112_457 },
          { id: 2, name: 'Demo malware list', url: 'https://example.com/malware.txt', enabled: true, rules_count: 38_902 },
        ],
      }];
    }
    if (path === '/control/filtering/set_rules' && method === 'POST') {
      const body = await readBody();
      userRules = Array.isArray(body.rules) ? body.rules.map(String) : userRules;
      return [200, 'OK', true];
    }
    return [404, '404 page not found', true];
  };
}

// ---- HTTP server --------------------------------------------------------------

export function createDemoServer() {
  const traffic = createTraffic();
  const pihole = createPihole(traffic);
  const adguard = createAdguard(traffic);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const readBody = async () => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString('utf8');
      return text ? JSON.parse(text) : {};
    };

    try {
      const handler = url.pathname.startsWith('/api/') ? pihole : url.pathname.startsWith('/control/') ? adguard : null;
      const [status, body, plain] = handler ? await handler(req, url, readBody) : [404, 'Not found', true];
      res.statusCode = status;
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (body === undefined) return res.end();
      if (plain) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end(String(body));
      }
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(body));
    } catch (error) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end(error instanceof Error ? error.message : 'Bad request');
    }
  });
  server.on('close', traffic.stop);
  return server;
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net && net.family === 'IPv4' && !net.internal)
    .map((net) => net.address);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const portFlag = process.argv.indexOf('--port');
  const port = portFlag !== -1 ? Number(process.argv[portFlag + 1]) : 8080;
  createDemoServer().listen(port, '0.0.0.0', () => {
    const addresses = lanAddresses();
    console.log(`HoleWatch demo server running on port ${port}. Everything here is made-up data.\n`);
    console.log('In the app, open Connect and add:');
    for (const address of addresses.length ? addresses : ['<this computer\'s address>']) {
      console.log(`  Pi-hole        http://${address}:${port}   password: ${PASSWORD}`);
      console.log(`  AdGuard Home   http://${address}:${port}   username: ${USERNAME}   password: ${PASSWORD}`);
    }
    console.log('\nPress Ctrl+C to stop.');
  });
}
