# PayGuard Mobile — Expo App

Escrow mobile client for buyers and sellers, built with **Expo (SDK 57)** on React Native 0.86.

## Quick start

```sh
npm install          # install Expo SDK dependencies
npx expo start       # start the Expo dev server (Metro on :8081)
```

- **Android emulator (dev build):** `npm run android` → runs `expo run:android`, which generates the native project (CNG) and builds/installs a development client on the running emulator.
- **Physical iPhone 13 Pro Max:** scan the QR code shown by `expo start` with the **Expo Go** app (App Store), or press `i` for an iOS simulator build.
- **Physical Android device:** install **Expo Go** from the Play Store and scan the QR code (device and PC must be on the same network), or use a dev build.

> **Native folders:** `ios/` and `android/` are **not** kept in version control. Expo's Continuous Native Generation (CNG) regenerates them on demand via `npx expo prebuild` (run automatically by `expo run:android` / `expo run:ios`).

## API connectivity

The app resolves its API URL from `EXPO_PUBLIC_API_BASE_URL` at bundle time. If unset, Android emulators use `http://10.0.2.2:5001`. Physical devices should use the current HTTPS Dev Tunnel or staging URL.

Because a hardcoded LAN IP goes stale whenever DHCP reassigns the host PC's address, the configured URL is **probed before use**. If it does not answer, the app falls back to a previously-discovered URL, then LAN discovery (gateway/common-host probes and a `/24` sweep). Reachability uses the dependency-free liveness endpoint (`getLivenessUrl()`) — `/api/health/ready` 503s while Postgres/Redis are degraded, which would otherwise discard a perfectly usable server. `getReadinessUrl()` remains available for full diagnostics.

If discovery can't find the server (unusual subnet, firewall, tunnel), the address can be pinned on-device under **Settings → Connection → API Server Address** ("Use automatic" clears it). The override is stored in `SecureStorage` (`payguard.api_base_url_override`) and takes precedence over discovery, so it is never overwritten by a discovered URL.

**Dev builds only.** The free-text override is honoured only when `SERVER_OVERRIDE_ENABLED` is true — i.e. `__DEV__`, or a build with `EXPO_PUBLIC_ALLOW_SERVER_OVERRIDE=true` (internal test builds that need to type any address). In a release build the API is whatever was baked in at build time: an editable address would let anyone with the device (or the server-settings screen) send real logins and OTPs to a host of their choosing. Covered by `__tests__/ServerOverrideGating.test.ts` and `__tests__/ServerOverrideDisabledUi.test.tsx`.

**Switching servers in a release build.** Set `EXPO_PUBLIC_ALT_SERVERS=https://staging.payguard.ng,https://api.payguard.ng` at build time and the same screen offers a **picker** over that list (plus "use the default") instead of a text box — the trusted hosts are decided by the release engineer, not by whoever holds the device. The stored value is re-validated against the list on every read, so an address left behind by a dev build (or written straight into storage) is ignored and cleared. Without the variable, the screen shows a fixed-address notice. Covered by `__tests__/ServerChoice.test.ts` and `__tests__/ServerChoiceUi.test.tsx`.

The same resolved base URL is used by REST and SignalR.

### Lockdown status

The **System Lockdown Active** banner is raised when the API answers a gated write with a
lockdown `503`. That alone can never prove a lockdown has been *lifted*, so the state is
confirmed against the public status endpoint:

```http
GET /api/v1/system/lockdown        # no auth required
{ "global": false, "aspects": ["registration"], "active": true, "checkedAt": "…" }
```

`LockdownBanner` calls this on mount, every `LOCKDOWN_POLL_MS` (60s) and when the app
returns to the foreground, so the banner clears by itself shortly after an admin lifts the
lockdown — no failing request or app restart needed. The request is deliberately made with
bare `axios` (not the shared client) so it cannot trip the client's own 503 detection, and
it asks for JSON explicitly: a server without the endpoint answers with its SPA fallback,
and that HTML is cacheable — a cached copy would otherwise read as "no lockdown". A body
that isn't the status payload, or an unreachable endpoint, leaves the last known state
alone. A `LOCKDOWN_TTL_MS` (120s) expiry covers a client whose poll cannot run at all.

### Running the tunnel (Windows)

The `devtunnel` CLI is a **global** tool (`winget install Microsoft.devtunnel`) — it is not tied to any project folder and can be run from anywhere. One-time setup:

```sh
winget install Microsoft.devtunnel   # install the Dev Tunnels CLI (global)
devtunnel user login                 # sign in with a Microsoft / GitHub account
```

Create a **persistent** tunnel, add port 5105 to it, then host it (the CLI refuses to add ports while hosting an existing tunnel — add the port first):

```sh
devtunnel create -a                          # one-time: persistent tunnel with anonymous access
devtunnel port create -p 5105 --protocol http
devtunnel host giant-cat-qw024c4.uks1       # keep this terminal running
```

