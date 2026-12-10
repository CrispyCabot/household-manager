# household-manager

Shared household management, API first. A household is the core unit: it holds
**boards** (shopping lists, shared notes, recurring tasks), and it can be shared
with other people who all get full access.

Lives at <https://household-manager.chrisbridewell.dev>.

## Status

Design phase. See
[the design doc](docs/superpowers/specs/2026-08-16-household-manager-design.md).

## Layout

| Path              | What it is                                            |
| ----------------- | ----------------------------------------------------- |
| `api/`            | Hono API — runs on Lambda, and locally as a dev server |
| `app/`            | React + Vite SPA, mobile first                         |
| `app/android/`    | Android app: the same SPA wrapped with Capacitor       |
| `packages/shared/`| Zod schemas, derived types, DynamoDB key helpers       |
| `infrastructure/` | AWS CDK — bootstrap and main stacks                    |

The API is the product; the SPA is its first client. Request and response
schemas are defined once in `packages/shared` and published as an OpenAPI
document, so native mobile clients can generate against the same contract.

## Stack

React 19 · Hono · TypeScript · DynamoDB · Lambda · Cognito · SES · CDK

## Android app

The Android app is the web app itself, bundled into a Capacitor shell, so it
has every feature the website has and talks to the same live API. Sign-in
happens inside the app. Connecting Google Calendar also
opens in Chrome; when it finishes, go back to the app.

### Easiest: download the APK

Every deploy of `main` builds a debug APK. Open the latest **Deploy** run under
the repo's **Actions** tab, download the `household-manager-android` artifact,
unzip it and open `app-debug.apk` on the phone (allow installing unknown apps
for whichever app opens it). A newer APK installs over the old one as an update,
keeping you signed in, as long as the `ANDROID_DEBUG_KEYSTORE` secret is set.

#### The signing key

Android only updates an app with an APK signed by the same key, and never to
a lower version code. CI signs with the keystore saved in the `ANDROID_DEBUG_KEYSTORE`
repo secret, the same one every app uses, and sets the version code to ten
times the workflow run number plus the run attempt, so it rises with every run. A deploy fails if the APK isn't signed with that key.

To make the keystore once, run this in Git Bash (it needs no Android tools):

```sh
mkdir -p ~/.android && cd ~/.android && \
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 10000 -subj "/CN=Android Debug/O=Android/C=US" && \
openssl pkcs12 -export -in cert.pem -inkey key.pem -name androiddebugkey -passout pass:android -out debug.keystore && \
rm key.pem cert.pem && base64 -w0 debug.keystore | clip
```

That copies the keystore to the clipboard. In the repo's **Settings → Secrets
and variables → Actions**, add `ANDROID_DEBUG_KEYSTORE` and paste.

### Build it yourself

