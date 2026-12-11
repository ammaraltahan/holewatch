# API verification (Phase 0)

What real servers actually do, for the API behaviour HoleWatch plans to rely on. Part A covers filtering the query log (question 1), tagging rules (3), allowing a domain for one device (5) and whether the server keeps per-device data (6).

**Status:** Part A signed off by the project owner on 2026-12-11, based on local tests of both servers. What wasn't tested is listed under each server.

## Overall

| Area | Pi-hole | AdGuard Home |
|---|---|---|
| Troubleshoot capture | **Go** | **Adjust:** no time filter, so filter by time on the phone |
| Temporary allows | **Go** | **Go** |
| Allow for one device | Works, needs a group and a client entry as well as the rule | Works, one rule |

## AdGuard Home

Tested on 2026-12-09 with **v1.0.2** and **v0.107.80**, official Linux builds started locally with known traffic from several loopback addresses. Both versions behaved the same.

To repeat it, see the comment at the top of [`scripts/verify-api/adguard-local.mjs`](../scripts/verify-api/adguard-local.mjs). Cleaned sample responses are in [`api-captures/`](api-captures/).

### Summary

| Area | Verdict | Why |
|---|---|---|
| Troubleshoot capture | **Adjust** | Per-device data is available, but there's no time filter, and `older_than` paging loses entries. Page with `offset` and filter by time on the phone. |
| Temporary allows | **Go** | Tagged rules survive exactly, a one-device allow works at once, and removing it restores blocking. |

### Question 1: filter the query log by device and time

**`older_than` loses entries. Don't page with it.** With 2,600 queries logged (1,000 is what AdGuard Home keeps in memory before writing to its file):

- It always skipped one entry where the in-memory log meets the file.
- When queries arrived at the same time, some were written to the file slightly out of time order, and paging then ended early. In one run it returned 700 of 2,600, in another 2,100. With queries sent one at a time, only the one entry was missing. How many are lost depends on timing.

**`offset` paging returned every entry** in every run, including together with `search`. New queries arriving between pages push older entries to later pages, so expect repeats and remove them (by time, client, domain and type).

**`search` matches part of an address unless quoted.** `127.0.0.1` also finds `127.0.0.10` and `127.0.0.100`. `"127.0.0.1"` finds only that address. `search` also matches domains, so still compare the client address on the phone.

**One request can be large.** `limit=100000` returned all 2,600 entries in under 200 ms.

**Timestamps** have nanosecond precision and the server's UTC offset, for example `2026-12-09T23:52:55.753956392-05:00`. Compare them as times, not as text.

**Capture design that follows:** request `search="<client IP>"` with `limit=500` and `offset` 0, 500, 1000…, remove repeats, and stop after the first page that reaches past the capture's start time (read one more, because order isn't strict). Then keep only entries inside the window.

### Question 3: tag rules

`set_rules` stored the list exactly as sent: order, `!` comment lines (including a 2,000-character one and non-ASCII text), blank lines and duplicate rules. A `! holewatch-temp:…` line above a rule is a dependable tag. Adding a rule that already exists is accepted silently, so the app has to check for it first.

### Question 5: allow a domain for one device

All of these overrode a `||domain^` block for the chosen device only, with no restart or reload:

| Rule | Effect |
|---|---|
| `@@\|\|domain^$client=192.0.2.10` | That address |
| `@@\|\|domain^$client=192.0.2.10\|192.0.2.11` | Both addresses |
| `@@\|\|domain^$client='Kids Tablet'` | The saved client with that name |

**A rule by name follows the client:** after the saved client's address was changed, the same rule applied to the new address only. So a kept allow can avoid being tied to an IP address, if the device is saved as a client in AdGuard Home. Creating that client is a settings change the app would have to make and undo.

### Question 6: per-device data

