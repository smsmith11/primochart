# LiftFolio Phase 7.8 performance comparison

The largest improvements came from doing less work when only one item changed. At 5,000 workouts, preparing a change to the preferred weight unit took **0.027 ms**, down from **84.460 ms**. Opening the history rows for one exercise took **0.220 ms**, down from **4.032 ms**. Full saves, cold downloads and imports still process the entire log.

## Method

The starting point is [the release audited in Phase 7.1](https://github.com/smsmith11/primochart/commit/c0c4b698d687447c461c5bb8a12064c47976c0ea). I reran that version and Phase 7.8 with the same harness on macOS arm64 using Node v26.15.0. Each cell shows the median of three process runs. Each run used two warm-ups and seven timed samples per operation. The original audit used a different harness, so its historical timings are separate from this comparison.

Each fictional daily workout has six lifts at 60 lb and four matching sets of 25 reps. Every fifth workout day includes a 15-minute run. Dates end on December 26, 2026. The scenarios use the app’s own calculation, validation and serialization functions. These times exclude fixture creation, disk access, network latency and browser rendering. They do not predict physical iPhone performance.

## Calculation time

Values are **Phase 7.1 → Phase 7.8 in milliseconds**. Small differences can reflect runtime variation.

| Operation | 100 workouts | 1,000 workouts | 5,000 workouts |
|---|---:|---:|---:|
| Home records | 0.497 → 0.376 | 4.319 → 2.663 | 25.748 → 15.413 |
| History and calendar | 0.147 → 0.148 | 0.951 → 0.939 | 4.701 → 4.612 |
| Progress records and weekly totals | 0.437 → 0.379 | 3.440 → 2.565 | 19.839 → 18.512 |
| Weekly insights, trends and group counts | 0.371 → 0.322 | 2.903 → 2.227 | 14.629 → 10.772 |
| One exercise’s History rows | 0.074 → 0.019 | 0.811 → 0.083 | 4.032 → 0.220 |
| Running distance chart data | 0.043 → 0.038 | 0.249 → 0.261 | 1.223 → 1.015 |
| Draft save preparation | 0.067 → 0.058 | 0.028 → 0.032 | 0.062 → 0.062 |
| Preference-only save preparation | 1.987 → 0.048 | 17.096 → 0.017 | 84.460 → 0.027 |
| Full save preparation | 1.814 → 2.041 | 15.773 → 17.265 | 84.577 → 84.826 |
| Cold log verification and decoding | 1.387 → 1.418 | 11.817 → 11.587 | 63.710 → 63.541 |
| Draft update with confirmed history | 0.134 → 0.027 | 0.493 → 0.041 | 2.397 → 0.082 |
| Backup import | 1.409 → 1.354 | 12.590 → 12.451 | 65.972 → 67.049 |

**Phase 7.8 change.** Converting a whole measurement now skips decimal string splitting and scale calculation. The exact unit fraction is unchanged. At 5,000 workouts, the same benchmark against [Phase 7.7](https://github.com/smsmith11/primochart/commit/e64ab97ec053355a39f24fa3833c2e39d892edf8) measured 23.601 ms for Progress and 16.197 ms for weekly insights. Those times fell to 18.512 ms and 10.772 ms. Some full saves were slower, especially at 1,000 workouts. The larger-history improvements apply mainly to incremental operations.

## Correcting an early workout

Here each exercise has four **individual** sets. Changing the oldest workout’s note to a longer value changed the following UTF-8 payloads.

| Workouts | Phase 7.1 pages | Phase 7.1 bytes | Phase 7.8 pages | Phase 7.8 bytes |
|---|---:|---:|---:|---:|
| 500 | 12 | 2,836,023 | 1 | 181,526 |
| 1,500 | 36 | 8,508,023 | 1 | 181,526 |
| 2,000 | 48 | 11,344,023 | 1 | 181,526 |

These are changed log payloads in each version’s native format. They exclude Firestore metadata, transport overhead and billed usage. The **first history edit on a legacy log** can rewrite many pages as records move to stable boundaries. A separate regression test checks a preference change, interruption before the new manifest takes effect, successful migration, another edit, and a complete backup round trip. Replacing a whole log and editing very large records can still change multiple pages.

## Application JavaScript

Both Vite builds used the same lockfile and defaults. Each emitted JavaScript asset is gzip-compressed individually. Static dependencies are counted once in the first applicable group. Reports and examples are incremental groups. Other files include deferred features and the health import worker. CSS, images, fonts and the root service worker are excluded.

| Group | Phase 7.1 bytes | Phase 7.8 bytes |
|---|---:|---:|
| Sign-in and initial dependencies | 120,067 | 113,282 |
| Private app and additional dependencies | 210,308 | 206,163 |
| Reports | 52,851 | 60,762 |
| Mini tutorial examples | 6,934 | 7,623 |
| Other JavaScript | 53,270 | 75,325 |
| **All JavaScript** | **443,430** | **463,155** |

Startup JavaScript fell **5.65%**. The combined first two groups fell **3.3%**. Total JavaScript grew **4.4%**. The release test separately logs the sizes of scripts requested by Chromium at sign-in and checks that authenticated screens stay deferred.

## Charts and cardio

- The audit’s 25-rep and 119-rep charts were 530 and 2,222 pixels tall. The current detail chart is 233 pixels tall across those values, with seven axis labels for both.
- At 1,000 paired sessions, the old chart produced a 38,082-pixel SVG. At a 320-pixel chart width the current SVG stays 320 pixels wide. The layout selects at most ten positions including neighboring points. An empty scroll track preserves access to all sessions.
- Alternating simulated GPS positions four meters either side of a fixed location once a second for a minute produced 480 meters of false movement before and zero after. Real routes, sensor accuracy, battery use and physical iPhone behavior require separate testing.

## Reproduce the measurements

Use the installed dependencies and a Node version supporting native TypeScript stripping and `import.meta.main`. From the repo root run `pnpm benchmark` for JSON, or `pnpm benchmark:bundle` for a local build with a module manifest. The deployment build does not need that manifest. Neither benchmark connects to a live account or starts a server.

For the historical comparison, use a trusted local copy of the linked Phase 7.1 revision with the same dependencies. Copy `tests/benchmark.mjs` and `tests/legacy-state.mjs` to its tests directory and run `node tests/benchmark.mjs --phase-7-1` there. The flag uses the former exercise screen’s full-history filter. Run each version three times in separate processes. Build both with `pnpm exec vite build --manifest` and run `node tests/bundle-size.mjs dist /path/to/previous/dist` in the current checkout to see byte deltas.

The automated tests assert correct results, page boundaries, and loading behavior. Timings are diagnostic so differences between machines do not turn into release failures.
