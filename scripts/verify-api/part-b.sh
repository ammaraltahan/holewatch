#!/usr/bin/env bash
# Answers Phase 0 questions 2, 7 and 8 on a real server that it starts itself,
# with a small virtual network of fake devices around it. Nothing is installed:
# the run happens in throwaway namespaces with its own /etc, /run, /var/log and
# /dev/shm, and no connection to any real network.
#
# Needs Linux (or WSL) with `ip` and `ping`.
#
#   scripts/verify-api/part-b.sh pihole /path/to/pihole-FTL /path/to/gravity.db.sql
#   scripts/verify-api/part-b.sh adguard /path/to/AdGuardHome
#
# Add `--out docs/api-captures/<server>-<version>` to save cleaned responses.
set -eu

if [ "${1:-}" != "--inside" ]; then
  exec unshare --user --map-root-user --net --mount --pid --fork --kill-child bash "$0" --inside "$@"
fi
shift
server="$1"
binary="$(realpath "$2")"
shift 2

ip link set lo up
mount --make-rprivate /
etc="$(mktemp -d)"
cp -a /etc/. "$etc/" 2>/dev/null || true # a few root-only files can't be copied, and aren't needed
mount --bind "$etc" /etc
for dir in /run /var/log /dev/shm; do mount -t tmpfs tmpfs "$dir"; done

# The server's own address, and four devices on a bridge, each with its own MAC.
ip link add br0 type bridge
ip addr add 10.77.0.1/24 dev br0
ip link set br0 up
add_device() { # name, MAC address, last part of the IP address
  ip netns add "$1"
  ip link add "v-$1" type veth peer name eth0 netns "$1"
  ip link set "v-$1" master br0 up
  nsenter --net="/run/netns/$1" ip link set lo up
  nsenter --net="/run/netns/$1" ip link set eth0 address "$2"
  nsenter --net="/run/netns/$1" ip addr add "10.77.0.$3/24" dev eth0
  nsenter --net="/run/netns/$1" ip link set eth0 up
}
add_device uses-dns b8:27:eb:00:00:0a 10
add_device random-mac 5a:1f:c3:9e:00:0b 11 # "locally administered", like a phone's private address
add_device no-dns b8:27:eb:00:00:0c 12     # reaches the server, but never asks it anything
add_device elsewhere b8:27:eb:00:00:0d 13  # only ever talks to another device

here="$(dirname "$0")"
case "$server" in
  pihole)
    schema="$(realpath "$1")"
    shift
    mkdir -p /etc/pihole /run/pihole /var/log/pihole
    "$binary" sqlite3 /etc/pihole/gravity.db <"$schema"
    node "$here/part-b-pihole.mjs" "$binary" "$@"
    ;;
  adguard)
    echo "10.77.0.10 from-hosts-file" >>/etc/hosts
    node "$here/part-b-adguard.mjs" "$binary" "$@"
    ;;
  *)
    echo "The first argument must be pihole or adguard." >&2
    exit 1
    ;;
esac