The `Hosting port 5105 at https://...` line in the output is the base URL the app uses. If you ever create a fresh tunnel, the URL changes — see below for how to point the app at it.

> **Note:** the URL subdomain (`zrm0cckl`) is **not** the tunnel name (`giant-cat-qw024c4`) — Dev Tunnels uses a routing subdomain. That's normal, and the URL stays **stable** as long as you host the same persistent tunnel.

> **Important:** `devtunnel host -p 5105` *without* a tunnel ID creates a **temporary** tunnel with a new URL on every run — always create a persistent tunnel and host **by ID**.

### Base URL configuration

`API_BASE_URL` in `src/utils/network.ts` defaults to the Android emulator URL. It can be overridden per environment with the `EXPO_PUBLIC_API_BASE_URL` env var (see `.env.example`), which Expo inlines at bundle time — set it in `.env` for `expo start`, or in an `eas.json` build-profile `env` block / EAS env for cloud builds.

The resolved address is never rendered to the user. The acceptance-contract screen's status pill reads
"Connected" / "Offline" without the host, because it sits in front of registration and printing a raw
internal address (`10.0.2.2:5001`, `192.168.0.160:5001`) would hand the backend's address to anyone who
taps Register while telling the user nothing they can act on. The address stays in the console log
(and on the Server settings screen) for diagnostics — a stale configured URL logging via `console.log`
rather than `console.warn`, since DHCP moving the host PC is the expected case that discovery exists to
handle, not a failure.

## Fonts

Bundled fonts (Comfortaa, JetBrains Mono, Ubuntu) are loaded at startup in `App.tsx` via `expo-font` and registered for native builds through the `expo-font` config plugin in `app.json`.

## Scripts

| Command          | Description                                    |
| ---------------- | ---------------------------------------------- |
| `npm start`      | `expo start` (Metro dev server)                |
| `npm run android`| `expo run:android` (dev client on emulator)    |
| `npm run ios`    | `expo start` (QR/Expo Go / iOS)                |
| `npm test`       | Jest (jest-expo preset)                        |
| `npm run lint`   | ESLint                                         |
| `npm run typecheck` | `tsc --noEmit`                              |

## EAS Build & Submit (iOS without a Mac)

EAS builds native binaries **in the cloud** (Apple infrastructure), so an iPhone app can be built from this Windows PC — no Mac required. Configuration lives in `eas.json` with three build profiles: **development** (dev client), **preview** (internal/Ad-Hoc install), and **production** (store).

### One-time setup

```sh
npx eas-cli login                 # sign in with your Expo account
npx eas-cli init                  # links this project to EAS (adds expo.extra.eas.projectId to app.json)

# iOS only: register your physical iPhone (required once per device)
npx eas-cli device:create         # follow the prompt — opens a profile on your phone in Safari
```

> **Prerequisites**
> - An **Apple Developer Program** membership ($99/year) is required to sign any build that runs on a physical iPhone (development/Ad-Hoc/App Store).
> - An **Expo account** (free) for EAS Build and the dev client.
> - **Commit your changes** first — EAS Build uploads the project from git and will prompt (or fail in CI) if the working tree is dirty.

### Build the development client for your iPhone

```sh
npx eas-cli build --platform ios --profile development
```

When the cloud build finishes, scan the QR code with your iPhone camera to install the dev client. Then run Metro on this PC and connect the phone to it:

```sh
npx expo start --dev-client
```

> **Networking:** the phone loads the JS bundle from Metro on **port 8081**, so it must be on the **same Wi-Fi as this PC**. API traffic goes through the Dev Tunnel (port 5105) as usual. If the phone can't reach the PC's LAN, tunnel Metro as well (`devtunnel host -p 8081`) and point the dev client at it via `EXPO_PACKAGER_PROXY_URL`.

### Other profiles

```sh
npx eas-cli build --platform ios --profile preview    # Ad-Hoc .ipa to share with your iPhone
npx eas-cli build --platform android --profile preview # shareable .apk (also handy for physical Androids)
npx eas-cli build --platform android --profile production
```

### Submit to stores

Fill in the placeholder Apple IDs in `eas.json` (`appleId`, `appleTeamId`, `ascAppId`) and add your Google Play service account JSON (path set via `serviceAccountKeyPath`), then:

```sh
npx eas-cli build --profile production     # store-distribution build (required for submission)
npx eas-cli submit --profile production    # uploads to App Store Connect / Google Play
```

After submission, the iOS build appears in **TestFlight** automatically (and the App Store once approved). Note: Ad-Hoc **preview** builds cannot be submitted to TestFlight — only store-distribution (`production`) builds can.

> **Heads-up:** builds embed the API URL from `API_BASE_URL` in `src/utils/network.ts` (defaults to the Android emulator URL). That's fine for on-device testing, but set `EXPO_PUBLIC_API_BASE_URL` to your real backend URL in the production profile's `env` block before any App Store submission.
