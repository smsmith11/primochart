# PrimoChart

PrimoChart is a static Home Screen web app for logging strength and cardio, reusing saved workouts, and tracking progress. It stores workouts, routines, and drafts in IndexedDB on the device. JSON backups let you transfer the log between devices.

## Preview on your Mac

Run this command from the folder containing `index.html`.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [PrimoChart on localhost](http://127.0.0.1:8765/) in Safari. Keep the same address and port when reopening a local log. On macOS Sonoma 14 or later, use **File → Add to Dock** to open it as its own app. [Apple’s Mac instructions](https://support.apple.com/en-us/104996)

Keep the preview server running until the app says **Offline ready**. If setup fails, reconnect to the preview and choose **Settings → Offline access → Retry offline setup**.

## GitHub Pages

PrimoChart is a static site. The Pages source is the root of the `main` branch. The manifest and service worker use relative URLs so the app can run under a project path such as `/primochart/`.

## Install on iPhone

Open the HTTPS address in Safari. Tap **Share → Add to Home Screen**, turn on **Open as Web App** if shown, then tap **Add**. Open PrimoChart from its new icon while connected and wait for **Offline ready**. [Apple’s iPhone instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)

If you start in Chrome on iPhone, choose **Open in Safari**. If the browser blocks the switch, use **Copy link** and paste it into Safari. You can also use **Share → Add to Home Screen** in Chrome. [Google’s iPhone instructions](https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DiOS&hl=en)

## Check the installed app offline

1. With **Offline ready** visible, enable Airplane Mode and make sure Wi-Fi is off.
2. In PrimoChart, start a workout, add Bench press, enter a weight and completed reps, and tap **Finish workout**. Wait for the save confirmation.
3. Close PrimoChart from the app switcher. Leave Airplane Mode on and reopen it from its Home Screen icon.
4. Open **History** and verify that the workout and each set are present.

## Backups

Use **Settings → Export backup** and save the JSON in Files or another location you can access from both devices. Use **Import backup** on the other device, review the counts, and restore. Restore makes the imported log active and keeps the previous local log under **Local recovery copies**. Browser and installed-app storage are device-specific, so move any data already logged through a backup.
