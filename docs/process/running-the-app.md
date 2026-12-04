# Running the app

> Living document. Last review: 2026-10-28. Issues #39, #257.

This guide is for the owner. It shows every way to run Tavlaki without paid Apple or Google accounts. Follow the parts in order the first time.

## Before you start

**Why not Expo Go?** Tavlaki uses native modules (Skia, Unistyles with Nitro, MMKV, Reanimated). Expo Go cannot load them. You need a **development build**: your own copy of the app with these modules built in. It also has the Expo dev menu.

**When to rebuild.** You build the native app once. After that you only change JavaScript, and Metro (the dev server) sends the new code to the app in seconds. Rebuild only when:

- a package with native code is added or updated (the PR says so),
- `apps/mobile/app.json`, `app.config.ts` or a config plugin changes,
- we move to a new Expo SDK.

**Native folders are generated.** We use **CNG** (Continuous Native Generation). The `ios/` and `android/` folders in `apps/mobile` are made from `app.json` and `app.config.ts`. Git ignores them. Never edit them by hand. To reset them, run `npx expo prebuild --clean`.

**App variants.** One phone can hold three Tavlaki apps side by side:

| Variant | App name | App id | Used by |
| --- | --- | --- | --- |
| `development` (default) | Tavlaki Dev | `com.tavlaki.dev` | `npx expo run:*`, EAS `development*` profiles |
| `preview` | Tavlaki Preview | `com.tavlaki.preview` | EAS `preview` profile |
| `production` | Tavlaki | `com.tavlaki` | EAS `production` profile (store, later) |

The `APP_VARIANT` env var picks the variant (see `apps/mobile/app.config.ts`). Local builds use `development`. **Why:** a free Apple ID reserves every bundle id it signs. A reserved `com.tavlaki` could block the paid Apple account at launch. So we only sign `com.tavlaki` once the paid account exists.

### Which server the app uses

