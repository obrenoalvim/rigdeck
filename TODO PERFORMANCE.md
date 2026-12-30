# TODO PERFORMANCE

> Last updated: 2026-12-16

## Context
- **Stack:** Node 24.11, Fastify 5 + @fastify/static 10, TypeScript 5 (tsc to `dist/`), vanilla ES modules front-end with no bundler, PowerShell 5.1 helpers (`scripts/*.ps1`, persistent `ps-worker.ps1`).
- **Kind:** LAN web app (phone and PC window) + local API that drives Windows.
- **How to measure:**
  - Page load: chrome-devtools headless, "Fast 4G" + 844x390 mobile, `performance.getEntriesByType('navigation')[0].loadEventEnd`, 5 runs, median. Cold = reload with cache ignored, warm = normal reload.
  - API latency: 7 fetches per route against `127.0.0.1:4321`, median.
  - Idle cost: `TotalProcessorTime` of the server and its child processes over 30 s.

## Baseline
| Metric | Value | Measured with | Date |
|---|---|---|---|
| Deck load, cold (median) | 1366 ms, 30 requests, 220 KB | chrome-devtools, Fast 4G | 2026-12-16 |
| Deck load, warm (median) | 1351 ms, 27 requests revalidated (304) | chrome-devtools, Fast 4G | 2026-12-16 |
| `deck-hotkey.ps1` idle CPU | 1156 ms / 20 s (5.78% of a core), always on | standalone run, dummy parent | 2026-12-16 |
| `/api/stats` | 155 ms (150 ms is a deliberate CPU sampling wait) | fetch x7 | 2026-12-16 |
| `/api/audio/voice` | 713 ms (mixer only, preloaded in background) | fetch x7 | 2026-12-16 |
| CPU per polled call | stats 20 ms, now-playing 22 ms, running 9 ms, active-window 9 ms, version 6 ms | process CPU delta, 10 calls | 2026-12-16 |

## Applied
| Change | Where | Before → After | Source |
|---|---|---|---|
| `modulepreload` for every deck module, so the import chain (4 levels) is fetched in parallel | `public/index.html` | cold 1366 → 1166 ms, warm 1351 → 1153 ms (spread ~30 ms) | https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/rel/modulepreload |
| Hotkey listener blocks on `MsgWaitForMultipleObjects` (hotkey message or server exit) instead of waking every 100 ms and calling `Get-Process` | `scripts/deck-hotkey.ps1` | idle 5.78% → 0.08% of a core (3 runs); live server 1422 → 47 ms CPU per 30 s; still fires on the hotkey and exits ~50 ms after the server | https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-msgwaitformultipleobjects |
| Compiled C# of the PowerShell helpers kept in `type-cache/`, named by the SHA-256 of the source, instead of running the compiler on every helper start | `scripts/type-cache.ps1`, `scripts/audio-lib.ps1`, `scripts/ps-worker.ps1`, `scripts/get-foreground-process.ps1`, `scripts/list-windows.ps1` | first answer after 5 idle minutes, medians of 5, alternating runs: active window 723 → 380 ms, process names 619 → 371 ms; warm answers unchanged at 12 and 19 ms | measured |
| Shortcut scan of the four Start Menu and Desktop folders: a compiled C# walker (`DirectoryInfo` plus a stack) replaces `Get-ChildItem -Recurse`, same paths and order; the Desktop has 37k items for 33 shortcuts. Uninstall keys read `GetValue` on the key already returned by `Get-ChildItem` instead of `Get-ItemProperty` | `scripts/shortcut-scan.ps1` (new), `scripts/get-programs.ps1`, `test/programs.test.ts` | whole script, warm disk cache, medians of 7 alternating runs: 1592 → 1080 ms, byte-identical output (178 entries). The first call after a boot took 7 to 15 s in the log; the gain there is not measured | measured |

## Tried, no gain
- None this pass.

## Pending Changes

### Long cache for static files with a version in the URL
- **Layer:** Network / Caching
- **Source:** https://web.dev/articles/http-cache
- **What:** Serve `public/` with `Cache-Control: max-age` and add the server version (`SERVER_VERSION`) as a query string on the module and CSS URLs, so a warm open skips the 27 revalidations.
- **Where:** `src/server.ts` (fastifyStatic options), `public/index.html`, `public/config/index.html`, every `import` path.
- **Expected gain:** warm load 1153 ms → roughly the single HTML round trip, since today 27 of 30 requests are 304s queued 6 at a time.
- **How to measure:** same warm procedure as the baseline.
- **Risk:** without the version in every URL, `location.reload()` after an update can keep old JS from cache. Needs every import touched or a service worker.
- **Effort:** Medium

### Request log grows forever
- **Layer:** Data / I/O
- **Source:** measured: `server.log` is 31 MB with 519k request lines since 2026-08-12, about 1 line per second while a deck is open.
- **What:** Log only errors and slow requests (for example >= 1 s) in `onResponse`, or rotate the file.
- **Where:** `src/server.ts:144` (`onResponse` hook), `run-hidden.vbs` (`>> server.log`).
- **Expected gain:** disk writes and file growth drop by ~99%; CPU gain is small.
- **How to measure:** log size per hour with a deck open.
- **Risk:** less history for debugging; product call.
- **Effort:** Low

### Gzip/brotli for static files
- **Layer:** Network
- **Source:** https://github.com/fastify/fastify-compress
- **What:** Register `@fastify/compress` (new dependency) or serve precompressed files with `@fastify/static`'s `preCompressed`.
- **Where:** `src/server.ts`
- **Expected gain:** cold transfer 220 KB → about 60 KB. On a LAN the time gain is small; load time here is bound by round trips, not bytes.
- **How to measure:** cold procedure above, compare transferred KB and load.
- **Risk:** new dependency or a build step.
- **Effort:** Low

### `/api/audio/voice` takes ~700 ms
- **Layer:** Compute
- **Source:** measured
- **What:** Find what the Clownfish status check spends 700 ms on and cache the "running / not running" answer for a few seconds.
- **Where:** `src/lib/audio.ts` (voice status), `scripts/send-voice-effect.ps1`
- **Expected gain:** mixer Voz tab refresh 713 ms → under 50 ms.
- **How to measure:** fetch x7 median.
- **Risk:** stale status for a few seconds after opening or closing Clownfish.
- **Effort:** Low
