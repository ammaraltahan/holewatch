# HoleWatch privacy policy

> **Draft.** Fill in the three `[PLACEHOLDERS]`, read it once against the current app, then publish it at a public URL for the store listings. Delete this note when you do.

_Last updated: [DATE]_

HoleWatch is a free, open-source mobile app that connects to Pi-hole and AdGuard Home servers that you run. It is published by [PUBLISHER NAME]. Questions about this policy: [CONTACT EMAIL].

HoleWatch is a third-party app. It isn't made, endorsed or supported by Pi-hole or AdGuard.

## The short version

HoleWatch doesn't collect your data. There are no accounts, no analytics, no advertising and no crash reporting. The app talks only to the servers you add, and what it saves stays on your device.

## What the app stores on your device

- **Server details you enter:** a name, the server address, a username (AdGuard Home only) and display settings such as the refresh interval. These are kept in the app's local storage.
- **Server passwords:** kept in the iOS Keychain or the Android Keystore, which are the system's protected storage.
- **Your theme choice:** light or dark.
- **Temporary session data:** while you use a Pi-hole server, the app holds a login session in memory only. It is discarded when you close the app. When you switch to another server, or edit or remove one, the app also asks that server to end the session.

Dashboard statistics, the query log and your rules are fetched from your server and shown on screen. The app doesn't save them to your device's storage.

## Where the data goes

The app sends requests only to the server addresses you add, for example your Pi-hole or AdGuard Home on your home network or over a VPN. Nothing is sent to the developer or to any third party. Because the data goes straight from your phone to your server, the publisher never receives your DNS queries, domain names, device names or passwords.

## Network security

The app allows plain `http://` connections so it can reach servers on a local network. Someone on the same network could read that traffic, including your password. Use `https://` or a VPN such as Tailscale or WireGuard if you don't fully trust the network.

## Permissions

- **Network access:** to reach your servers.
- **Local network access (iOS):** so the app can connect to devices on your home network.

The app doesn't ask for your location, contacts, camera, microphone, photos or files.

## Children

The app isn't directed at children and collects no personal information from anyone.

## Your control

Remove a server in the app and its details and password are deleted from your device. Uninstalling the app deletes everything it stored.

## Changes

If this policy changes, the new version will be published at the same address with a new date. The app's source code is public, so you can check these statements yourself: https://github.com/archmill/holewatch

## Contact

[CONTACT EMAIL]
