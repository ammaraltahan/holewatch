#!/usr/bin/env bash
# Answers Phase 0 questions 1, 3, 5 and 6 on a real Pi-hole engine that it starts
# itself. Nothing is installed: the run happens in throwaway namespaces with its
# own /etc, /var/log and /dev/shm, and no network except loopback.
#
# Needs Linux (or WSL), a pihole-FTL v6 release binary, and the file
# advanced/Templates/gravity.db.sql from the pi-hole/pi-hole repository:
#
#   scripts/verify-api/pihole-local.sh /path/to/pihole-FTL /path/to/gravity.db.sql
#
# Add `--out docs/api-captures/pihole-<version>` to save cleaned responses.
set -eu

if [ "${1:-}" != "--inside" ]; then
  exec unshare --user --map-root-user --net --mount --pid --fork --kill-child bash "$0" --inside "$@"
fi
shift
ftl="$(realpath "$1")"
schema="$(realpath "$2")"
shift 2

ip link set lo up
mount --make-rprivate /
etc="$(mktemp -d)"
cp -a /etc/. "$etc/" 2>/dev/null || true # a few root-only files can't be copied, and aren't needed
mount --bind "$etc" /etc
for dir in /run /var/log /dev/shm; do mount -t tmpfs tmpfs "$dir"; done
mkdir -p /etc/pihole /run/pihole /var/log/pihole

# A blocklist with one domain on it, standing in for what `pihole -g` would build.
"$ftl" sqlite3 /etc/pihole/gravity.db <"$schema"
"$ftl" sqlite3 /etc/pihole/gravity.db "
  insert into adlist(id, address, enabled) values (1, 'file:///holewatch-test-list', 1);
  insert or ignore into adlist_by_group(adlist_id, group_id) values (1, 0);
  insert into gravity(domain, adlist_id) values ('blocked.holewatch.example', 1);
  insert or replace into info(property, value)
    values ('updated', strftime('%s', 'now')), ('gravity_count', 1), ('antigravity_count', 0);"

node "$(dirname "$0")/pihole-local.mjs" "$ftl" "$@"
