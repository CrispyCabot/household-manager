# household-manager

See [README.md](README.md) for layout and stack. Pushing to `main` deploys
automatically via CI (`.github/workflows/deploy.yml`) — there is no manual
`cdk deploy` step.

## Google Play

This app ships to Google Play as `dev.chrisbridewell.householdmanager`, so code changes can leave its Play Console entry out of date. When a change touches any of the following, update the matching Play items in the same task:

- Data collected or shared (new fields, uploads, analytics or crash SDKs, third-party services), Android permissions, sign-in, or account deletion: the Data safety answers and the shared privacy policy at `https://chrisbridewell.dev/privacy` (`app/src/routes/Privacy.tsx` in CrispyCabot/chrisbridewell-home-website). Household Manager also has its own in-app privacy page, `app/src/routes/PrivacyPage.tsx`; keep it consistent with the shared policy.
- Features, name, icon, look or anything shown in the screenshots: the store listing text, graphics and screenshots.
- Content (violence, crime, user-generated or public content, chat, ads, purchases) or who the app is for: the content rating questionnaire and target audience.
- Anything behind sign-in that a Play reviewer must reach: the App access notes for the reviewer test account.
- Paid features or purchases: Google Play Billing rules before anything ships.

The repo-side copies are in CrispyCabot/chrisbridewell-app-monetization: `docs/play-store/household-manager.md` (listing, Data safety, App content) and `docs/play-store/privacy-policy.md`. Update those and the privacy policy page in their own repos. The Play Console itself is only changed by hand by the owner, so end the task by telling the owner exactly which Console page and field to change and the new value, or that nothing in Play needs to change.

Console links and which account owns each console are in the README's "Consoles and accounts" section and in `docs/accounts-and-consoles.md` in CrispyCabot/chrisbridewell-app-monetization. When a console ID, link, owning account or the app's Play status changes, update both. This repo is public, so it names the accounts only as the personal Google account and the Play developer account, never their addresses.

## Web app and Android app

The Android app (`app/android/`) is the same React app as the website, wrapped
with [Capacitor](https://capacitorjs.com). **Every feature must work in both.**
Usually that's automatic, since they share `app/src`. What needs care:

- Sign-in is the shared in-app screen from `@chrisbridewell/auth` (built in
  the `chrisbridewell-infrastructure` repo, `packages/auth`), so it never
  leaves the app. Anything that does leave (Google consent) goes through
  `openExternalPage` in `app/src/native.ts`, never a bare
  `window.location.assign` to another site.
- A new browser API, native capability or redirect URL needs its Android
  side too (a Capacitor plugin, a manifest entry, the app's URL scheme).
- The API must keep accepting the app's origin (`ANDROID_APP_ORIGIN` in
  `api/src/app.ts`).
- Task reminders go out by each person's `notifyVia` (email, app, both,
  none) from `api/src/reminder.ts`; a new kind of reminder respects it too.
  Each person's quiet hours (`Profile.quietHours`, default 10 PM to 6 AM
  Eastern, on) make the hourly sweep skip them inside the window
  (`inQuietHours` in `packages/shared/src/quietHours.ts`). A task nobody
  could be told about stays unsnoozed, so it goes out on the first run after
  the window. "Notify now" ignores quiet hours. A new kind of reminder
  respects them too.
  Phone notifications only exist in builds with `google-services.json`
  (`phoneNotificationsBuiltIn` in `app/src/push.ts`).
  The app ID is `dev.chrisbridewell.householdmanager`. `google-services.json`
  must hold an Android client with that package name, or the APK build fails.
- Phones registered with `actionButtons` get data-only messages and draw the
  reminder themselves (`ReminderNotifications.java`), with Mark complete,
  Snooze and Dismiss. Mark complete swaps the reminder for a silent
  "Marking complete…" notification and hands the call to
  `ReminderCompleteWorker` (WorkManager, expedited, needs network), because a
  broadcast receiver's own network call can fail or be cut off. The worker
  calls the task route with a phone credential (`api/src/phoneCredential.ts`),
  which gets device-level access only. It signs with the push token the
  reminder was sent to (`pushToken` in the data message) and falls back to the
  phone's current token, retries network errors and 5xx with backoff (6 tries),
  and on a refusal or the last failure replaces the notification with one
  that opens the task in the app. Snooze opens the task's page with its snooze picker (`?snooze=1`).
  Dismiss only clears that one notification; the app's own Dismiss is what
  turns a task's reminders off, and "Turn reminders back on" undoes it.
  Older APKs still get Firebase-drawn notifications.
