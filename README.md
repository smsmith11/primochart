# LiftFolio

LiftFolio is a React and TypeScript workout tracker for iPhone and Mac. Sign in, verify your email and choose your preferences. Your account keeps strength and cardio sessions, routines, draft workouts and settings in Cloud Firestore. Use an internet connection and the same account on each device.

## Finding your way around

New accounts start with Bench press (Chest), Squats (Legs), Chin-ups (Back), Sit-ups (Abs), Curls (Biceps), Cable pushdowns (Triceps) and Overhead press (Shoulders). Chin-ups and Sit-ups track reps. The other five track weight and reps. You can change measurements in Exercises. Cardio has its own activity list. Existing accounts and restored backups keep their saved exercise libraries.

First setup offers a six-stop tour. Choose **Explore on my own** to skip it. Open **Settings → Help & Tutorials** for 14 optional mini tutorials grouped by task. Search across guides, quick tips and help articles. Try “warm-ups”, “4 × 25” or “backup”. The search uses the built-in help text and stays in this browser.

Each guide uses three illustrated steps. **Skip** saves your place and **Got it** finishes the guide. The eight page guides leave you on the page you were learning about. The guides for Workout tools, Workout planning, Training insights, Personal goals, Body measurements and Customize Home play inside Help. **All tutorials** clears the search and shows all 14 guides. You can dismiss a suggestion and open its **Tutorial** later.

Tap the current main tab to scroll to the top of its list without clearing filters. In the phone shortcuts menu, use the arrow keys to move between tiles, Home or End to reach the first or last tile, and Escape to close the menu.

Choose **Quick tips** (**Tips** on a phone) inside Help & Tutorials to browse individual tips or start, resume or replay the welcome tour. Choose **Welcome screen** in Settings to see the introduction again. Progress stays in this browser for the signed-in account. The examples do not create workouts, change your log, invite friends or start tracking.

Returning members can open **What’s new** from Home or revisit it in Settings. Short tips explain calendar navigation, copying sets, exercise groups, heart rate, comparisons, scheduling, progression ideas and sharing. Look for warm-up guidance after finishing a workout and matching sets in History. While you have a draft, automatic suggestions, contextual tips and Home updates stay hidden. Choose **Don’t show again** to dismiss a particular tip until you reset your tutorial progress.

**Settings → Tutorial preferences** controls suggestions, contextual tips and feature updates independently. Manual guides remain available. Resetting tutorial progress clears the tour, mini tutorial bookmarks and dismissed tips for this account in this browser. It preserves preferences, read updates, workout data and recovery copies.

Tap the four squares beside your profile on a phone to open Routines, Cardio, Challenges or Friends. The five bottom tabs stay in place. On desktop, use the sidebar. Select the LiftFolio logo to go Home or scroll Home to the top. Your draft and running clocks stay intact.

## Friends and Challenges

Use **Challenges** in the sidebar, or open the four-square menu on your phone and tap **Challenges**. LiftFolio automatically creates a social profile with an editable username after onboarding. Existing profiles keep their names and settings. Friend requests start off. Turn on **Allow friend requests** to let someone find your exact username. Anyone with a verified account can request a connection if they know that username. Open **Friends** to search, accept or decline requests, edit your profile, remove a friend or block someone.

Choose **New challenge** and invite friends. Competition, individual accountability, a shared goal and two or three opposing teams are supported. Up to six people can participate for up to 90 days. Select training days, total reps, weight lifted, cardio minutes, steps or heart rate. Reps and weight can be filtered by exercise names. The organizer can edit the name and goal, shorten the date range, manage members, end or cancel the event and start a rematch.

Use **Find friends** directly in the builder. If you visit Friends to review pending requests, use **Back** to return to your draft. The draft stays in memory for that visit and clears when you leave the builder with its Back button, create the challenge, reload or sign out. Steps and Cardio Minutes challenges open **Log cardio**. The separate daily totals on Progress do not count.

**Score sync** runs separately from the private workout save. Keep LiftFolio open and connected until your scores sync. Interrupted updates retry automatically and **Retry scores** checks the latest confirmed log without restarting the editor. A scheduled round moves to **History** after its last training day (America/Chicago). While marked **Finalizing**, it can catch up on saved scores through the following UTC day. New backdated sessions recorded after the round ended are excluded. Reopen LiftFolio during this window if you closed it before syncing. An early end or cancellation stops scoring immediately. Scores are self-reported.

