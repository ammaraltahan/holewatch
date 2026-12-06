# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for a security problem.

Use GitHub's private reporting instead: go to the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and which version of HoleWatch and which server (Pi-hole or AdGuard Home) it affects.

You'll get an answer as soon as a maintainer can respond. This is a volunteer project, so please be patient. Fixes are released as soon as they're ready, and reporters are credited if they wish.

## Supported versions

Security fixes go into the latest release and the `main` branch.

## What HoleWatch stores and sends

- **Passwords** are kept in the iOS Keychain or Android Keystore through `expo-secure-store`. They aren't written to AsyncStorage or logs.
- **Server addresses, labels and settings** are stored in AsyncStorage on the device.
- **Pi-hole sessions** are kept in memory only. **AdGuard Home** requests use HTTP Basic authentication.
- The app has no analytics or tracking and sends requests only to the servers you add.

## Known limitation: plain HTTP

To reach servers on a local network, the app allows plain `http://` connections (`usesCleartextTraffic` on Android, App Transport Security exceptions on iOS). Traffic between your phone and a server over plain HTTP, including the password, can be read by anyone on the same network. Use `https://` or a VPN such as Tailscale or WireGuard if you don't fully trust the network, and never expose your Pi-hole or AdGuard Home to the internet.