- CI builds the APK on every PR; it must stay green. The phone only gets a
  change once a new APK is installed (see README).
- APKs install over the last one because `app/android/app/build.gradle` signs
  debug builds with the keystore at `ANDROID_KEYSTORE_PATH` (decoded from the
  shared `ANDROID_DEBUG_KEYSTORE` secret) and takes `versionCode` from
  `ANDROID_VERSION_CODE` (the `Set the version code` step: run number times
  ten plus run attempt, so re-runs never repeat a code Play has seen). Dropping a key file in
  `~/.android/debug.keystore` is not enough: the build ignored it.
  `scripts/verify-apk-signing.sh` fails the run if the APK's signer differs.
- The same `android` job also builds the release bundle for Google Play
  (`gradlew bundleRelease`). Release builds sign with the keystore at
  `ANDROID_UPLOAD_KEYSTORE_PATH` (decoded from the shared `ANDROID_UPLOAD_KEYSTORE`
  secret, alias `upload`, password in `ANDROID_UPLOAD_KEYSTORE_PASSWORD`).
  Without that secret the job signs with a throwaway key so the release path
  is still tested, and skips the artifact. `scripts/verify-aab-signing.sh`
  fails the run if the bundle's signer differs. After a deploy with the real
  key, the bundle is the `household-manager-android-bundle` artifact. Keep
  building the debug APK too.
- On deploys of `main`, `Release to Google Play` uploads that bundle to the
  Play track in `vars.PLAY_TRACK` (default `alpha`, the closed testing track)
  with status `completed`, sent for review (rollout is always automatic,
  never a draft to roll out by hand), using the
  service account key in the `PLAY_SERVICE_ACCOUNT_JSON` secret. Without the
  secret it warns and skips. Every merge to `main` therefore reaches testers,
  and a new versionCode must stay higher than anything already in Play.

## Sign-in

`app/src/auth/AuthProvider.tsx` wraps `@chrisbridewell/auth`'s
`CognitoAuthProvider`, which signs in against the shared Cognito pool
directly (SRP), keeps the ID token fresh, and carries over sessions from the
old hosted UI sign-in. The package is installed from a GitHub release tarball;
to pick up a new version, change the URL in `app/package.json` to the new
`auth-v<version>` release and run `npm install`. The screen's colors come
from the theme tokens, mapped onto its `--cba-*` variables in `styles.css`.

## AI assistant connector

The profile page's "Use Household Manager from your AI assistant" panel is
`AgentConnectPanel` from `@chrisbridewell/agent-connect`, installed from an
`agent-connect-v<version>` release in both `app` and `api`. Setup steps and
the OAuth redirect allow-list live in that package, so a new assistant is
added there, not here. `api/src/mcp/oauth.ts` sends every sign-in through
Cognito to the API's `/oauth/callback`, which forwards it to the assistant.

## Throttling

The HTTP API stage throttles every route to 20 requests a second (burst 40),
across all callers. `ROUTE_THROTTLES` in `infrastructure/lib/constructs/api.ts`
adds explicit routes (same Lambda integration) with tighter limits: device
pairing and token exchange, and `POST /v1/households/{hid}/notify`. A new
route that sends mail or pushes, or that answers without a session, belongs
there. A route setting only applies to an explicit route, never to the
`$default` proxy. The limits are global, not per IP or per user.

Lambda reserved concurrency caps how many copies run at once: 5 for the API
(`API_RESERVED_CONCURRENCY` in `infrastructure/lib/constructs/api.ts`) and 2
for the reminder Lambda (`REMINDER_RESERVED_CONCURRENCY` in
`infrastructure/lib/constructs/reminder.ts`). The reminder needs 2 because
`POST /v1/households/{hid}/notify` invokes it synchronously, so a press during
the hourly sweep would otherwise be throttled. The account kill switch in
`chrisbridewell-infrastructure` sets both to 0 when it trips and restores them.