Online games talk to a Convex deployment (#257). The variant picks it:

| Variant | Convex deployment | URL |
| --- | --- | --- |
| `development` | dev | `https://exciting-reindeer-792.eu-west-1.convex.cloud` |
| `preview` | dev | `https://exciting-reindeer-792.eu-west-1.convex.cloud` |
| `production` | prod | `https://superb-dog-503.eu-west-1.convex.cloud` |

Sign-in (Better Auth, #266) uses the same deployment's **site URL**: the same name with `.convex.site` in place of `.convex.cloud` (for example `https://exciting-reindeer-792.eu-west-1.convex.site` for dev).

**How it works.** `apps/mobile/app.config.ts` puts the URL in `extra.convexUrl` and the site URL in `extra.convexSiteUrl`. The app reads them in one place: `apps/mobile/src/convexUrl.ts` (`convexServer()`, used by `services.ts`). Without both URLs, online play is off (`auth` and `games` in `services.ts` are `undefined`). Expo evaluates `app.config.ts` both for `npx expo start` (Metro sends the config to the dev build) and for EAS builds (the config is built into the app). So one table covers local runs and cloud builds, and `eas.json` needs no URL: its profiles only set `APP_VARIANT`. The URLs are public, so they may be in the repo. The deploy keys are not (see [online game service](../architecture/online-game-service.md#deploy)).

**Use your own deployment.** Set `EXPO_PUBLIC_CONVEX_URL`. It wins over the variant. Then restart Metro:

```bash
# for one run
EXPO_PUBLIC_CONVEX_URL=https://your-name-123.eu-west-1.convex.cloud npx expo start

# or keep it in apps/mobile/.env.local (git ignores it)
echo 'EXPO_PUBLIC_CONVEX_URL=https://your-name-123.eu-west-1.convex.cloud' > .env.local
```

The site URL follows: `https://your-name-123.eu-west-1.convex.site`. Set `EXPO_PUBLIC_CONVEX_SITE_URL` only when it is somewhere else, for example a custom domain.

For a local Convex backend, an `http://` URL works too. A local backend has no `.convex.cloud` name, so also set its site URL, or online play stays off:

```bash
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 EXPO_PUBLIC_CONVEX_SITE_URL=http://127.0.0.1:3211 npx expo start
```

To try prod from a dev build, set `EXPO_PUBLIC_CONVEX_URL` to the prod URL. An EAS build reads both variables from the EAS environment variables, if you set them there. Never leave them in `.env.local` when you run `eas build`: EAS never sees that file, so the fingerprint differs and the build fails (see [Common errors](#6-common-errors-and-fixes)). Check the result with `npx expo config --type public` (look at `extra.convexUrl` and `extra.convexSiteUrl`).

**Updates (`eas update`) carry the URL too.** The URL is fixed when the bundle is built. Run `eas update` with the same `APP_VARIANT` as the build it targets (for example `APP_VARIANT=production eas update --channel production`). Without `APP_VARIANT`, the bundle gets the dev URL, and a store build that loads it talks to dev. A stray `EXPO_PUBLIC_CONVEX_URL` or `EXPO_PUBLIC_CONVEX_SITE_URL` in your shell or `.env.local` also goes into the bundle, so clear it first.

**Setup once** (all parts):

1. Install Node 22 and pnpm (see the README).
2. In the repo root, run `pnpm install`.
3. Run every app command below from `apps/mobile`:

   ```bash
   cd apps/mobile
   ```

## 1. iOS simulator on the Mac

Needs: a Mac with **Xcode 26.4 or newer** (Expo SDK 58 needs it). No Apple account.

**Set up Xcode once:**

1. Install **Xcode** from the Mac App Store. Open it once and accept the license.
2. Xcode > **Settings** > **Locations**: pick the newest **Command Line Tools**.
3. Xcode > **Settings** > **Components**: under **iOS**, click **Get** to install a simulator.

**Run the app:**

```bash
npx expo run:ios
```

The first run builds all native code. It takes 10–20 minutes. Later runs are much faster. When it is done, the simulator opens Tavlaki Dev, and Metro keeps running in the terminal.

**Next days:** the app stays installed on the simulator. Just start Metro and press `i`:

```bash
npx expo start
```

## 2. Your iPhone with a free Apple ID

Needs: the Mac with Xcode (part 1), your iPhone, a USB cable, your normal Apple ID. No paid account.

**Set up once:**

1. Xcode > **Settings** > **Accounts** > **+** > **Apple ID**. Sign in. Xcode makes a free **Personal Team** for you.
2. Plug in the iPhone. Unlock it and tap **Trust**.
3. Turn on **Developer Mode** on the iPhone: **Settings** > **Privacy & Security** > **Developer Mode** > on. The phone restarts. Tap **Turn On** after the restart.

**Build and install:**

```bash
npx expo run:ios --device
```

Pick your iPhone from the list. If Expo asks for a team, pick your **Personal Team**.

If the build fails with a signing error:

1. Open `apps/mobile/ios/TavlakiDev.xcworkspace` in Xcode.
2. Click the **TavlakiDev** project, then the **TavlakiDev** target, then **Signing & Capabilities**.
3. Tick **Automatically manage signing**. Set **Team** to "_Your Name_ (Personal Team)". Keep the bundle id `com.tavlaki.dev`.
4. Run `npx expo run:ios --device` again.

**First launch:** iOS says "Untrusted Developer". On the iPhone go to **Settings** > **General** > **VPN & Device Management**, tap your Apple ID, then **Trust**.

**Use it:** the iPhone and the Mac must be on the **same Wi-Fi**. Start Metro with `npx expo start`, then open Tavlaki Dev on the phone. Allow **Local Network** access when iOS asks.

**Limits of a free Apple ID:**

- The app stops opening after **7 days**. Plug in the phone and run `npx expo run:ios --device` again. Your data stays.
- Up to 3 of your own apps on the phone, and up to 10 new app ids per week.
- No push notifications, Sign in with Apple or Universal Links. These need the paid account (v1.0).
- Friends cannot install it. Testers need TestFlight, which needs the paid account.

## 3. Android emulator (Mac or Windows)

Needs: **Android Studio**. No Google account. You have no Android phone, so we use the emulator.

**Set up once:**

1. Install **Android Studio** and open it. Let the setup wizard install the Android SDK.
2. Android Studio > **Device Manager** > **Create device**. Pick a recent Pixel and the newest system image.
3. Set the env vars Expo needs.

   Mac (add to `~/.zshrc`, then open a new terminal):

   ```bash
   export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools"
   ```

   Windows: in **System Properties** > **Environment Variables**, set `JAVA_HOME` to `C:\Program Files\Android\Android Studio\jbr` and `ANDROID_HOME` to `%LOCALAPPDATA%\Android\Sdk`. Add `%ANDROID_HOME%\platform-tools` to `Path`.

**Run the app:** start the emulator from **Device Manager** (the play button), then:

```bash
npx expo run:android
```

The first run takes 10–20 minutes. Next days: start the emulator, run `npx expo start` and press `a`.

## 4. Cloud builds with EAS (optional)

EAS builds the app on Expo's servers. Use it when you do not want to wait for a local build, or when you want an Android APK file. Do not use it for every change: the free plan is small.

**EAS Free plan:** 15 Android and 15 iOS builds per month, a slow queue, and a 45-minute limit per build. The limit resets each month. There is no surprise bill.

### Link the project once

**Done (2026-10-28, #323).** The project is `@oss_gr-org/tavlaki` (id `ab412a0d-e0c2-4f38-878d-57249f4db757`). `apps/mobile/app.json` holds `owner`, `extra.eas.projectId` and `updates.url`. The id is public config, not a secret. You only need `eas login` on a new computer.

How it was done, for a new project:

```bash
npm install --global eas-cli
eas login              # your Expo account
cd apps/mobile
eas init               # links the project, writes extra.eas.projectId to app.json
eas update:configure   # see the note below
cd ../.. && pnpm format   # EAS CLI writes app.json in its own style
```

`eas update:configure` cannot write to a dynamic config (`app.config.ts`) and fails. It prints the `updates.url` to add: put it in `app.json` by hand. Do **not** run `eas update` yet.

### Build profiles (`apps/mobile/eas.json`)

| Profile | What you get | Needs | Use it for |
| --- | --- | --- | --- |
| `development-simulator` | iOS dev build for the **simulator** | Expo account only | Dev build for the Mac without building in Xcode |
| `development` | Dev build for **devices**. Android: APK. iOS: ad hoc build. | Android: Expo account only. iOS: **paid Apple account** (set up 2026-10-28) | Android emulator or phones, your iPhone |
| `preview` | Release build. Android: **APK** you can install directly. iOS: **simulator** build. | Expo account only | Trying the real app without Metro |
| `production` | Store builds (Android AAB, iOS App Store and TestFlight) | iOS: **paid Apple account** (set up). Android: **Google Play account** (v1.0) | iOS: the TestFlight beta (#334). Android: later |

**Commands:**

```bash
# iOS simulator dev build. Installs on the simulator when done.
eas build --platform ios --profile development-simulator
eas build:run --platform ios --latest

# Android APK (release). Open the link on an Android phone or the emulator.
eas build --platform android --profile preview
```

The first Android build asks to make a **keystore** (the signing key). Say **yes**. EAS keeps it safe for you. It needs no Google account.

**Run `pnpm install` before `eas build`.** EAS makes the fingerprint (the runtime version, see [EAS Update](#eas-update-over-the-air-updates-for-later)) on your computer and again on the build server. When the two differ, the build fails. Old packages in your `node_modules` make them differ, and so does a value in `apps/mobile/.env.local` that changes the app config, because git ignores that file and EAS never gets it.

**Sentry uploads run in every preview and production build** (#338): the build sends its source maps and debug files to Sentry with the `SENTRY_AUTH_TOKEN` EAS variable, so crash reports point to our source. Debug builds never upload. If a build fails at the Sentry upload step, see step 4 of the [crash-sentry README](../../packages/adapters/crash-sentry/README.md#owner-setup-one-time).

**Send an iOS build to TestFlight** (#334):

```bash
cd apps/mobile
eas build --profile production --platform ios --auto-submit
```

`--auto-submit` sends the build to App Store Connect when it finishes, with the `production` submit profile. To submit a build made earlier, run `eas submit --platform ios --id <build id>` (or `--latest`, which takes the newest iOS build of any profile).

`eas submit` reads `app.config.ts` without the build profile's env, so it sees the development variant (`com.tavlaki.dev`). So `submit.production.ios` in `eas.json` names the store app itself: `bundleIdentifier` `com.tavlaki`, `appName` "Tavlaki" and `ascAppId` `6828172932` (the app's Apple ID in App Store Connect → App Information; not a secret, #344). Without `ascAppId` a submit with no questions (auto-submit, the Expo MCP) stops with "Set ascAppId in the submit profile". `apps/mobile/src/easSubmit.test.ts` checks them against the production variant. A submit for another variant needs its own submit profile, and Android needs `submit.production.android.applicationId` once the Play account exists.

**Manual GitHub workflow.** The **EAS build** workflow (`.github/workflows/eas-build.yml`) starts a cloud build from the Actions tab. It only runs when you click **Run workflow**. It needs a repo secret `EXPO_TOKEN`: make a token on expo.dev > **Account settings** > **Access tokens**, then add it in GitHub > **Settings** > **Secrets and variables** > **Actions**. The run does not wait for the build, so it uses about 2 GitHub minutes.

**iOS store build on GitHub.** The **iOS store build** workflow (`.github/workflows/ios-store-build.yml`, #633) builds the `production` iOS app on a GitHub Mac runner (`eas build --local`) and sends it to App Store Connect. It uses no EAS cloud build, so use it when the month's EAS builds are used up. Start it from the Actions tab with **Run workflow**, on `main` only. It needs the same `EXPO_TOKEN` secret; EAS gives the signing files and the App Store Connect key through it. The build takes a new build number from EAS, like a cloud build.

The upload goes straight to Apple with `xcrun altool` and an App Store Connect API key (#766): the `ASC_API_KEY_P8` repo secret (the `.p8` file, set with `gh secret set ASC_API_KEY_P8 < AuthKey_<id>.p8`) and the `ASC_API_KEY_ID` and `ASC_API_ISSUER_ID` repo variables. That takes seconds. Without them the workflow uses `eas submit`, which waits in Expo's submit queue (once over 30 minutes). The run also keeps the `.ipa` as an artifact for 14 days (the repo is public, so anyone signed in to GitHub can download it; it holds nothing secret): if the upload fails, download it and run `xcrun altool --upload-app --type ios --file tavlaki.ipa --apiKey <key id> --apiIssuer <issuer id>` on a Mac with the key in `~/.appstoreconnect/private_keys/`. No new build is needed.

The Sentry token is a secret EAS variable, and a local build cannot read one. Add a `SENTRY_AUTH_TOKEN` repo secret to get the Sentry upload. Without it the workflow skips the upload (`SENTRY_DISABLE_AUTO_UPLOAD`), and crash reports of that build do not point to our source.

### Run in a browser (#669)

The app builds for the web from the same code. The web version is not public yet, and it has no sound fix, online play or web layouts so far: see [the web plan](../architecture/web-app.md), phase 1.

```bash
pnpm --filter @tavli/mobile web          # dev server, opens http://localhost:8081
pnpm --filter @tavli/mobile web:export   # a static site in apps/mobile/web-dist
```

Both scripts first copy `canvaskit.wasm` (Skia for the web, 8 MB) into `apps/mobile/public/`. Git ignores that file and `web-dist/`. The web entry is `apps/mobile/index.web.ts`: it loads CanvasKit, then starts Expo Router. To look at an export, serve `web-dist` with any static server that answers unknown paths with `index.html`.

`pnpm --filter @tavli/mobile web:smoke` plays the export in Chromium (`tools/web-smoke.mjs`, #677): the welcome flow, Home, a game vs the bot and the main routes. It fails on a page error, a console error, more than 12 Skia canvases on a screen, a dropped WebGL context, or a sound outside the one `AudioContext`. CI runs it in the `web` job. Once per machine: `pnpm --filter @tavli/mobile exec playwright install chromium`.

### Web preview

The **Web preview** workflow (`.github/workflows/web-preview.yml`, #637) builds the web version from a branch and puts it on the dev site, the Cloudflare Worker `tavlaki-play-dev` (`apps/mobile/web/wrangler.jsonc`). Use it to test the web version on a real phone and in Safari. The web version is a plan, not a product yet: see [the web plan](../architecture/web-app.md).

Start it from the Actions tab with **Run workflow** on `main`, and type the branch to build (default `spike/web-phase0`). The run prints the site address (`https://tavlaki-play-dev.<your-subdomain>.workers.dev`). Search engines are told not to list the site.

Setup once (owner):

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token** → the template **Edit Cloudflare Workers**. Copy the token.
2. Copy the **Account ID** (Cloudflare dashboard → **Workers & Pages**, on the right).
3. GitHub → **Settings → Environments → development** → add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

The build job runs the branch's code with no secrets. The deploy job has the token and runs only `wrangler` from `main`. Online play does not work on the dev site yet: the dev server does not allow calls from it (phase 3 of the plan).

**Safari check.** The **Safari check** workflow (`.github/workflows/safari-check.yml`, #640) opens a web address in real Safari on a GitHub Mac runner, plays a few turns against the bot and prints the frame numbers of the spike's frame meter. It runs the script `apps/mobile/tools/web-spike/safari.mjs` from the branch you name. It has no secrets. Use it to measure Safari without a Mac at hand. A runner's graphics are virtual, so compare runs with each other; do not read the numbers as a real phone's.

### Versions and build numbers

- **`version`** in `app.json` (now `1.0.0`) is the version people see in the store. We change it by hand for each store release.
- **Build numbers** (iOS `buildNumber`, Android `versionCode`) live on EAS (`appVersionSource: "remote"`). The `production` profile has `autoIncrement`, so each store build gets a new number. Stores reject a repeated number. Do not set build numbers in `app.json`.
- Local builds (`expo run:*`) use build number 1. That is fine for testing.

### Update needed (#390)

When a server change breaks older builds, tell those builds to update. A build that is too old shows one screen, "Update needed", with an **Update** button that opens TestFlight (iOS) or Google Play (Android). There is no way past it. The app asks only when the player uses online play, so offline players are never asked. Details: [Online game service → Update needed](../architecture/online-game-service.md#update-needed).

Set these on the **prod** deployment (Convex dashboard → `superb-dog-503` → **Settings** → **Environment Variables**, or `pnpm exec convex env set <name> <value> --prod` in `apps/server`). Leave the dev deployment alone: local builds have build number 1 and use dev.

1. **Once:** deploy the server to prod after #390 is merged ([Deploy to prod](../architecture/online-game-service.md#deploy-to-prod)). Builds from before #390 never ask, so they cannot be blocked.
2. Make the new build and wait until it is in TestFlight (or on Google Play). Note its build number (EAS → the build → **Build number**, or App Store Connect → TestFlight).
3. Set the lowest build that works. For example, when build 13 is in TestFlight: `MIN_APP_BUILD_IOS` = `13`. For Android: `MIN_APP_BUILD_ANDROID` = the `versionCode`. Builds 12 and lower show the screen. A player in the middle of an online game sees it when they leave the game.
4. **Breaking change:** also set `FORCE_APP_UPDATE` = `true`. Then older builds show the screen at once, also in the middle of a game. Delete it (or set `false`) when the players have updated.
5. **Optional:** `APP_UPDATE_URL_IOS` / `APP_UPDATE_URL_ANDROID` = where Update goes, for example the TestFlight public link (`https://testflight.apple.com/join/…`) or the App Store page once the app is there. Without them, iOS opens the TestFlight app and Android opens Google Play.

Changes take effect with no deploy: the app asks again when it opens online play or comes back to the front. To undo, delete `MIN_APP_BUILD_*`. A value that is not a whole number above 0 blocks nothing, so a typo never locks players out.

### Sign in with Apple (#396)

Set up on the Apple Developer account on 2026-11-09 for the accounts work (ADR-0008). The server code that uses it is #397. Google sign-in comes later (#410).

| What | Value | Where it is set |
|------|-------|-----------------|
| Team ID | `P36P357F6Z` | Apple Developer → Membership |
| App IDs with Sign in with Apple | `com.tavlaki` (primary), `com.tavlaki.dev` and `com.tavlaki.preview` (grouped with `com.tavlaki`) | Certificates, Identifiers & Profiles → Identifiers |
| Services ID (Apple on Android, the web flow) | `com.tavlaki.signin` | Identifiers → Services IDs |
| Services ID domains | `exciting-reindeer-792.eu-west-1.convex.site`, `superb-dog-503.eu-west-1.convex.site` | the Services ID → Sign in with Apple → Configure |
| Services ID return URLs | `https://<each domain>/api/auth/callback/apple` | the same place |
| Key ID | `C9CDT93C8A` | Keys |

These values are public. The key itself (the `.p8` file) is a secret: it lives only in the owner's password manager and in the Convex env. Never put it in the repo, an issue or a chat.

The Convex env vars, on **both** deployments (dev `exciting-reindeer-792` and prod `superb-dog-503`, Convex dashboard → **Settings** → **Environment Variables**):

- `APPLE_TEAM_ID` = the Team ID
- `APPLE_KEY_ID` = the Key ID
- `APPLE_SERVICES_ID` = `com.tavlaki.signin`
- `APPLE_PRIVATE_KEY` = the whole `.p8` text, with the `BEGIN PRIVATE KEY` and `END PRIVATE KEY` lines

What the server reads: `APPLE_SERVICES_ID` turns Apple sign-in on (#397): with it set, the server takes Apple id tokens for the three bundle ids and the Services ID; with it empty, Apple sign-in is off, and the app says "Sign in with Apple is not ready" (`KEY_OFF`, #462). Set it on **both** deployments (dev and prod) before testers try Apple: the iPhone sheet needs only the bundle ids, but the server turns Apple on with this value. `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` sign the server's calls to Apple (#398): trading the app's code for a refresh token, and revoking it on account delete. Without them the server keeps no token. The web flow on Android uses them too (#401). A key pasted with `\n` for its line breaks works too.

Apple's server-to-server notices (#398): in **Identifiers**, open `com.tavlaki` → **Sign in with Apple** → **Configure**, and set the **Server-to-Server Notification Endpoint** to `https://superb-dog-503.eu-west-1.convex.site/apple/notifications` (the prod site URL). Apple sends one URL per App ID group, so the dev deployment gets no notices. When a person stops using Sign in with Apple for the app, or deletes their Apple account, the server drops that key, and with it the account when it was the last key.

Apple lets you download a key only once. If it is lost or leaks: make a new key in **Keys** with Sign in with Apple on, set `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` on both deployments, then revoke the old key.

### Email code (#399)

The server mails sign-in codes through [AhaSend](https://ahasend.com) (AhaSend B.V., Amsterdam; data stays in the EU; free plan: 1,000 mails a month, no card). The owner does these steps once; never put a key in the repo, an issue or a chat.

Our mail setup (done 2026-11-09): `tavlaki.com` and `oss.house` use Cloudflare DNS, and Proton Mail holds their mailboxes (`support@` and `privacy@tavlaki.com`). `support@` is the one contact address in the app's legal pages and the store listings; `privacy@` stays open, so mail from old pages still arrives. AhaSend sends only from the subdomain `mail.tavlaki.com`, so the codes never touch Proton's records or the reputation of our own mail.

1. Sign up at AhaSend and accept the data processing agreement (<https://ahasend.com/dpa>). AhaSend refuses free addresses such as Gmail; the account uses an `oss.house` address.
2. Add the sending domain `mail.tavlaki.com` (a subdomain, as AhaSend advises). In Cloudflare (`tavlaki.com` → DNS), add the records AhaSend shows; the Name field takes only the part before `.tavlaki.com`:
   - TXT `mail`: `v=spf1 include:spf.ahasend.com ~all` (its own SPF record: the one on `tavlaki.com` stays Proton's);
   - CNAME `ahasend._domainkey.mail` and `ahasend2._domainkey.mail` (the two DKIM keys);
   - CNAME `psrp.mail` → `rp.ahasend.com` (Return-Path, for bounces).

   Set every CNAME to **DNS only** (grey cloud). The DMARC record of `tavlaki.com` (`p=quarantine`) also covers the subdomain. Leave out the optional tracking CNAME (`t.mail`; the app turns tracking off and the privacy policy says so) and the optional MX (no one needs replies to a code, and replies should not wait on AhaSend's servers). Wait until AhaSend shows the domain as verified.
3. Make an API key that may only send for that domain (`messages:send:mail.tavlaki.com`).
4. Set the Convex env vars on **both** deployments (dashboard → **Settings** → **Environment Variables**):
   - `AHASEND_API_KEY` = the key (`aha-sk-…`)
   - `AHASEND_ACCOUNT_ID` = the account id from AhaSend's dashboard
   - `MAIL_FROM` = `login@mail.tavlaki.com` (it must be on the verified domain; it needs no mailbox)
   - optional: `MAIL_FROM_NAME` (default `Tavlaki`), `EMAIL_CODES_PER_DAY` (default 30), and `AHASEND_SANDBOX` = `true` on dev to test without delivering mail. Both deployments share the plan's 1,000 mails a month.

With any of the first three missing, email codes are off: `/key/email-code` answers `503 EMAIL_OFF`. Watch the monthly count in AhaSend's dashboard; raise `EMAIL_CODES_PER_DAY` only when the plan allows it (at most 1,000).

If new players say that email sign-in answers "try again later" all day, the day cap of new addresses may be full: a script can fill it, since the server has no client address it can trust. Players who have an email key still get codes. Check the sends in AhaSend's dashboard. A flood ends by itself after a day; to let new players in sooner, raise `EMAIL_CODES_PER_DAY` for a while (it costs mail from the plan).

### Universal links (#332)

The share link `https://tavlaki.com/i/<code>` opens the invite in the app on an iPhone. Only **production** builds (TestFlight, the App Store) do this: `app.config.ts` (`withLinkDomains`) keeps `ios.associatedDomains` only for `APP_VARIANT=production`, and the site's association file names only `P36P357F6Z.com.tavlaki`. EAS turns on the Associated Domains capability of `com.tavlaki` by itself on the next build. The entitlement is native, so it changes the fingerprint: it needs a new build, not an EAS Update. iOS fetches the site file (through Apple's CDN) when the app is installed or updated, so publish the site first (the owner's steps: [Legal pages → Invite links](../legal/README.md#invite-links-332)).

**Check the site** (from any computer):

```bash
curl -sI https://tavlaki.com/.well-known/apple-app-site-association
```

It must answer `200` with `content-type: application/json`, and no `301`/`302` (iOS follows no redirect). Apple's CDN copy, which phones read, can lag a few hours behind:

```bash
curl -s https://app-site-association.cdn-apple.com/a/v1/tavlaki.com
```

`https://tavlaki.com/i/ABCD2345` in a browser must show the fallback page ("Get Tavlaki"), with the address unchanged.

**Check the app** (a TestFlight build on an iPhone):

1. Make an invite in the app, or use any code: an unknown one shows "Invite not found", which also proves the link opened the app.
2. Send the link to yourself in Messages or Notes, and tap it there. The app opens the invite. On first launch it shows language, consent and the board step first.
3. Typing or pasting the link in Safari's address bar opens the site, not the app: iOS opens universal links only on a tap.
4. If the link opens Safari: touch and hold it and pick **Open in "Tavlaki"** (iOS remembers a choice of Safari for the domain). With Developer Mode on, **Settings → Developer → Universal Links → Diagnostics** says whether the phone trusts the link for the app.

**Check the route without a production build:** the dev build on the simulator opens the same path with the app scheme: `xcrun simctl openurl booted "tavlaki://i/ABCD2345"` (Expo Router makes it `/i/ABCD2345`, and `app/i/[code].tsx` sends it to `/invite/ABCD2345`).

### EAS Update (over-the-air updates), for later

- Builds from each profile listen on the **channel** with the same name: `development`, `preview`, `production`.
- `runtimeVersion` uses the **`fingerprint`** policy. EAS makes a hash of everything native. An update only reaches builds with the same native code, so a JS update can never crash a build that misses a native module.
- The hash also includes the app name and app id, so each variant has its own runtime version. Publish an update with the same `APP_VARIANT` as the builds it is for.
- No updates are published yet. Dev builds get their code from Metro anyway.

## 5. Where things are in the app

| Route | What it is |
| --- | --- |
| `/` | Home: New game, and Continue when a match is saved |
| `/new-game` | New game: vs the bot or pass-and-play, match length |
| `/game/<id>` | The board for a match (opened from New game or Continue) |
| `/rules/<variant>` | How to play (a stub for now) |
| `/settings` | Settings (language, sound, haptics, board options) |
| `/dev/board` | **Dev only.** The board with sample positions. You can flip the board. **Dice → Throw on the board** turns on the dice throw spike (#183, [findings](../design/dice-throw-spike.md)). |
| `/dev/online` | **Dev only.** An online game vs the bot on the in-memory server (#255). Pick a game, a time limit (1 minute, 5 minutes, or 24 hours by default) and a match length, then tap **Start game**. **Make an invite** makes an invite from the bot instead and shows its code and links (#256). The game lives only while the app runs. |
| `/dev/race` | **Dev only.** Starts a vs-bot Portes match (it replaces the saved one) and lets the bot play both sides until the game is a race with you to roll, then opens the board: **Fast forward** shows next to Roll. The Maestro flows use it. |
| `/dev/board3d` | **Dev only.** The 3D board try-out ([findings](../design/board-3d-engine.md)): Carved Walnut in three.js with live shadows. Drag any checker; switch the view (Top, Tilted, Seated) and make the sun go round. Phones only. |
| `/invite/<code>` | An invite to an online game (#256). It shows the game, the length and the time limit, with Accept and Decline. Opened by the link `tavlaki://invite/<code>`. |
| `/_sitemap` | Expo Router's list of all routes. Tap one to open it. |

Dev routes only work in development builds. Release builds (the `preview` profile) send them back home.

**How to open a route:**

- iOS simulator: `xcrun simctl openurl booted "tavlaki://dev/board"`
- iPhone: type `tavlaki://dev/board` in Safari's address bar.
- Android emulator: `adb shell am start -a android.intent.action.VIEW -d "tavlaki://dev/board"`

To try the online screen: open `tavlaki://dev/online` (or pick `dev/online` in `/_sitemap`). The bot plays its turns on its own, and a turn timer that runs out ends that game, as on the real server.

To try Fast forward: open `tavlaki://dev/race` and tap **Yes, fast forward** on the race card (or **No**, then **Fast forward** next to Roll).

**Maestro (end-to-end).** The flows live in `apps/mobile/.maestro/` (how to run them: its `README.md`). They need the dev build on the iOS simulator and Metro running, because they open `tavlaki://dev/race`. Run them from `apps/mobile`: `maestro test .maestro/fast-forward.yaml .maestro/fast-forward-stop.yaml`.

To try an invite link (#256):

1. Open `tavlaki://dev/online`, pick the game, and tap **Make an invite**. The screen shows the code, for example `ABCD2345`.
2. Open the link: tap **Open the invite**, or on the iOS simulator run `xcrun simctl openurl booted "tavlaki://invite/ABCD2345"` (Android: `adb shell am start -a android.intent.action.VIEW -d "tavlaki://invite/ABCD2345"`).
3. Tap **Accept**. The board opens, and the bot plays White.

The invite lives on the in-memory server, so it works only while the app runs. A link that opens the app on first launch shows language and consent first, then the invite. The `https://tavlaki.com/i/<code>` share link opens the app only in a production build on an iPhone (see [Universal links](#universal-links-332)); `tavlaki://i/<code>` takes the same route in a dev build. Android App Links come later.

**Dev menu:** press `m` in the Metro terminal, shake the phone, or press `Cmd+D` (iOS simulator) / `Cmd+M` or `Ctrl+M` (Android emulator). It has reload and the performance monitor.

## 6. Common errors and fixes

| You see | Fix |
| --- | --- |
| Pressing `i` or `a` opens **Expo Go**, or "No development build installed" | Build and install the dev build first: `npx expo run:ios` or `npx expo run:android`. |
| Red screen: a native module is missing (for example `NitroModules`, `RNSkia`, `MMKV`, `Worklets`, `ExpoSecureStore`) | The native app is older than the code. Rebuild: `npx expo run:ios` / `npx expo run:android`. |
| Strange errors after pulling new code | Run `pnpm install` in the repo root, then `npx expo start --clear`. |
| EAS build fails in "Configure expo-updates": "Runtime version calculated on local machine not equal to runtime version calculated during build" | Your computer and EAS made different fingerprints. The build log shows the difference ("Difference between local and EAS fingerprints"). Package versions differ: run `pnpm install` in the repo root. `expoConfig` differs: look for a value in `apps/mobile/.env.local` that `app.config.ts` reads, and remove it or make it an EAS variable. Then build again. |
| App Store Connect: "90055: This bundle is invalid. The bundle identifier cannot be changed from the current value, 'com.tavlaki.dev'" | The submit went to the dev app in App Store Connect, because `eas submit` saw the development variant. Submit with the `production` submit profile, which names `com.tavlaki` (see [Send an iOS build to TestFlight](#build-profiles-appsmobileeasjson)). The build itself is fine: no new build is needed. You may remove the stray "Tavlaki Dev" app in App Store Connect (the app → App Information → Remove App). |
| Scanning the QR code of `expo start` opens the **Tavlaki** (production or preview) app, not the dev app, or does nothing | Old preview and production builds also registered the dev client's link (`exp+tavlaki`), so iOS may open them. New preview and production builds do not (`withDevClientScheme` in `app.config.ts`); the old ones on your phone still do. Open **Tavlaki Dev** yourself instead: pick your computer under "Development servers", or tap **Enter URL manually** and type the address that Metro prints (`http://<computer ip>:8081`). Or delete the old build from the phone, or install a new one. |
| Native build fails after a native package change | `npx expo prebuild --clean`, then `npx expo run:ios` / `run:android` again. |
| "Xcode must be 26.4 or newer" or iOS SDK errors | Update Xcode in the Mac App Store. Then `npx expo prebuild --clean`. |
| "No simulator available" | Xcode > **Settings** > **Components** > **Get** an iOS simulator. |
| iPhone: "Untrusted Developer" | **Settings** > **General** > **VPN & Device Management** > trust your Apple ID. |
| iPhone app does not open any more | The free 7-day profile ran out. Run `npx expo run:ios --device` again. |
| Xcode: "Signing requires a development team" or "No profiles for 'com.tavlaki.dev'" | Pick your Personal Team in **Signing & Capabilities** (part 2). |
| Xcode: "Failed to register bundle identifier" | Someone else has that id. Tell the PM. Do **not** switch to `com.tavlaki`. |
| iPhone: "Could not connect to development server" | Same Wi-Fi for phone and Mac. Allow Local Network: **Settings** > **Privacy & Security** > **Local Network** > Tavlaki Dev. Or try `npx expo start --tunnel`. |
| "Port 8081 is in use" | Another Metro is running. Close it, or say yes to use another port. |
| Android: "SDK location not found" or `JAVA_HOME is not set` | Set `ANDROID_HOME` and `JAVA_HOME` (part 3) and open a new terminal. |
| Android: "No Android connected device found" | Start the emulator in Android Studio's **Device Manager** first. |
| EAS: "EAS project not configured" | Run `eas init` once (part 4). |
| EAS: iOS `development` build asks for an Apple Developer account | Expected. Use `development-simulator`, or build locally with Xcode (part 2). |
| EAS: build limit reached | Wait for the monthly reset, or build locally (parts 1–3). |
| CI `format:check` fails after `eas init` | Run `pnpm format` in the repo root and commit. |