Only joined participants see scores. Creating or joining shares your chosen display name, daily scores and total with current and future participants, including earlier completed entries in the date range. Workout logs stay private. Removing or blocking a friend stops new direct invitations. It does not withdraw scores. If invited, use **Leave challenge** to remove your name and scores from a round, even in History. Organizers can end or cancel a round for everyone but cannot withdraw their own scores separately. Previously shared results remain visible to participants. Account deletion removes hosted challenges, connections and shared scores. Social data is separate from workout backups.

## Heart rate and daily activity

Open **Log cardio → choose an activity → Heart rate zones**. Enter your own maximum or save it in **Settings → Profile and preferences**. Saved activities keep their original maximum. Choose the input that fits your device.

- **Manual** accepts minutes or m:ss for each range. Under **Activity details**, an optional average must be a whole number from 1 to 300 bpm. A saved average alone earns no points. Existing logs and backups with older values still open.
- **Import** reads an [Apple Health export](https://support.apple.com/guide/iphone/iph5ede58c3d/ios) on the device. Save export.zip to Files or select its extracted export.xml. Select the cardio date, source and workout window on that date. Apple records use the date and clock time written in the export. Other supported files are TCX with heart rate trackpoints, CSV with timestamp and bpm columns, and JSON arrays with timestamp and bpm or dateTime and value.bpm. Use ISO timestamps with dates for portable files. Zoned timestamps in workout files display in local device time. Each reading contributes until the next reading, excluding gaps over 30 seconds.
- **Monitor** uses the [Web Bluetooth API](https://developer.chrome.com/docs/capabilities/bluetooth) with sensors broadcasting the standard Heart Rate Service. Pair from a supported browser such as Chrome on macOS. Keep the app visible. Pauses, lost contact and gaps over five seconds earn no time. [Safari on iPhone lacks native Web Bluetooth](https://caniuse.com/web-bluetooth). Use import or manual entry there. This flow does not connect to a wearable cloud account.

Review the zone times and save the cardio entry. Linked cardio counts when its workout is finished. In a new challenge, choose **Heart rate** under **What counts**. The four default rates are 1, 2, 3 and 4 points per minute at 50%, 60%, 70% and 80% of each participant’s maximum. Time under 50% and untracked time earn zero. The top rate stays flat above 80%. The organizer can set each rate to a whole number from 0 through 99, with at least one positive rate. The schedule locks at creation. Scores are prorated by the second. Only daily points and total points are shared with participants.

**Progress → Daily activity** shows a week of activity and a personal zone chart for the selected day. Select **Add daily totals** to enter steps, exercise minutes, walking and running distance or active energy. Apple Health day imports sum each measure for one selected source by start date. Health may combine devices differently. Review totals before saving. Each entered value replaces that day’s corresponding cardio total on this panel only. Clear an override to show logged activity again. Daily entries never create workouts or change challenge scores.

Heart rate imports calculate elapsed time from timestamps and their offsets. When a clock time repeats and more than one interval fits, use **Repeated clock time** to choose which occurrence applies. Check the displayed duration before applying the zone times. Include an offset in workout files when possible, since a clock time alone cannot distinguish two readings during a repeated hour.

Health imports process files locally. If a file is invalid, LiftFolio shows the error without reading it again. LiftFolio keeps reviewed totals and zone summaries inside your private log and JSON backups. It discards the raw readings and file contents. CSV remains a workout summary. The existing Apple Health steps shortcut still works separately.

## Account deletion

Keep LiftFolio open while deleting your account. If deletion stops during social cleanup, a reminder in this browser points you back to **Settings → Delete account**. Some social data may already be gone. Retrying requires confirmation and a fresh sign-in check. Dismissing the reminder leaves your account as it is.

## Correcting history and creating exercise variations

In **History**, open an entry with its pencil. Use **Edit by set** to split a group of matching sets, then change the individual rows. **Undo** restores removed rows in order while you edit. Open the workout and choose **Edit workout** to correct its duration in whole minutes, m:ss or h:mm:ss. Clear the field for an untimed workout. A date change moves linked cardio with the workout and preserves each activity’s duration.

In **Exercises**, use **Exercise settings → Duplicate exercise** to create an independent variation with the same measurements, units, tracking options and groups. A copy starts without history or favorite status. Matching names produce a warning because an exercise-specific challenge can count both. Filtering the library by group preselects that group on **New exercise**.

Future-dated sessions remain editable in History. Home records, comparable bests, current loads and progress charts count sessions through today. A later workout will count when its date arrives.

With unsaved edits to an exercise, group, routine or schedule, closing the sheet, pressing Escape or using the browser’s Back control offers a chance to keep editing. **Cancel** explicitly abandons these forms. Group changes saved in the separate group editor remain saved.

Manual cardio entries also ask before you leave with unsaved changes, both inside a workout and on the Cardio page. Choose **Keep editing** to return to the form or **Discard and leave** to clear the changes.

## Workout shortcuts

- Choose **Full screen** (the expand icon on phones) to hide navigation while keeping both timers visible. Use **Exit full screen** to return. Browsers without native full screen keep their browser controls.
- Tap **Working set** to mark a warm-up or tap **Warm-up** to switch back. Use **Edit by set** for mixed groups. All completed sets count in workout totals, goals and applicable challenges. Only working sets contribute to records, exercise comparisons and progression suggestions. You can correct set types in History.
- Adjust a load or assisted weight by **5 lb** or **2.5 kg** using the buttons below the fields. Type directly for smaller increments. **Add set** carries forward weight and reps and starts a new working set.
- Tap **Rest** on an exercise to set a time for this workout or choose **Remember for this exercise**. A routine’s rest target takes priority over the saved exercise time. A change for this workout overrides both. A one-time rest set in the top timer still applies to the next automatic rest.
- Under **Settings → Profile and preferences**, choose sound, optional vibration and **Keep screen awake during workouts**. Screen wake applies on the visible Workout page while either timer runs. Device support and power settings can limit these features.
- After saving, **Exercise breakdown** shows working sets, warm-ups and reps, with a comparison to the previous tracked performance when available.

- Open **Home → Repeat Workout** to search previous workouts by name, exercise or date, or choose **Saved Routines**. Repeats start blank unless you choose **Copy previous sets**. Copied sets remain editable and unchecked. Cardio totals, notes and timers start fresh.
- Use **Repeat** next to a recent workout to start with blank results. You can copy compatible sets into untouched exercises later.
- On **Home → New routine**, add exercises and optional sets, reps, weight and rest targets. Use **Superset or circuit** to group exercises into rounds. **Add round** starts a new round even when exercises have different set counts. Automatic rest waits for the last required set of that round. Routines without targets still open with blank sets.
- Choose **Schedule routine** on a saved routine or in the Home or Progress calendar. Pick a single date or choose **Repeat weekly**, training days and an optional end date. **Reschedule** moves just one workout. Home lists missed workouts for the past 30 days. For older ones, select the date on the calendar.
- Start today’s plan on Home. Check off completed sets and edit the values as needed. Untouched targets are excluded from History, records and challenges. Edits during a workout leave your saved targets intact unless you explicitly update the routine.
- Use **Start** next to a favorite exercise, **Add** to include it in the current workout or **Resume** if it is already there.
- Enter **4** in **Sets** and **25** in **Reps** to log four matching sets. Use **Edit by set** to change individual sets.
- In a workout, open **Add exercises → Saved routines** to choose individual exercises or select all available ones. Review **Selected** before adding. The original routines stay unchanged.

## Managing training

- Open **⋯** next to a routine, workout or cardio activity on Home or its list. You can view, start or repeat, edit, duplicate a routine, or delete with confirmation. The detail pages still have their existing controls.
- After deleting a routine, workout or history entry, tap **Undo** to restore it. The most recent deletion remains available on the Routines or History list after the message fades. Dismissing it, deleting another item, replacing the log, signing out or reloading clears this shortcut. Recovery copies and backup import remain available separately.
- In **Exercises**, choose **Sort → Custom** to arrange the library by dragging or using the arrows. Switch to **A–Z** and back without losing your custom order. Moving a filtered result leaves hidden exercises in place.
- In **Add exercises**, open **Selected** to check the list, remove entries or change their order before adding to a workout or routine.
- In **Log cardio** or **Add cardio**, choose an activity and environment, then tap **Save preset**. Saved presets sync with your account. Each use starts a fresh entry. Removing a preset keeps the recorded activities.

## Run a local test project

Use Node.js 24, pnpm 11.25.0 and a Java runtime for the Firestore emulator. CI uses Temurin 25. Run these commands from the folder containing `package.json`.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec firebase emulators:start --only auth,firestore --project demo-primochart
```

Keep this terminal open. In a second terminal, start Vite with the emulator flag.

```sh
VITE_USE_EMULATORS=true pnpm dev --host 127.0.0.1 --port 5186 --strictPort
```

Open [the local app](http://127.0.0.1:5186/), register a test account and open the verification link printed in the emulator terminal. The emulator redirects to the local app after verification. The demo project uses Authentication at `127.0.0.1:9099` and Firestore at `127.0.0.1:8080`. The emulator flag works on localhost only. Without it the app uses the Firebase project registered in `firebase-config.js`.

## Test and build

With the emulators running, use the following checks. Playwright starts or reuses the local emulator preview.

```sh
pnpm test
node --test tests/firestore.rules.mjs
pnpm exec playwright install chromium
pnpm test:browser
pnpm build
node --test tests/site-build.mjs
```

Playwright also runs the suite in WebKit when available locally. Install it with `pnpm exec playwright install webkit` for additional Safari engine coverage. GitHub Actions requires both browsers.

See the [Phase 7.8 performance comparison](PERFORMANCE.md) for matched results from the original audit release and this version. Run `pnpm benchmark` for synthetic logs and `pnpm benchmark:bundle` for compressed JavaScript sizes. Both work locally without Firebase or a preview server.

Run `node --test tests/large-history.test.mjs` to profile a synthetic log with 5,000 workouts and 1,000 runs. It checks totals and how often the app scans records. Timings vary by machine. The browser suite also tests separate desktop and phone-sized sessions against the demo project, including editing the same workout, updating three challenge scores, and handling a newer draft during a backup review.

The build type-checks the app and produces `dist/`. Run `pnpm preview` to serve that build. For a test build connected to the emulators, use `VITE_USE_EMULATORS=true pnpm build` first. Keep that build local.

## Prepare Firebase on the no-card Spark plan

1. In the [LiftFolio Firebase project](https://console.firebase.google.com/project/primochart-7e085/overview), confirm the **Spark** plan. Keep billing disabled. The web app uses the public configuration in `firebase-config.js`. Keep private keys and service-account credentials outside the app.
2. In **Authentication → Sign-in method**, enable **Email/Password**. Add `smsmith11.github.io` under **Authentication → Settings → Authorized domains**. Optional Google sign-in also requires enabling Google as a provider and choosing a support email.
3. Open **Firestore Database → Create database**. Select **Standard edition**, keep the database ID `(default)`, choose the region for the data, and start in **Production mode**. Spark includes one free database subject to [Firestore quotas](https://firebase.google.com/docs/firestore/quotas). If prompted for billing details, return to the project and check the plan and database selection.
4. Review the rules in `firestore.rules` alongside any existing rules. These rules restrict each log to the verified account that owns it. Before releasing the app, publish the reviewed rules under **Firestore Database → Rules** or use the commands below. The CLI replaces the database's active rules with the local file.

```sh
pnpm exec firebase login
pnpm exec firebase deploy --only firestore:rules --project primochart-7e085
```

The Pages workflow deploys the web app separately. It uses a demo Firebase project for tests and has no access to publish Firebase rules.

## Email links

Leave the Firebase email templates on the default action URL. For signup and resend, LiftFolio sends `https://smsmith11.github.io/primochart/?verified=1` as the Continue URL. The hosted page verifies the code and offers **Continue**. The return address contains no account data. LiftFolio clears the query and checks the signed-in account and refreshed Firebase token before opening setup. Password resets, email changes and recovery still use Firebase’s original handler.

If a mail app opens a separate browser, return to the original signup tab or sign in with the same account. Older emails keep their original links. Use **Resend verification email** to get a new link with Continue.

## Publish an approved release

1. Confirm **GitHub repository → Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow publishes the compiled `dist/` folder.
2. For Google sign-in, after configuring the provider, set the Actions repository variable `VITE_GOOGLE_SIGN_IN` to `true`. Leave it unset for email and password only. Vite reads this value at build time.
3. Open a pull request targeting `main`. The workflow runs unit tests, the Firestore access tests, browser checks, TypeScript and the production build. A pull request runs checks only. After approval, merging to `main` triggers publication. The manual workflow also allows a rebuild from `main`.
4. Check the Pages deployment and open [LiftFolio](https://smsmith11.github.io/primochart/). In a signed-out browser, verify that sign-in appears first. Sign in on a second device to confirm your own records appear. A browser with the earlier app cache may need one reload while connected.

## Migrate an existing workout log

Open LiftFolio in the **same browser or installed web app on the same device and website** where you recorded your workouts. Sign in to the intended account and complete setup.

1. Choose **Review device log**. Read the account email carefully. **Claim and review** links that browser's previous log and recovery copies to this account.
2. Check the incoming and current counts. Use **Export current backup** first if you already have records in your account.
3. **Replace workout log** makes the incoming log active across your devices. Cancel to keep the current cloud log. If you have separate histories on two devices, keep a JSON export of each before deciding which one to use.

In **Settings → Data and backups**, export a full JSON backup to keep an independent copy, or choose a CSV summary for a spreadsheet. Importing a JSON backup and restoring a recovery copy follow the same replacement review. Existing backups are still compatible. Device recovery copies are specific to the browser and account.

Settings keeps a small summary alongside each device copy. The first visit can take longer while LiftFolio builds summaries for older copies. Choosing a copy loads the full log for review.

When opening a large log, LiftFolio requests recent activity first and shows loading progress while it checks the remaining history. Editing, reports and scoring wait for the complete log. Later changes reuse verified pages that stayed the same.

Large replacements upload in batches. The previous log stays active until the final save checks its version and switches to the replacement. If a connection drops during an upload, reopen LiftFolio and retry. A tab closed mid-upload can leave a reservation for about 15 minutes. Refresh older tabs on your other devices after an app update before restoring a large backup.

If another device saves changes while you review a backup, LiftFolio pauses the replacement. Check the updated counts and current draft. Choose **I reviewed the updated log** to continue, or **Cancel** to keep the latest data. If a recovery copy is unreadable, you can still review the other copies or import a JSON backup.

Review the backup timestamp, workout counts and incoming draft before replacing your log. On restore, a running timer pauses at the snapshot time. For an older copy without a reliable capture time, only previously accumulated timer segments are kept.

If LiftFolio cannot read a damaged log at startup, a verified owner can review an exported backup or a local recovery copy. Download the damaged data for reference and keep it private. The downloaded raw parts cannot be imported directly. Confirm replacement only after checking the incoming data. LiftFolio rechecks the reviewed cloud records before replacing them. Connection or permission errors do not offer this option.

## Browse workouts and adjust rest

Choose **Week**, **Month** or **Year** on Home or Progress. These pages share a date and view, and the weekly goals follow that date. History opens in Month view. Pick a day to filter sessions or choose **Show all dates**. Use the arrows to move back and forward or choose an earlier year directly. Select a month to see its days, then a day to see the activities. Strength sessions with attached cardio count as one workout, and their cardio minutes still count toward the total.

Opening Workout leaves the clock stopped. Tap the workout timer to start, pause or resume. The timers stay at the top as you move between screens. On Workout, use **−15s**, **Reset rest** or **+15s** for quick adjustments. In the workout bar, tap the time under **Rest** to choose a preset or enter minutes and seconds. The countdown keeps running while you inspect the fields. Set the next rest without starting it, start immediately or adjust a countdown in progress. Check **Use as my default rest time** to change future rests too. The separate play and pause controls operate independently of the workout clock.

**Discard Workout** asks for confirmation before removing an unfinished workout. **Keep workout** returns to your entries.

## Personalize Home

On **Home**, choose **Customize Home** (the sliders icon on small screens). Select cards and use the arrows or drag handles to put them in order. **Save layout** applies your choices across devices. **Restore defaults** followed by **Save layout** brings back the original arrangement. Start, resume, repeat and cardio controls always stay at the top. Hiding the Home calendar leaves the Progress and History calendars available.

## Activity and encouragement

**Friends → Friends activity** appears after you have a confirmed friend. **Share activity** lets you pick a completed session and up to four recipients. Review the exact summary before sharing. It includes the date and activity type. Set count and cardio minutes are optional. Exercise names, workout titles, notes, weights, heart rate, photos and measurements stay out of the feed.

Each friend sees your five most recent posts to them. A post is a snapshot. Use **Shared by me → Retract** to remove it for that friend, even after editing or deleting the original session. **From friends** lets you send encouragement. Tap another reaction to replace it, or tap the selected reaction to clear it. Removing or blocking a friend clears posts and reactions between you. No public feed or access to another person’s log is involved.

To send a workout or routine outside the app, open its **…** menu, choose **Share workout** or **Share routine** and review the text. Weights are optional. Use the device share sheet where available, copy the text or download a text file. Once you send text outside LiftFolio, you can’t retract it from the feed controls.

### Notifications and messages

The **Notifications** bell collects messages, friend requests and acceptances, shared activities, reactions, invitations, milestones, deadlines and results. Choose **Unread** or **Mark all read**. Under **Settings → Notification settings**, choose categories and enable the unread dot, in-app banners or optional browser alerts. Browser alerts show generic text while LiftFolio is open and require permission on a supported browser. Settings and read status are specific to your account in this browser.

Use **Friends → Message** with a confirmed friend or **Group chat** inside a joined challenge. Open **Notifications → Messages** to switch conversations. Each chat keeps the latest 25 text messages per sender, up to 800 characters each. Direct messages clear when a friendship ends. Blocking hides each other’s group messages. Participants can see earlier group messages when they join. Leaving or removal deletes that participant’s messages. Group chat closes when the round ends. Messages stay separate from workout backups.

Direct messages reuse the existing contacts subscription. Each active or scheduled challenge adds a listener per joined author, up to six. Deploy the tested Firestore rules first. Older sessions may need a reload to remove a participant who posted messages.

### Repeat rounds

- **Challenges → New challenge → Repeat** defaults to a single challenge. Choose two to four weekly or monthly rounds. Review each date range before creating them. Invitations for all rounds go out together. Friends can accept each separately, and each round has independent standings and controls.
- **Challenges → History** shows lifetime statistics from your available completed rounds, including goals reached, wins and first-place ties. Only scored competitive rounds with opponents count for wins and ties. Cancelled rounds are excluded.

## Track progress

**Progress** shows your calendar, weekly goals, an exercise comparison and personal records. Goals start at 4 workouts, 48 sets and 90 cardio minutes. Edit them on the dashboard to update the recurring targets in your account and backups. Weeks begin on Monday. Cardio attached to a workout contributes time without adding another visit.

The calendar changes days at midnight in Chicago, matching the dates used for workout logs even when you travel. Browsing a past date keeps it selected.

Select two tracked exercises and choose weight, reps, volume or assistance. The 4, 8 and 12 week views use the preferred weight unit. Tap or drag across the chart to inspect a week, or open **Weekly values** for a table with the selected week highlighted. Missing weeks appear as gaps. A lower assistance value is an improvement.

Select a record to see its date, the workout and previous bests. Ties retain the original date. A volume record uses one session, while weekly volume includes every completed set across that week. Four sets of 25 reps at 60 lb contribute 6,000 lb. Assisted lifts use assistance and reps instead of volume.

### Personal goals and milestones

In **Progress → Personal goals**, choose **New goal**. Give the goal a name, select workouts, sets, cardio minutes or distance, and choose a start date and optional deadline. LiftFolio counts completed activity through today, including both boundary dates. A distance goal keeps the unit you chose. You can edit or remove a goal with the pencil. You can keep up to 20 personal goals alongside the existing weekly goals.

In **Milestones**, choose **Edit streak** to set a target of 1–7 training days per Monday–Sunday week. The default is one day. Several visits on one day count once toward the streak. Rest days are fine, and the current week stays open through Sunday. **View badges** shows six milestones earned from completed workouts, distinct days and consecutive weeks. Changing the target or editing history recalculates these results. You can also turn on the Milestones card in Customize Home.

### Private measurements and photos

In **Progress → Body measurements**, choose **Log measurements**. Pick a date first, then enter any combination of body weight, waist, hips, chest, upper arm and thigh measurements or choose **Add photo**. Each date has one editable entry. Use **Measurement history** to switch between trends and open saved dates. Charts use your default weight system and each entry keeps the original units.

You can keep up to 12 optional progress photos, one per date. LiftFolio resizes each picture in the browser and saves a compressed JPEG with the private account log. Keep the original separately. Values are collapsed on Progress and saved photos appear only when you choose **View photo**. Friends and challenges do not receive these records. JSON backups and device recovery copies include them and may retain deleted photos. Keep backups private. The workout CSV excludes these records.

### Training insights

In **Progress → Training insights**, select **Weekly** or **Monthly**. The report follows the selected calendar date. The arrows move both together. A completed period compares with the entire preceding week or month. An unfinished period compares days through today with the same number of days in the preceding period, capped at its end. Drafts, planned sets and future sessions are excluded.

- **Exercise trends** compares each exercise’s latest result in the report with its preceding tracked session, even when that session falls before the report. The comparison uses the set selected for progress in the current tracking phase. Multiple changed measurements stay neutral. The same result on at least three consecutive training dates for that exercise flags a possible plateau. Logging twice in one day adds only one date.
- **Group frequency** uses current strength exercise memberships, including custom groups. Each group gets one day per training date and all its completed sets. Groups can overlap. A gap appears after 14 days without training a previously active group if another group was trained during that time. Breaks reset these signals.
- **Show progression ideas** is off by default. The preference syncs with the private log. Ideas appear for eligible exercises in the current report and on individual charts. They leave routine targets and workout entries untouched. LiftFolio calculates insights on the device from the signed-in log.

Open **Training summary** below the dashboard to compare custom periods. The searchable exercise and cardio charts still show detailed sessions and existing comparisons by training phase and load.

## Recover interrupted workouts

While an open workout is saving, LiftFolio keeps a temporary draft in this browser for the signed-in account. If the app closes early, reopen it in the same browser or Home Screen app with internet access. If the draft differs from the cloud copy, review the edits and choose which draft to keep. You can download the device copy first. Recovery depends on available browser storage. It does not include live sensor readings or cardio forms you have not submitted.

During a workout, select **Undo** beside a removed set to put it back in its original position. This works for the latest removal per exercise while that workout screen stays open.

## Track cardio on your phone

In **Log cardio**, choose **Track outdoors** for GPS distance and time on eligible activities. Choose **Count steps** for an estimate from your phone’s motion sensors on a walk, jog, run or hike. Grant location or motion permission when prompted. Keep LiftFolio visible while tracking. A locked screen or a switch to another app interrupts sensor readings. When you finish, select **Use tracked totals** and review or adjust the entry before saving. You can also enter cardio results manually.

GPS filters small changes in position while you stand still. It can take several steps before the distance changes. LiftFolio requests that the screen stay awake for cardio only once a usable reading arrives. After 30 seconds without a usable GPS or motion reading, it stops listening and releases that request. **Retry tracking** continues with the totals you already have. Choose **Use tracked totals** to review or adjust a partial recording, or **Enter manually** if tracking never started.

LiftFolio processes coordinates and motion readings on your phone. Only the reviewed totals from tracking are saved to Firestore as part of your cardio entry. If another device closes the workout while you are tracking, choose **Save separately** to keep the cardio entry.

After a workout with your iPhone locked, choose **Import Steps** in the cardio form. Choose the time window, launch the **Liftfolio Import Steps** shortcut, then paste and review the total before saving. The shortcut reads Apple Health on the iPhone. [iPhone setup](public/shortcuts/setup.html)

## Install and use reminders

On iPhone, open the site in Safari and use **Share → Add to Home Screen → Add**. Enable **Open as Web App** if prompted. In Chrome on iPhone, use **Open in Safari** when offered or copy the link to Safari. On Mac, use **File → Add to Dock** in Safari. [iPhone instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) · [Mac instructions](https://support.apple.com/en-us/104996)

To schedule a weekly workout reminder, choose **Settings → Workout reminder**, pick a day and time, and select **Download reminder**. Open the `.ics` file in your calendar, confirm the event and manage its alerts there.