Request bodies over 512 KB get 413 `payload_too_large`
(`MAX_REQUEST_BODY_BYTES` in `api/src/requestBodyLimit.ts`), sized so the
largest text board document that fits in one DynamoDB item still saves. The
table and its `GSI1` index are capped at 1,000 read and 500 write request units
a second (`TABLE_MAX_READ_REQUEST_UNITS` and `TABLE_MAX_WRITE_REQUEST_UNITS` in
`infrastructure/lib/constructs/data.ts`); DynamoDB throttles anything above
that instead of billing it.

## Checks

- `npm run typecheck` — whole repo.
- `cd pi-agent && python -m unittest test_dashboard_agent` — the Pi agent's tests.

## Custom dashboards

A specific device can have its own look, kept entirely in
`app/src/dashboards/<slug>/` (the Kitchen Wall's is `kitchen-wall/`). See
[app/src/dashboards/README.md](app/src/dashboards/README.md). Restyle a
dashboard there, never in shared app code or `styles.css`.

## The wall-dashboard Pi

A real device on the home network, and you're allowed to connect to it and
run commands on it whenever it helps. Its setup is documented step by step in
[pi-agent/README.md](pi-agent/README.md).

### Logging in

Login details live in the gitignored `.env.pi` at the repo root
(`PI_HOST`, `PI_USER`, `PI_PASSWORD`), with the originals in the gitignored
`connected-dashboards.md`. Never commit either, or copy the password into a
tracked file. If `.env.pi` is missing, recreate it from
`connected-dashboards.md`:

```sh
PI_HOST=household-dashboard-pi.local
PI_USER=<username from connected-dashboards.md>
PI_PASSWORD=<password from connected-dashboards.md>
```

Then, from the repo root (Git Bash):

```sh
scripts/pi-ssh.sh 'systemctl status dashboard-agent'      # command as the desktop user
scripts/pi-sudo.sh 'journalctl -u dashboard-agent -n 50'  # command as root
```

`pi-ssh.sh` logs in with the password through `SSH_ASKPASS` (the Pi has no
key from this machine). `pi-sudo.sh` uses stdin for sudo's password, so to
install a file, stream it to `/tmp` with `pi-ssh.sh` first and then move it
into place with `pi-sudo.sh`:

```sh
scripts/pi-ssh.sh 'cat > /tmp/dashboard_agent.py' < pi-agent/dashboard_agent.py
scripts/pi-sudo.sh 'install -m 644 /tmp/dashboard_agent.py /opt/household-dashboard/dashboard_agent.py && systemctl restart dashboard-agent'
```

To write a config file on the Pi, create it locally with the Write tool and
stream it the same way. Building it with `sed`/heredocs through the Bash tool
mangles backslashes (systemd line continuations come out as a literal `\n`).

### What's on it

- Raspberry Pi 3 Model B, Raspberry Pi OS on Debian 13 (trixie), 64-bit.
- Desktop: **labwc** (Wayland). `wlopm` is installed and is the agent's
  display driver. X11 tips (`xset`, `unclutter`, lightdm `-nocursor`) don't apply.
- Touchscreen: SiS HID touch controller over USB. `~/.config/labwc/rc.xml`
  maps it to `HDMI-A-1` and must say `mouseEmulation="no"`. With `yes`
  (which got written once, apparently by the Pi's own screen/touch settings
  tool), taps still click but drags don't scroll. After editing, reload with
  `kill -HUP $(pgrep -x labwc)`.
- Kiosk: user service `~/.config/systemd/user/kiosk.service` (Chromium →
  `/dashboard`), managed with `systemctl --user`.
- Agent: `/opt/household-dashboard/dashboard_agent.py`, system service
  `dashboard-agent`, credential at `/etc/household-dashboard/credentials.json`.
- Chromium policy `/etc/chromium/policies/managed/household-dashboard.json`
  lets the dashboard reach the agent on `127.0.0.1:8765`.
- Overlay (read-only) filesystem is **off**, so changes persist. If it's
  turned on later (`grep boot=overlay /proc/cmdline`), changes vanish on
  reboot until it's disabled.
- To see the screen: `scripts/pi-ssh.sh 'WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/1000 grim -s 0.5 -' > screen.png`.
- To run Chromium by hand over SSH (e.g. with `--log-net-log` to debug),
  stop `kiosk.service`, wait for `pgrep -x chromium` to come back empty
  (otherwise the new copy just hands its URL to the old one and exits), and
  pass `--ozone-platform=wayland` plus the two env vars above, or it looks
  for an X server and quits.
- The Pi doesn't pull from this repo: an updated `pi-agent/dashboard_agent.py`
  has to be copied over as above. Page changes arrive on their own after a
  deploy (the kiosk reloads when it sees a new build).

## Account deletion

One account in the shared Cognito pool signs in to every chrisbridewell.dev
app, so deleting it removes the person's data from every app and then the
Cognito user. The shared side lives in `chrisbridewell-infrastructure`
(`account-deletion` Lambda, `DeleteAccountPanel`/`DeleteAccountPage` in
`@chrisbridewell/auth` 0.2.0 and later).

- **Route.** `DELETE /v1/account` (`api/src/routes/account.ts`) takes the
  caller's `sub` from the ID token (people only, not devices or phone
  credentials) and synchronously invokes the Lambda named in
  `ACCOUNT_DELETION_FUNCTION` (`account-deletion`) with
  `{ sub, requestedBy: 'household-manager' }`. `{ deleted: true }` answers
  204; anything else, including an invoke error, answers 503 with a message
  saying nothing was removed from the sign-in. The API role may invoke only
  that function (`main-stack.ts`). The API Lambda's timeout is 29 seconds so
  it outlasts the deletion Lambda's 25. The route has its own throttle in
  `ROUTE_THROTTLES` (1 a second, burst 2). The MCP connector has no
  deletion tool, and must not get one.
