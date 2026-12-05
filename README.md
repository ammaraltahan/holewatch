# HoleWatch Mobile (React Native + Expo + Redux Toolkit)

This `/mobile` directory contains the native **React Native (Expo)** application for **HoleWatch** — a Pi-hole DNS traffic monitor and domain rule manager powered by **Redux Toolkit & RTK Query (`piholeApi`)**.

> **Why is there also a web app in the root directory?**
> AI Studio's live preview environment runs web apps on port `3000` (Vite + React + Express). Because AI Studio cannot boot an iOS Simulator or Android Emulator in the browser preview, the root directory provides the interactive web preview while `/mobile` delivers the complete, standalone React Native Expo project when you download the repository.

## Features
- **Redux Toolkit + RTK Query (`mobile/src/store/piholeApi.ts`)**: Typed `getSnapshot`, `testConnection`, `setBlocking` (with optimistic cache updates), `addRule`, `toggleRule`, `deleteRule`, and `simulateLookup` endpoints.
- **Direct Pi-hole API Support (`v6` & `v5`)**: Native `fetch` directly to your Pi-hole over LAN or Tailscale (`http://192.168.x.x` or `http://pi.hole`) without browser CORS restrictions, plus a built-in **Local Sandbox** mode for instant testing.
- **Literal & Regex Domain Rules**: Block or allow single domains (`metrics.icloud.com`) or regular expressions (`^ad[sx]?[0-9]*\.`) with real-time syntax validation, regex presets, and a Rule Match Tester.
- **Live Query Stream & Traffic Overview**: Auto-polling KPI cards, touchable DNS traffic interval chart, top blocked/permitted domains, and tap-to-block from any query log row.

## Running the React Native App

1. Navigate to the mobile directory and install dependencies:
   ```bash
   cd mobile
   npm install
   ```

2. Run TypeScript check (optional):
   ```bash
   npm run typecheck
   ```

3. Start the Expo dev server:
   ```bash
   npx expo start
   ```
   - Scan the QR code with **Expo Go** on iOS or Android (on the same Wi-Fi/LAN as your Pi-hole), or press `i` for iOS Simulator / `a` for Android Emulator.

## Connecting to Your Pi-hole
- Open the **Connect** tab inside the app and switch from **Local Sandbox** to **Remote Pi-hole**.
- **Pi-hole v6**: Enter your server base URL (e.g., `http://192.168.1.10`) and your Pi-hole App Password / Web Password.
- **Pi-hole v5**: Select `Pi-hole v5 (/admin/api.php)`, enter your server URL, and paste your API Token.
- Local HTTP networking (`NSAllowsLocalNetworking` on iOS and `usesCleartextTraffic` on Android) is already configured in `mobile/app.json`.
