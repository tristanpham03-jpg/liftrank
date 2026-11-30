# SBLift for iPhone (`ios-app/`)

A Capacitor 8 app that loads the SBLift website in a native shell ("remote mode"). The website, its build and
Vercel are unchanged: the app is a separate folder with its own `package.json`, ignored by the website's
lint, typecheck and Vercel upload (`.vercelignore`). Background and decisions: `docs/ios-capacitor-plan.md`.

- **Bundle ID:** `app.sblift.ios` · **Name:** SBLift · **Version:** 0.1.0 (build 1) · **iOS 15+**, iPhone, portrait.
- **What's in the bundle:** the config, an offline page and the launch screen. No keys or secrets; every
  page, sign-in and security rule is the website's own.

## What the app adds over Safari

| Area | How |
|---|---|
| Launch | Native launch screen (SBLift mark on navy). It stays up until the first page has loaded (`SceneDelegate.swift`, launch cover), so there's no white or empty frame. |
| Offline | `www/offline.html`: "SBLift can't connect", with Try again. It also retries by itself when the connection returns and every 15 s. |
| Navigation | Only the SBLift site opens inside the app; every other link (technique videos, maps) opens in Safari. Edge-swipe back and forward through the site's history. |
| Links | `sblift://<path>` opens that page (for testing and future use). Universal Links (`https://<site>/auth/confirm…`, `/reset-password`, `/invite/*`, `/f/*`) once a paid Apple team is set up (below). Only the site's own host is ever loaded. |
| Share | The iOS share sheet for invite links, profile and PR links, and PR card images (`SBLiftNative.shareFile`: in the app the image can't be "downloaded", so it goes to the share sheet, where Save Image is offered). |
| Haptics | A light tap on + Set; success when a workout is saved or a video finishes uploading; an error buzz when saving fails. |
| Backgrounding | Leaving the app asks iOS for its usual grace period (about 30 s), so an in-flight autosave, finish or upload can complete. |
| Permissions | Camera, microphone and photo-library prompts with SBLift's own wording (recordings stay private). |
| Status bar, safe areas | Light status bar over the dark app; the site pads for the notch and home indicator itself. |
| Privacy | `PrivacyInfo.xcprivacy`: no tracking. Collected and linked to the user: email, user ID, fitness data, photos and videos, other user content (for app functionality), and product interaction (analytics). |

The website notices the app only through `window.Capacitor` (`src/lib/native.ts`). In browsers every helper
does nothing and the existing behaviour is unchanged.

## Build and run

Prerequisites: Xcode (installed: 27.2), plus an iOS Simulator runtime (Xcode → Settings → Components).
No CocoaPods: Capacitor 8 uses Swift Package Manager.

```bash
cd ios-app && npm install
```

```bash
npm run sync        # copies www/ and the config into the Xcode project (production site)
```

```bash
npm run build:sim   # compile check for the Simulator (no signing)
```

```bash
npm run open        # opens ios/App/App.xcodeproj in Xcode
```

To point the app at another server (a Vercel preview, or a local build), sync with `SBLIFT_URL`:

```bash
SBLIFT_URL=http://localhost:3000 npm run sync
```

Run `npm run sync` again (without `SBLIFT_URL`) before building for your phone, so it loads the real site.

## Install on your iPhone (free, with your Apple ID)

1. `cd ios-app && npm run sync && npm run open`.
2. In Xcode: **Settings → Accounts → +** and sign in with your Apple ID (this creates a free "Personal Team").
3. Select the **App** target → **Signing & Capabilities**: tick *Automatically manage signing* and pick your
   Personal Team. If Xcode says the bundle ID is taken, change it to something unique, e.g. `app.sblift.ios.<yourname>`
   (only for this personal build).
4. Connect the iPhone by cable, unlock it and tap **Trust**. On the phone: **Settings → Privacy & Security →
   Developer Mode → On** (it restarts).
5. In Xcode, choose your iPhone as the run destination and press **Run** (⌘R) with the **Debug** scheme.
6. The first launch is blocked until you trust the developer: on the phone, **Settings → General → VPN &
   Device Management → your Apple ID → Trust**.

Free provisioning lasts 7 days; run it from Xcode again to renew. Universal Links can't be used with a free
team (Apple only signs the Associated Domains entitlement for paid teams), so the Debug build leaves it out;
`sblift://` links work.

## TestFlight (needs the Apple Developer Program, annual fee: your decision)

1. Join the Apple Developer Program and note the **Team ID** (developer.apple.com → Membership).
2. In App Store Connect, create the app: bundle ID `app.sblift.ios`, name SBLift, primary language English.
3. **Universal Links (recommended before inviting testers):**
   - Set `APPLE_TEAM_ID=<Team ID>` in Vercel (Production). It isn't secret. The site then serves
     `/.well-known/apple-app-site-association` (today it returns 404). This is a production change: deploy only with approval.
   - The Release build already carries `applinks:` and `webcredentials:liftrank-roan.vercel.app`
     (`ios/App/App/App.entitlements`). If SBLift moves to its own domain, update the entitlement, `capacitor.config.ts`,
     the Supabase redirect URLs and R2 CORS together.
   - In Supabase → Authentication → URL Configuration nothing changes: links still go to the same site.
4. In Xcode: pick the paid team under Signing, choose **Any iOS Device**, then **Product → Archive** (or
   `npm run archive`), then **Distribute App → App Store Connect → Upload**.
5. In App Store Connect → TestFlight: add yourself as an internal tester. Internal testing needs no review.
6. Before an App Store submission (needs your approval): screenshots, the privacy "nutrition label" (matches
   `PrivacyInfo.xcprivacy`: no tracking), age rating, support URL, and review notes (moderation via report and block;
   account deletion in Settings; a demo account for the reviewer).

Export compliance: `ITSAppUsesNonExemptEncryption = false` (only standard HTTPS).

## Email links (sign-up confirmation and password reset)

Supabase sign-in links use PKCE: the link only finishes in the browser that started it.
- **With Universal Links (paid team):** Mail opens the link in the app, where the sign-up started, and it finishes there.
- **Without them (free team, today):** the link opens in Safari, which can't finish a flow started in the app
  ("link expired"). Two fixes:
  1. Universal Links (above). Recommended.
  2. Change the Supabase email templates to `token_hash` links
     (`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`). These finish in any browser.
     `/auth/confirm` already supports both. This changes production auth settings, so it needs your approval and a check that the website still works.
- **Workaround for testing:** after confirming in Safari, sign in inside the app with email and password.

## Live Activity (workout on the Lock Screen and in the Dynamic Island)

**How it works:**
- **Starting:** when a workout starts (or the workout page opens with one in progress), the page calls `SBLiftLiveActivity.sync`. This is in `src/lib/live-activity.ts`, called from `active-session.tsx`.
- **Updating:** it calls again only when a set is completed (reps entered on every side) or the current exercise changes, not on every keystroke.
- **Ending:** saving or discarding the workout calls `end`.

**What it shows:**
- **Lock Screen:** the SBLift mark, the workout name, elapsed time, the current exercise, "done/total sets", and a blue progress bar.
- **Dynamic Island, compact:** the mark and elapsed time. **Expanded** (long-press): name, time, exercise, sets and the bar. **Minimal:** the mark.

Tapping any of these opens `sblift://training`, the active workout.

**The timer** is drawn by iOS from the session's real start time (`Text(timerInterval:)`). It keeps counting while SBLift is suspended or closed, and the app never sends timer updates.

**Native side:**
- `ios/App/App/SBLiftLiveActivityPlugin.swift`: `sync`, `end`, `reconcile` and `status`. Calls run one at a time.
- `ios/App/Shared/SBLiftWorkoutAttributes.swift`: the data shared by the app and the widget.
- `ios/App/SBLiftWidgets/`: the widget extension (`app.sblift.ios.widgets`, iOS 16.2+) that draws it.
- `Info.plist`: `NSSupportsLiveActivities`.

There is no push and no new permission. iOS asks once, on the Lock Screen, "Allow Live Activities from SBLift?".

**One activity per workout:**
- `sync` ends activities from any other session and any duplicate for the same session, then updates the existing one or requests a new one.
- When the app opens or comes to the foreground, `LiveActivityKeeper` (app shell) checks the server for the active session and ends activities for any other session, for example a workout saved on the website.

**Limitations (what iOS allows):**
- **Updates only while SBLift is open.** Without push updates (deliberately not added), the sets and exercise shown are as of the last time the app was in front. Only the timer keeps moving.
- **Ended elsewhere:** a workout saved or discarded on the website or another phone stays on the Lock Screen until SBLift is next opened.
- **Time limits:** iOS ends a Live Activity after about 8 hours, and removes it from the Lock Screen within 4 hours after that. A workout longer than that keeps working in the app; the activity comes back the next time the workout page opens.
- **Turned off** (Settings → SBLift → Live Activities, or globally): nothing is shown and workouts work as normal.
- **iPhones without a Dynamic Island** show the Lock Screen and the banner only. iOS older than 16.2 shows nothing.
- **Stale cached page:** if the app shows a cached workout page for a session that already ended, it can briefly re-show the activity until the next foreground check or refresh clears it.

## Checking native features

`/dev/native` (dev builds, or `LR_DEV_ROUTES=1`; a 404 in production) has buttons for each haptic, link share and
image share, and says whether the page sees the app. Open it in the app with `sblift://dev/native`.

## Tested (2026-11-24, iPhone 18 Pro Simulator, iOS 27.2, against a local production build of this branch)

Throwaway accounts only (`iosa_*`, removed afterwards); real Cloudflare R2 for the recording.

| Area | Result |
|---|---|
| Build | `build:sim` and `build:device` (unsigned) succeed; no Swift warnings from the app's own code |
| Launch | Launch screen → sign-in with no blank or white frame; offline page when the server is down; recovers by itself when it's back |
| Sign-in, persistence | Sign in; still signed in after force-quit and relaunch; sign out lands on Sign in |
| Onboarding | Username, gym skip, first lift (private), friends step |
| Workout | Pick Full Body, start, log sets, + Set, End → "Full Body saved · 2 sets"; Sessions, exercise history and Progress show it |
| Backgrounding | 45 s in the background (past iOS's suspension) → resumes exactly where it was; force-quit mid-workout → session restored from the server (the last keystroke typed under a second before the kill can be lost, as in Safari) |
| Recordings | Library picker (private access, no permission prompt) → upload to R2 → verified (exact byte size) → inline playback → delete → storage back to 0 KB |
| Share | Invite link and "Share SBLift" open the iOS share sheet; image share (`SBLiftNative.shareFile`) offers Save Image; cancelling reports "cancelled" |
| Haptics | Bridge calls reach the Haptics plugin (tap, success, error); felt only on a device |
| Navigation | Edge-swipe back; `sblift://progress`, `sblift://settings` open in the app; links to other sites open in Safari |
| Account deletion | Settings → Delete account removes the profile and the auth user |

Not testable in the Simulator: the camera (no camera), felt haptics, Universal Links (need a paid team), Mail
links, upload cancel on a slow connection (the test clip uploads in under a second; the web suite covers cancel).
Seen once in the Simulator: the first tap after a cold launch sometimes doesn't focus a field. Recheck on a device.

### Live Activity, tested 2026-11-29 (iPhone 18 Pro Simulator, iOS 27.2, local build of this branch, throwaway account, since removed)

| Scenario | Result |
|---|---|
| Start a workout | One activity is created; iOS asks "Allow Live Activities from SBLift?" once |
| Dynamic Island | Compact (mark and timer), expanded (Upper · 0:26 · Incline Smith Press · 0/24 sets), minimal |
| Lock Screen | Name, timer, exercise, sets, progress bar; navy, white and blue |
| Timer | Keeps counting in the background and with the app force-quit |
| Complete sets | 2 sets done → "Lat Pulldown · 2/24 sets", bar advances; one update per completed set |
| Tap the activity | Opens SBLift on the active workout |
| Force-quit, then relaunch | The same activity (same id) is updated; no duplicate |
| Save (End) | Activity removed |
| Discard | Activity removed |
| Discarded elsewhere (deleted on the server while the activity showed) | Still shown until SBLift opened, then removed by the foreground check |
| Live Activities off in Settings | No activity, no error, workout normal |

Needs a physical iPhone: how the activity looks on a real Lock Screen and in Always-On, behaviour after hours in
the background and at the 8-hour limit, low-power mode, and iPhones without a Dynamic Island.

## Limitations

- **Online only:** like the website, the app needs a connection. A workout in progress is kept on the phone
  (local draft and server autosave) and is still there after a restart or when the connection returns.
- **Uploads stop about 30 s after leaving the app.** WKWebView suspends in the background. The upload tray shows the
  failed upload with **Retry** when you return. True background upload needs a native path (proposal below).
- **Separate sign-in from Safari:** the app has its own cookie store.
- **Google sign-in** (off today): Google blocks sign-in in embedded web views. It would need
  `ASWebAuthenticationSession`, and then Sign in with Apple too.
- **Payments:** selling Pro storage inside the iOS app falls under Apple's in-app purchase rules. Decide before adding Pro.
- **App Store guideline 4.2** (minimum functionality): the native camera, share and haptics, offline handling, and the
  proposals below make the case. A plain wrapper risks rejection.

### Proposal: background uploads

1. A small native plugin (`SBLiftUploads`) offers **Choose video** and **Record video** with `PHPickerViewController`
   and `UIImagePickerController`, so the file is on disk natively (not in the web view's memory).
2. The web page asks the server for the presigned PUT exactly as today (`beginRecordingUpload`) and passes the URL and
   headers to the plugin.
3. The plugin uploads with a **background `URLSession`** (`URLSessionConfiguration.background`), which iOS continues
   after the app is suspended or even closed. It reports progress back to the page while the app is open and keeps a
   small record of uploads in progress.
4. When the app next opens (or on `application(_:handleEventsForBackgroundURLSession:)`), the page calls
   `finishRecordingUpload(id)`, as it does today. The server checks the stored object, so nothing changes server-side
   or in R2 permissions.
5. Cancel: the plugin cancels the task, and the page calls `cancelRecordingUpload` (unchanged).

Effort: about 2–3 days plus device testing. The website keeps its current uploader for browsers.

## Files

| File | Purpose |
|---|---|
| `ios-app/capacitor.config.ts` | App ID, the site URL (`SBLIFT_URL` override), navigation allow-list, splash and status bar |
| `ios-app/web-src/` → `www/` | Offline page and the web root, templated with the site URL by `scripts/prepare-web.mjs` |
| `ios/App/App/SceneDelegate.swift` | Web view setup (swipe navigation, dark background, launch cover) and link routing |
| `ios/App/App/AppDelegate.swift` | Background grace period; link forwarding |
| `ios/App/App/SBLiftNativePlugin.swift` | `shareFile`: share an image the page made |
| `ios/App/App/SBLiftLiveActivityPlugin.swift` | Live Activity: `sync`, `end`, `reconcile`, `status` |
| `ios/App/Shared/SBLiftWorkoutAttributes.swift` | Live Activity data, shared by the app and the widget |
| `ios/App/SBLiftWidgets/` | Widget extension: Lock Screen and Dynamic Island views |
| `src/lib/live-activity.ts` (website) | Progress calculation and Live Activity bridge (does nothing in browsers) |
| `ios/App/App/Info.plist` | Permission text, portrait, dark, `sblift` URL scheme, encryption flag |
| `ios/App/App/App.entitlements` | Associated Domains (Release only) |
| `ios/App/App/PrivacyInfo.xcprivacy` | Privacy manifest |
| `src/lib/native.ts` (website) | Haptics and share helpers that do nothing in browsers |
| `src/app/.well-known/apple-app-site-association/route.ts` (website) | Universal Links file; 404 until `APPLE_TEAM_ID` is set |