- **Purge Lambda.** `household-manager-account-purge`
  (`infrastructure/lib/constructs/account-purge.ts`, handler
  `api/src/accountPurge.ts`, logic in `api/src/account/purgeAccount.ts`),
  input `{ sub, email | null }`, 20 second timeout, reserved concurrency
  `ACCOUNT_PURGE_RESERVED_CONCURRENCY` (2). It may read and write the table
  and delete `household-manager/google/*` secrets, nothing else. It throws on
  any failure, so the deletion Lambda keeps the Cognito user and the person
  can retry. It is idempotent: switcher entries and the profile go last, so a
  rerun finds whatever is left.
- **Registration.** The SSM parameter
  `/core/account-deletion/purgers/household-manager` holds the purge
  function's name; the deletion Lambda runs every function registered there.
- **What the purge removes.**
  - Households where the person is the only member: everything in `HH#<id>`
    (boards, tasks, completion records, task history, checklist items, notes,
    links, devices, members, invites), both halves of every invite, the
    Google connection with its Secrets Manager secret, and the switcher
    entries. This is `deleteHousehold` (`api/src/db/households.ts`), which
    pages through the partition and batch-deletes, so large households are
    removed completely.
  - Households shared with others stay, with all their content. The person's
    member record and switcher entry are removed, tasks assigned to them
    become unassigned, a Google connection they made is disconnected (it is
    their Google account's token), and if they created the household,
    `createdBy` passes to the remaining member with the earliest `joinedAt`.
    Content they created keeps their `sub` in `createdBy`, `actor` and
    similar fields; no copy of their email or name is stored on it.
  - Invites addressed to any of their emails (from the request, their
    profile or their member records), in both directions.
  - Everything under `USER#<sub>`: profile, push tokens, switcher entries.
  - Pairing records (`PAIR#<code>`) hold no person and expire on their own.
- **App side.** `app/src/account/deleteAccount.ts` does what sign-out does
  locally (unregisters the phone, clears the board cache) and then calls the
  route with a 35 second timeout. The panel sits at the bottom of the profile
  page; the public `/delete-account` route (Google Play's deletion link)
  renders `DeleteAccountPage` outside `RequireAuth` and works signed out. The
  CloudFront 403/404 fallback serves it like any other SPA path.
- A new kind of data keyed by a person (their `sub` or email) must be added
  to the purge.

## Analytics consent

Google Analytics (through Firebase, see `docs/analytics.md`) is opt-in behind the
consent banner from `@chrisbridewell/analytics`, rendered in `app/src/main.tsx`.
`app/src/analytics.ts` follows the banner's choice: Firebase loads on the website
only after Accept, the Android manifest keeps native collection off until then,
and Decline turns collection off and clears the website's `_ga` cookies.
Profile → Usage stats reopens the banner. Any new tracking goes through
`logScreen`/`logEvent` there, which send nothing without consent.
