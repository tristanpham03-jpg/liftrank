# SBLift for iPhone with Capacitor: architecture and prototype plan (2026-11-23)

Status: **plan only.** Nothing in the website changes and nothing is deployed. This extends `docs/ios-packaging.md` with what the code review found.

## Recommendation: a Capacitor 8 shell in "remote mode"
- **What it is:** a native iOS app whose web view loads the live site (`server.url`), in its own `ios-app/` folder with its own `package.json`. The Next.js project, its build and Vercel are untouched, and the website keeps working exactly as today.
- **Why not a bundled ("static export") app:** SBLift can't be exported to static files without a rewrite:
  - **Server rendering:** pages render per user on the server (Supabase cookies, RLS).
  - **Server actions:** 13 modules hold every write.
  - **Route handlers:** 9 (auth confirm and sign-out, invite continue, share images and cards, splash, cron).
  - **The proxy:** it decides auth redirects and real 404s.

  A bundled app would need all of that rebuilt as client-side API calls. Remote mode keeps one codebase and one set of security rules.

## How each part behaves inside the app

| Area | In the iPhone app | Change needed |
|---|---|---|
| Pages, server actions, proxy, 404s | Same as Safari: requests go to the same site | None |
| Supabase sign-in (email + password) | Works. Session cookies live in the app's own WebKit store and persist across launches | None |
| Separate from Safari | The app and Safari don't share cookies: you sign in once in the app | None (expected) |
| **Email links** (confirm sign-up, reset password, group/friend invites) | Mail opens them in **Safari**, not the app. Sign-up confirmation and password reset use PKCE: the code only completes in the browser that started it, so a sign-up begun in the app fails in Safari ("link expired") or signs Safari in instead | **Universal Links** (below), and/or Supabase email templates that use `token_hash` links (complete anywhere; `/auth/confirm` already supports both) |
| Google sign-in | Off today (`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`). If turned on, Google blocks sign-in inside embedded web views, so it must open a native sheet (ASWebAuthenticationSession), and Apple then requires **Sign in with Apple** too | None while it's off |
| Private R2 uploads | Same flow: the page's origin is still the site, so the bucket's CORS already allows it. Record video / Upload video open the native camera and library | Info.plist camera, microphone and photo-library usage text |
| Uploads in the background | iOS suspends the web view about 30 s after you leave the app, so an upload stops if you switch apps mid-upload (the same limit as Safari; the app can't warn "Leave site?") | Later: a native background-upload plugin (URLSession) that PUTs the file to the same presigned URL. The server side is unchanged |
| Camera roll picks | iOS may hand over an H.264 copy ("Most Compatible"); often smaller, always playable | None |
| Startup screen | A native launch screen (dark navy + wordmark) shows instantly; no web launch images or white flash | Native launch storyboard |
| No network | Remote mode needs the network. Without one, a bundled offline page explains it and retries | `webDir` with one offline page + `server.errorPath` |
| External links (technique videos, OpenStreetMap) | Capacitor opens other domains in Safari, keeping the app pinned to SBLift | Allow only the SBLift domain to navigate inside the app |
| Back navigation | The in-app Back button works as on the web; an edge-swipe back can be enabled on the web view | One config flag |
| Safe areas, status bar | Already handled (`viewport-fit=cover`, `--safe-bottom`) | Status bar style dark, background `#0F131D` |
| Knowing it's the app | The app appends `SBLiftApp/<version>` to its user agent, and `window.Capacitor` exists | Optional, later: hide "Add to Home Screen" tips, use native share and haptics. Browser users see no change |
| Security | The app bundle contains only config and the offline page: no keys or secrets. All protections stay server-side (RLS, definer functions, throttling) | Keep navigation pinned to the SBLift domain |

### Universal Links (the one website change the prototype needs, and it's additive)
- **The file:** serve `/.well-known/apple-app-site-association` (JSON) from the site, listing the app's ID and the paths the app should open: `/auth/confirm`, `/invite/*`, `/f/*`, and app pages like `/training/*`.
- **The app side:** the Associated Domains entitlement (`applinks:<domain>`). An `appUrlOpen` listener loads the tapped URL in the web view, where the PKCE cookie lives, so sign-up confirmation and resets finish in the app.
- **Effect on the web:** none; browsers never request that file.
- **Domain choice:** links are tied to the domain. If SBLift moves to its own domain later, the app needs an update, plus the Supabase redirect URLs and R2 CORS. **Recommendation: settle the SBLift domain before TestFlight.**

## Prototype plan (runs in the Simulator and on your iPhone)
**Phase 0: prerequisites (yours)**
- Install **Xcode** (full; this Mac has only the command-line tools), then `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`, and add the iOS platform in Xcode.
- An Apple ID is enough to run on your own iPhone (free provisioning, re-sign every 7 days).
- The **Apple Developer Program** (annual fee) is needed only for TestFlight and the App Store.
- Decide the bundle ID (e.g. `app.sblift.ios`) and the app name ("SBLift").
- The icon waits for the logo (no generated artwork). The prototype uses a plain placeholder.

**Phase 1: the shell (no website change)**
1. `ios-app/` with `@capacitor/core`, `@capacitor/cli` and `@capacitor/ios` 8.x.
2. `capacitor.config.ts`:
   - `appId` and `appName`;
   - `server.url` = the production site (or a preview URL for testing);
   - `webDir: "www"` (the offline page only), plus `errorPath`;
   - `ios.contentInset: "never"`, background `#0F131D`;
   - `appendUserAgent: "SBLiftApp/0.1"`;
   - navigation limited to the SBLift domain.
3. `npx cap add ios`; Info.plist usage text for camera, microphone and photos; a dark launch screen.
4. Run it in the iPhone Simulator and check sign-in, Training, recordings, Settings and Back navigation.

**Phase 2: test matrix (Simulator plus your iPhone)**
- **Accounts:** sign up, confirm, sign in, sign out, reset password, delete account (required by Apple).
- **Training:** start a workout, type sets, background the app for 5 minutes and come back, End and save.
- **Recordings:** record in-app, upload from Photos, watch playback, delete; the 250 MB storage limit message.
- **Other:** invites (in-app and from links), external links opening in Safari, offline launch, rotation locked to portrait, safe areas on SE, 15 and 15 Pro Max sizes.

**Phase 3: links (one additive website change, needs approval)**
- The AASA route, the entitlement and the `appUrlOpen` handler.
- Then test sign-up confirmation, password reset, group and friend invites from Mail on the device.

**Phase 4: native value (helps App Store review guideline 4.2, "not just a website")**
- **First:** haptics on set entry, the native share sheet, network-aware retry, edge-swipe back.
- **Later:**
  - background uploads (native URLSession) for recordings;
  - a Live Activity for the active workout;
  - push notifications (friend requests, first place), which need APNs keys and a sender.

**Phase 5: TestFlight (needs the Developer Program)**
- Signing, the privacy manifest and App Store privacy labels (email, username, training data, optional photos and videos; no tracking).
- Review notes: user-generated-content moderation (report, block) and account deletion are in place.

## Limitations and decisions to make
- **Online only:** the app needs a connection, like the website. Offline logging would mean a local-first rewrite of the logger.
- **Uploads stop when you leave the app** until the native background-upload plugin exists (Phase 4).
- **Separate sign-in from Safari:** the app has its own cookie store.
- **Payments:** if Pro storage is sold inside the iOS app, Apple's in-app purchase rules apply to digital goods. The safe default is StoreKit in the app, with entitlements still set server-side from verified receipts or webhooks. Decide before adding Pro.
- **App Store risk (4.2):** a thin wrapper can be rejected. The camera and recording flow plus Phase 4 features make SBLift's case.
- **Domain:** moving domains after launch means an app update; settle it first.
- **Building here:** this Mac can't build iOS apps until Xcode is installed.

## Effort (rough)
- **Phase 1–2 (prototype on your phone):** 1–2 days once Xcode is installed.
- **Phase 3 (Universal Links):** about half a day plus device testing.
- **Phase 4:**
  - first items: 1–2 days;
  - background uploads: about 2–3 days;
  - Live Activity: about 2–3 days;
  - push: about 2–3 days, plus a sender.