One-time setup: install [Android Studio](https://developer.android.com/studio)
(it brings the Android SDK and `adb`), and make sure `ANDROID_HOME` points at
the SDK. On the phone, turn on **Developer options → USB debugging**.

```sh
aws login              # if your session has expired
npm run dev:env        # writes app/.env.android.local from the stack outputs
npm run android:run    # build, install and open it on the phone plugged in over USB
npm run android:apk    # or: just build app/android/app/build/outputs/apk/debug/app-debug.apk
npm run android:bundle # or: build the Play bundle, app/android/app/build/outputs/bundle/release/app-release.aab
npm run android:studio # or: open the project in Android Studio
```

Builds from the same machine reuse its debug key, so they install over each
other without losing the sign-in.

### Google Play bundle

Every deploy of `main` also builds a release Android App Bundle for Google Play,
signed with the Play upload key, and uploads it as the `household-manager-android-bundle` artifact.
When the `PLAY_SERVICE_ACCOUNT_JSON` secret is set, the same run releases it to
Google Play's closed testing track (see [Releasing to Google Play](#releasing-to-google-play)),
so testers get every merge as an update. Google re-signs it
with the app signing key it keeps (Play App Signing), so the upload key only
proves the upload came from you.

CI reads the upload key from two repo secrets, with the same values in every
app's repo:

- `ANDROID_UPLOAD_KEYSTORE`: the PKCS12 keystore, base64-encoded. Its key alias is `upload`.
- `ANDROID_UPLOAD_KEYSTORE_PASSWORD`: the keystore's password, which is also the key's.

To make the keystore once, run this in Git Bash; `openssl pkcs12` asks for the password:

```sh
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 10000 -subj "/CN=Play upload key" && \
openssl pkcs12 -export -in cert.pem -inkey key.pem -name upload -out play-upload.keystore && \
rm key.pem cert.pem && base64 -w0 play-upload.keystore | clip
```

Keep `play-upload.keystore` and its password out of every repo, in a password
manager. Without the secrets, CI signs the bundle with a throwaway key to prove
it builds and publishes nothing. An install from Play and an APK from GitHub
have different signers, so neither updates over the other: uninstall one before
installing the other.

### Releasing to Google Play

The `Release to Google Play` step sends the bundle to Play with
[r0adkll/upload-google-play](https://github.com/r0adkll/upload-google-play).
It runs on deploys of `main` signed with the real upload key, and only when the
`PLAY_SERVICE_ACCOUNT_JSON` secret holds a Google Cloud service account's JSON
key; without it the step is skipped with a warning and the deploy still passes.
The service account needs release access to the app in Play Console
(**Users and permissions**). Releases always go out as `completed` and are sent
for review, so they roll out to testers on their own with no step in Play Console;
keep Managed publishing off there. The optional `PLAY_TRACK` repo variable changes
the track, `alpha` (the default closed testing track) unless set.

`npm run android:bundle` builds a bundle locally; it is signed only when
`ANDROID_UPLOAD_KEYSTORE_PATH` and `ANDROID_UPLOAD_KEYSTORE_PASSWORD` are set.

### Analytics

The website and the Android app report usage to Google Analytics through
Firebase. Setup, where to look, and how to add events:
[docs/analytics.md](docs/analytics.md).

### Phone notifications

Each person picks how task reminders reach them on their **profile** (the round
icon at the top) under **Task reminders**: email, the Android app, both, or none. Email stays the default.
Under **Quiet hours** they set a nightly window (10 PM to 6 AM Eastern by default, on unless turned off)
when the hourly reminder job holds their reminders until the window ends.
Phone notifications go through Firebase Cloud Messaging and need a one-time
setup:

1. In the [Firebase console](https://console.firebase.google.com), create a
   project, then **Add app → Android** with the package
   name `dev.chrisbridewell.householdmanager`. Download `google-services.json`.
2. In the repo's **Settings → Secrets and variables → Actions**, add
   `GOOGLE_SERVICES_JSON` with that file's contents. CI then builds the APK with
   notifications on. For local builds, also copy the file to
   `app/android/app/google-services.json` (it's gitignored).
3. In Firebase, open **Project settings → Service accounts → Generate new
   private key**. Add the downloaded JSON as the `FIREBASE_SERVICE_ACCOUNT` repo
   secret. The next deploy copies it into AWS so the reminder job can send.

Until both secrets are set, the app and the reminder job carry on without phone
notifications.

## AI assistant connector

The API also serves an [MCP](https://modelcontextprotocol.io) server at
`https://api.household-manager.chrisbridewell.dev/mcp`, so AI assistants can
read and manage the household's boards. The profile page has a panel with
setup steps for Claude, Claude Duet, ChatGPT, Grok, Grok Bot, Gemini, Claude
Code, Gemini CLI, Grok Build and VS Code. The panel comes from
`@chrisbridewell/agent-connect` in CrispyCabot/chrisbridewell-infrastructure.

Tools: `list_households`, `list_boards`, `list_tasks`, `list_due_tasks`,
`create_task`, `update_task`, `complete_task`, `uncomplete_task`,
`list_checklist_items`, `add_checklist_item`. Each one calls the REST API
in-process as the signed-in member, so permissions, validation, the task
history and Google Calendar sync behave exactly as in the app.

Sign-in is OAuth through the same Cognito pool as the app, via a thin facade
in `api/src/mcp/oauth.ts` (Cognito has no dynamic client registration, and
the API authenticates with ID tokens). The connector has its own public,
PKCE-only Cognito client, `ClaudeConnectorClient` in
`infrastructure/lib/constructs/auth.ts`, which only redirects to the API's
own `/oauth/callback`. That route sends the result on to the assistant's
redirect URI, which must be on the allow-list in
`@chrisbridewell/agent-connect/server`. Nothing about it is secret, so there
are no secrets to set.

## Throttling

API Gateway throttles the whole API to 20 requests a second (burst 40), and
device pairing, device token exchange and household notify much lower. The
limits are in `infrastructure/lib/constructs/api.ts`. Lambda reserved
concurrency is 5 for the API and 2 for the reminder Lambda (`reminder.ts`).

## Account deletion

People delete their account from their profile or at `/delete-account`
(works signed out). `DELETE /v1/account` hands off to the shared
`account-deletion` Lambda, which runs `household-manager-account-purge`
(registered at SSM `/core/account-deletion/purgers/household-manager`) and
then deletes the sign-in. Details are in CLAUDE.md.

## Consoles and accounts

Which account owns each console, and the same details for every app, are in [accounts-and-consoles.md](https://github.com/CrispyCabot/chrisbridewell-app-monetization/blob/main/docs/accounts-and-consoles.md) in the private chrisbridewell-app-monetization repo. This app's own:

- **Google Play** (Play developer account): package `dev.chrisbridewell.householdmanager`, in closed testing. [Play Console](https://play.google.com/console), [store listing](https://play.google.com/store/apps/details?id=dev.chrisbridewell.householdmanager), [tester opt-in](https://play.google.com/apps/testing/dev.chrisbridewell.householdmanager), [testers group](https://groups.google.com/g/chris-bridewell-app-testers). CI releases with the shared Play service account (`PLAY_SERVICE_ACCOUNT_JSON` secret).
- **Google Cloud** (personal Google account): project `household-manager-507520` ([dashboard](https://console.cloud.google.com/home/dashboard?project=household-manager-507520), [OAuth clients](https://console.cloud.google.com/auth/clients?project=household-manager-507520)) holds the Calendar API and the web OAuth client for the household Calendar connection. Its redirect URI is `https://api.household-manager.chrisbridewell.dev/v1/google/callback`; the client ID and secret live in the `GoogleClientCredentialsSecret` Secrets Manager secret.
- **Firebase** (personal Google account): push notifications and Google Analytics, in the [Firebase console](https://console.firebase.google.com) and [Google Analytics](https://analytics.google.com); see [Phone notifications](#phone-notifications) and [docs/analytics.md](docs/analytics.md).
- **Domain**: `household-manager.chrisbridewell.dev` and `api.household-manager.chrisbridewell.dev`, in this stack's Route 53 hosted zone, delegated from Namecheap by NS records. Search Console covers the site through the `chrisbridewell.dev` property ([Search Console](https://search.google.com/search-console?resource_id=sc-domain:chrisbridewell.dev)).
- **Listing and policy drafts**: `docs/play-store/household-manager.md` in chrisbridewell-app-monetization.
