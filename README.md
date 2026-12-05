# HoleWatch

A mobile app for monitoring and managing [Pi-hole](https://pi-hole.net/) v6 servers, built with React Native, Expo and Redux Toolkit (RTK Query).

## Features

- **Dashboard:** total and blocked queries, percent blocked, active clients, a 24-bucket traffic chart, and top blocked domains, permitted domains and clients. It polls automatically at an interval you choose.
- **Blocking control:** pause DNS blocking for 5 or 15 minutes, disable it, or resume it from the dashboard or the header.
- **Query log:** recent DNS queries with search and status filters (blocked, allowed, cached). Tap any domain to add a rule for it.
- **Domain rules:** add or remove allow and deny rules, as exact domains or regular expressions, with input validation, regex presets and a rule match tester.
- **Multiple servers:** save several Pi-holes and switch between them on the Connect tab.
- **Secure credentials:** passwords are kept in the iOS Keychain or Android Keystore through `expo-secure-store`, never in plain storage.

## Requirements

- Pi-hole **v6 or later**. The legacy v5 API (`/admin/api.php`) isn't supported.
- Your phone must be able to reach the Pi-hole, for example on the same LAN or over Tailscale. Plain `http://` addresses work; local networking is enabled in `app.json`.
- Node.js and npm.
- To build the app: an [Expo](https://expo.dev/) account for cloud builds with EAS, or Android Studio with the Android SDK for local builds.

## Getting started

HoleWatch uses native modules (such as `expo-secure-store`), so it runs in a **development build**, not Expo Go.

1. Install dependencies:
   ```bash
   npm install
   ```

2. Build and install the dev client. You only need to do this again after adding or upgrading a native package.

   - **Cloud build (EAS):**
     ```bash
     npm run build:dev:android
     ```
     Install the APK from the link EAS gives you. For iOS, use `npm run build:dev:ios`.

   - **Local Android APK:**
     ```bash
     npx expo prebuild --platform android
     cd android
     ./gradlew assembleDebug
     ```
     The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`; copy it to your phone and install it. In PowerShell, run `.\gradlew.bat assembleDebug` instead.

   - **Straight to an emulator or USB device:**
     ```bash
     npm run android
     ```

3. Start the dev server and open the app on your phone:
   ```bash
   npm start
   ```

4. In the app, open the **Connect** tab (it opens there on first launch). Add your server's address, such as `http://192.168.1.10`, and your Pi-hole web or app password. Use **Test Connection** to check it before saving.

> **Windows builds:** the `plugins/withLatestCmake.js` config plugin points Gradle at the newest CMake in your Android SDK, because the default CMake can't handle the long build paths React Native creates on Windows. Install a recent CMake through the Android SDK Manager and enable Windows long paths (`LongPathsEnabled = 1`).

## Installing a standalone build

To run HoleWatch on your phone without the dev server, build a release APK:

```bash
npm run build:apk
```

This regenerates the native Android project (so `app.json` and icon changes are always applied), runs Gradle, and copies the result to `builds/holewatch-<version>-<commit>-release.apk`. Copy that file to your phone and install it.

Local release builds are signed with Expo's debug key: fine for your own devices, not for the Play Store. For store builds, use EAS (`eas build --profile production --platform android`), which creates and keeps a proper signing key.

## Development

| Command | What it does |
|---|---|
| `npm start` | Start the Metro dev server for the dev client |
| `npm run android` / `npm run ios` | Build and run on an emulator or connected device |
| `npm run typecheck` | Type-check the project with `tsc` |
| `npm run build:apk` | Build a standalone release APK locally and copy it to `builds/` (add `-- --debug` for a dev-client APK) |
| `npm run icons` | Regenerate the app icons in `assets/` from `scripts/generate-icons.mjs` |
| `npm run build:dev:android` / `npm run build:dev:ios` | Build a dev client with EAS |

## Project structure

```
App.tsx                  App shell: header, tabs, storage hydration
src/
  api/
    piholeApi.ts         RTK Query API slice (createApi)
    baseQuery.ts         Base query: active server, v6 login, session renewal, retry on 401
    piholeDtos.ts        Raw Pi-hole v6 response types
    errors.ts            Turns API errors into readable messages
    endpoints/           Endpoints per resource: stats, queries, blocking, domains, connection
  store/
    index.ts             Store setup, refetch on app focus
    piholeSlice.ts       UI state and saved server profiles
    sessionSlice.ts      Pi-hole login sessions (in memory)
    listeners.ts         Clears the API cache when the active server changes
  screens/               Overview, Queries, Rules and Connect tabs
  components/            Shared UI (traffic chart, rule sheet, loading and error state)
  hooks/                 Shared query options and pull-to-refresh
  services/secretStore.ts  Password storage (Keychain / Keystore)
  utils/piholeRules.ts   Domain and regex validation, rule matching, formatting
plugins/                 Expo config plugins
```

Endpoints follow RTK Query conventions: each one declares its request with `query`, maps the raw response to an app model in `transformResponse`, and uses cache tags so rule changes refresh the list automatically. Screens subscribe only to the data they show, and the cache shares results between screens.

## License

[MIT](LICENSE)