| Setting | Default | Effect when changed |
|---|---|---|
| Query log (`enabled`) | On | Off: nothing new is logged |
| `anonymize_client_ip` | Off | On: `127.0.0.2` shows as `127.0.0.0`, so devices can't be told apart |
| Retention (`interval`, milliseconds) | 90 days | |

Both are read from `GET /control/querylog/config`, so the app can check them before a capture.

### Not tested

- **Rules or saved clients by MAC address.** This needs AdGuard Home to be the DHCP server.
- **IPv6 clients.**
- **A very large log.** Whether one search stops partway through a log of hundreds of thousands of entries is unknown.
- **A real network:** how many pages a 30-minute capture needs there.

## Pi-hole

Tested on 2026-12-10 with **FTL v6.9**, the official Linux engine started locally with known traffic from several loopback addresses and a one-domain blocklist.

To repeat it, see the comment at the top of [`scripts/verify-api/pihole-local.sh`](../scripts/verify-api/pihole-local.sh).

### Summary

| Area | Verdict | Why |
|---|---|---|
| Troubleshoot capture | **Go** | The server filters by device and time, and paging has no gaps. |
| Temporary allows | **Go** | Tagged rules are easy to find and remove, existing rules aren't overwritten, and an app password is enough. |

### Question 1: filter the query log by device and time

`GET /api/queries` with `from`, `until` and `client_ip` returned exactly the matching queries.

- `from` and `until` are Unix seconds and accept fractions. Timestamps look like `1796879597.97434`.
- `client_ip` is exact. `*` works as a wildcard (`127.0.0.1*`).
- A parameter named `client` is **silently ignored** and returns every device. Use `client_ip`.
- Page with `length` and `start`, and send back the `cursor` from the first response. With it there were no gaps or repeats while new queries arrived. Without it, pages repeated queries.

**Capture design that follows:** one request with `client_ip`, `from` and `until`, paged with `start` and `cursor`.

### Question 3: tag rules

- A `holewatch-temp:…` comment is stored exactly. A 3,000-character comment with non-ASCII text was too.
- Adding a rule that already exists is refused (status 400) and the original is left alone.
- The same domain can have separate allow and deny rules, exact and regex. Delete by all three: type, kind and domain.
- **An update (`PUT`) that leaves out the comment erases it.** Always send the comment back.
- Deleting a rule that's already gone answers 404, which cleanup can treat as done.

**An app password is enough** for everything HoleWatch plans: reading queries and settings, adding and deleting rules, groups and clients, and pausing blocking. It can't change settings (status 403).

Saving a new app password signs out existing sessions (status 401), so the app has to sign in again when that happens.

### Question 5: allow a domain for one device

A normal allow rule overrode the blocklist within about a tenth of a second, with no gravity rebuild. For one device it takes three things:

1. A group, for example `holewatch-temp-<id>`.
2. A client entry for the device in the default group (0) **and** the new group.
3. The allow rule assigned to the new group only.

Only that device was allowed. Deleting the three restored blocking.

If the device already has a client entry, the app would have to add the group to it and take it out afterwards, without disturbing its other groups. That wasn't tested.

### Question 6: per-device data

By default the privacy level is 0 (everything shown), query logging is on, and queries are kept for 91 days.

| Privacy level | Domain | Device | Capture |
|---|---|---|---|
| 0 | Shown | Shown | Works |
| 1 | `hidden` | Shown | Useless: no domains |
| 2 | `hidden` | `0.0.0.0` | Useless |
| 3 | Nothing is returned | | Useless |

The app can read `misc.privacylevel` first, with an app password, and say why a capture won't work.

**Session limit:** Pi-hole allows 16 API sessions at once. The app should reuse one and log out when done.

### Not tested

- **Clients identified by MAC address, hostname or subnet,** and **IPv6 clients**.
- **A device that already has a client entry** (see question 5).
- **Queries older than Pi-hole keeps in memory.** Captures are recent, so they shouldn't need it.
- **A real network** and a very large log.
