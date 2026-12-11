# API verification (Phase 0)

What real servers actually do, for the API behaviour HoleWatch plans to rely on.

- **Part A:** filtering the query log (question 1), tagging rules (3), allowing a domain for one device (5) and whether the server keeps per-device data (6).
- **[Part B](#part-b):** which list blocked a query (2), Pi-hole's Teleporter (4), device lists (7) and long-term history (8).

**Status:** Part A signed off by the project owner on 2026-12-11, based on local tests of both servers. Part B tested on 2026-12-11, **not signed off yet**. What wasn't tested is listed in each part.

## Part A overall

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

**Capture design that follows:** request `search="<client IP>"` with `limit=500` and `offset` 0, 500, 1000… (send `offset` even when it's 0: see [question 8](#question-8-long-term-history)), remove repeats, and stop after the first page that reaches past the capture's start time (read one more, because order isn't strict). Then keep only entries inside the window.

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

## Part B

Tested on 2026-12-11 with Pi-hole **FTL v6.9** and AdGuard Home **v1.0.2** and **v0.107.80**, started locally on a small virtual network of fake devices. Long-term history was made up and written straight into each server's storage.

To repeat it, see the comment at the top of [`scripts/verify-api/part-b.sh`](../scripts/verify-api/part-b.sh).

### Part B overall

| Feature | Pi-hole | AdGuard Home |
|---|---|---|
| Which list blocked it | **Adjust:** names one list; ask `/api/search` for the rest | **Adjust:** names one rule, with no way to get the others |
| Silent devices | **Go,** using `lastQuery` | **Adjust:** only "went quiet", worked out from the query log |
| Blocked since | **Go** | **Go,** sending `offset` |
| Networks (merging logs) | **Go:** timestamps to the microsecond | **Go:** timestamps to the nanosecond |

Merging logs from two servers also needs their clocks to agree, which wasn't tested.

### Question 2: which list blocked it

**Pi-hole.** Each query has a `list_id`:

| Blocked by | `status` | `list_id` |
|---|---|---|
| A blocklist | `GRAVITY` | **Negative: `-(list id + 2)`.** List 1 shows as `-3`, list 40 as `-42` |
| An exact deny rule | `DENYLIST` | The rule's id from `/api/domains` |
| A regex rule | `REGEX` | The rule's id from `/api/domains` |
| Any of these, through a CNAME | `…_CNAME` | As above, and `cname` holds the domain that matched |

- When three lists held a domain, only one was reported. `GET /api/search/{domain}` returned all three.
- For a CNAME block, search for the `cname` value. Searching for the domain that was asked finds nothing.
- The long-term database keeps `list_id`.
- The `-(id + 2)` encoding isn't in the API documentation, so a new version could change it. The check script fails if it does.

**AdGuard Home.** Each blocked entry has `rules[]` with the rule's `text` and `filter_list_id`:

| `filter_list_id` | Meaning |
|---|---|
| `0` | Custom rules |
| `-2` | A blocked service |
| Anything else seen | A blocklist: match it to `filters[].id` from `/control/filtering/status` |

- Only the rule that was applied is reported, even when two lists hold the domain. A custom rule was reported ahead of a list.
- For a CNAME block, the rule is the target's, and `original_answer` shows the CNAME. `/control/filtering/check_host` doesn't follow it and says the domain isn't blocked.
- Old entries keep the id of a list that has since been removed, so the app needs a fallback name.

### Question 4: Pi-hole Teleporter

Not tested, by decision: the app won't use it. From the official spec:

- `GET /api/teleporter` returns a zip that includes password hashes and the 2FA secret.
- `POST /api/teleporter` overwrites the current configuration. An `import` object can limit what's restored.
- An app password without `webserver.api.app_sudo` gets a 403 from both.

Whether an import brings over network and DHCP settings, or interrupts DNS, is unknown.

### Question 7: device lists

**Pi-hole**, `GET /api/network/devices`, updated about once a minute:

- **It only lists devices that have asked Pi-hole something.** A device that reached the server without making a DNS request was left out, although the system's own neighbour table had it.
- `lastQuery` moved when the device asked again. **Use it for "silent".**
- **`lastSeen` doesn't mean the device is active.** It kept moving for several minutes for a device that had stopped sending anything.
- A random (private) MAC address appears as an ordinary device, so a phone that changes its address will look like a new device and the old one will look silent.

**AdGuard Home**, `GET /control/clients`:

- `auto_clients` has `ip`, `name` and `source`, and **no last-seen time**.
- It isn't a list of devices that use the server: one that had just made a request was missing, and one that never had was listed. The sources seen were `ARP` and `etc/hosts`.
- "Went quiet" has to come from the query log: the newest entry for each address.

### Question 8: long-term history

One domain, one device, over 7 days, on a desktop PC:

| Server | History stored | Time | Kept by default |
|---|---|---|---|
| Pi-hole | 1.5 million queries over 30 days | Under 0.1 s | 91 days |
| AdGuard Home | 350,000 queries over 7 days | About 0.5 s | 90 days |

- **Pi-hole:** add `disk=true`. Without it only the last day is searched.
- **AdGuard Home 0.107.80 gives partial results without `offset`.** One request searched only the newest day or so of the 7, and found 10 of 70 matches. With `offset=0` it found all 70. Version 1.0.2 found all of them either way. Always send `offset`.

Both are well inside the few seconds that "blocked since" needs. A Raspberry Pi with an SD card will be much slower, and that wasn't measured.

### Part B not tested

- **Real hardware,** and how long Pi-hole's `lastSeen` keeps moving on a real network.
- **Devices behind another router,** which Pi-hole's developers say its device table can't see.
- **MAC vendor names** (the test had no vendor database), **IPv6 devices**, and AdGuard Home clients learned from DHCP or reverse DNS.
- **Allowlists** (as opposed to allow rules) in "which list".
