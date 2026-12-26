# TODO IMPROVEMENTS

> Last updated: 2026-12-16

## Pending Changes

### Hold to close ignores the alternate action
- **Category:** Bug / Product
- **Flagged by:** QA, PO
- **What:** `POST /api/presets/:id/kill` closes the programs of `steps` and `doubleSteps`, never the ones in `altSteps`.
- **Where:** `src/server.ts`, kill route.
- **Why:** A program opened by the alternate side of a button stays open after holding it.
- **Risk:** When the two sides use different programs, closing both may end one the user opened by hand. Needs a decision.
- **Effort:** Low

### Picker: mark programs already on the deck / skip duplicates
- **Category:** Feature
- **Flagged by:** UX, PO
- **Source:** WinDock's picker behavior; code read of `public/picker.js`, `createMany` in `public/editor.js`
- **What:** Programs that already have a launcher preset show a "NO DECK" badge in the picker, and "ADICIONAR PROGRAMAS" skips duplicates instead of creating a second tile.
- **Where:** `public/picker.js` (row render), `public/editor.js` (`createMany`)
- **Why:** Re-opening the picker next week, nothing tells you what you already added.
- **Risk:** Needs a rule for "same program" (first step target match) — product call.
- **Effort:** Low

### Picker: bulk-add into a new folder
- **Category:** Feature
- **Flagged by:** PM, UX
- **Source:** code read
- **What:** After multi-select, offer "criar pasta com estes" so 8 games become one folder tile instead of 8 loose tiles.
- **Where:** `public/editor.js` (`add-programs` handler)
- **Why:** Adding many programs clutters the root grid.
- **Risk:** Changes the add flow; choose default (loose vs folder).
- **Effort:** Low

### npm audit: fastify / fast-uri advisories (transitive)
- **Category:** Dependency
- **Source:** `npm audit`, 2026-09-12
- **What:** `fastify@5.11.3` has 2 moderate advisories (schema validation bypass via root primitive coercion mismatch, X-Forwarded-* spoofing under trustProxy hop-count). Its transitive `fast-uri` (via `@fastify/ajv-compiler`/`ajv`) has several high SSRF/host-confusion advisories in URI parsing. `npm audit fix` resolves both by bumping `fastify` within its `^5.0.0` range.
- **Where:** `package.json` (`fastify` dependency), `node_modules/fastify`, `node_modules/**/fast-uri` (transitive)
- **Why:** Neither looks practically exploitable here: RigDeck doesn't set `trustProxy` (X-Forwarded spoofing needs it) and doesn't declare any Fastify route `schema` (see the schema-validation TODO below), so the AJV/fast-uri URI-parsing path they patch isn't in RigDeck's request path today. Still flagging per the "do not upgrade dependencies" instruction for this pass rather than running `npm audit fix` unreviewed.
- **Risk:** Low actual exposure given current usage; low-risk fix (`npm audit fix`, no major bump) once someone signs off.
- **Effort:** Low

### No CI workflow
- **Category:** Refactor
- **Source:** repo read — `.github/` only contains `screenshot.jpg`, no `.github/workflows/`
- **What:** `npm test` and `npm run typecheck` both pass cleanly and cheaply (~2-3s), but nothing runs them automatically on push/PR. CONTRIBUTING.md asks contributors to "run `npm test` before pushing" on the honor system only.
- **Where:** `.github/workflows/` (missing)
- **Why:** Adding a GitHub Actions workflow is infra, not a drive-by fix — wanted a human call on runner OS. The app itself is Windows-only (Win32 API via PowerShell), but the test suite's assertions didn't look OS-specific on read; that needs confirming on an actual Linux/`windows-latest` runner before picking one, not assumed.
- **Risk:** None to existing behavior; just automation scope creep for a "safe changes only" pass.
- **Effort:** Low

### Orphaned PowerShell child process on dev-server restart
- **Category:** Bug
- **Source:** code read, src/lib/audio.ts:143-171
- **What:** `startMeterStream()` spawns a resident `powershell.exe audio-meters-stream.ps1` process while the audio mixer's VU meter is subscribed. It's only killed via `subscribeMeters()`'s returned unsubscribe (SSE `close`/`error`) or when the process exits on its own. There's no `process.on('SIGINT'/'SIGTERM', ...)` handler in `src/server.ts` to kill it on shutdown.
- **Where:** `src/lib/audio.ts:136-171`, `src/server.ts` (no shutdown hook currently)
- **Why:** `npm run dev` (tsx watch) sends a programmatic SIGTERM to the old process on file change, not a console Ctrl+C — child processes in a different process group don't get that signal automatically. If the mixer was open when a dev restart happens, the old `powershell.exe` can be left running indefinitely.
- **Risk:** Low blast radius (dev-only edge case, self-limiting since ref-count means at most one leaked process per restart-while-mixer-open), but a graceful-shutdown handler touches process lifecycle — wanted a human call on whether to add `app.close()` + explicit `meterProcess?.kill()` on SIGINT/SIGTERM, or leave as is since it's dev-only.
- **Effort:** Low

### No Fastify route schema validation
- **Category:** Refactor
- **Source:** web research — Fastify 5 best practices (AJV-based route schemas are the framework's core perf/safety feature; RigDeck's routes validate manually and inline instead)
- **What:** None of the routes in `src/server.ts` declare a Fastify `schema` (body/querystring/params JSON Schema). Validation is done ad hoc per-handler (e.g. `fsFolderPathError`, manual `if (!name)` checks). Fastify's AJV-based schema validation would reject malformed bodies before the handler runs, and is also faster (fast-json-stringify for responses).
- **Where:** `src/server.ts` (all ~30 routes)
- **Why:** Touches the public contract of every route (error shape/timing changes on invalid input) — worth doing deliberately, not as a drive-by edit, and the project's stated minimalist philosophy ("sem abstração que o projeto não precisa") means this may not be worth the added schema boilerplate for a single-user local tool. Flagging as a considered option, not a recommendation.
- **Risk:** Behavior change on every route; medium effort for the payoff on a trusted-network single-user tool.
- **Effort:** High

### Dependency updates available
- **Category:** Dependency
- **Source:** `npm outdated`
- **What:** `tsx` 4.23.11 → 4.23.12 (patch, safe). `typescript` 5.9.3 → latest is 7.0.2 (major jump — TS went to a new major versioning scheme; needs a compat check before bumping, not a drop-in). `@types/node` 22.20.1 → latest 26.2.0 (major, should track the `engines.node >=20` constraint rather than jumping straight to latest types).
- **Where:** `package.json`
- **Why:** `npm audit` shows 0 vulnerabilities, so this is routine hygiene, not urgent. TypeScript's major bump in particular needs a manual look at breaking changes before touching `tsconfig.json`.
- **Risk:** Low for the tsx patch; unknown for the two major bumps until changelogs are checked.
- **Effort:** Low (tsx) / Medium (typescript, @types/node)

### Editor /config/: properties beside the keys on wide screens
- **Category:** UI-UX
- **Flagged by:** UX, UI, PM
- **Source:** headless run at 1366x768; Elgato made its property inspector resizable to show more without scrolling ([release notes](https://www.softpedia.com/progChangelog/Stream-Deck-Changelog-259226.html))
- **What:** At >= 1200px use three columns (keys | properties | actions) instead of putting the properties under the keys. Keys and the open key's properties stay on screen together.
- **Where:** `public/config/config.css` (`.pe-main` grid areas, new `@media (min-width:1200px)`)
- **Why:** Today the properties start at y=540, so every edit means scrolling down and back up to pick the next key, while ~400px between the columns sits empty.
- **Risk:** Layout change; check 1024-1200px and the landscape phone rule.
- **Effort:** Low

### Editor /config/: phone shows the properties far below 15 empty slots
- **Category:** UI-UX
- **Flagged by:** UX, UI
- **Source:** headless run at 500x844
- **What:** On narrow screens (4 columns) pad the empty slots only to complete the last row (today 15 slots leave a ragged 3-slot row) and scroll the properties into view when a key is tapped, or open them as a bottom sheet like the actions list.
- **Where:** `public/config/canvas.js` (`renderKeys` total), `public/config/main.js` (`onSelect`)
- **Why:** Tapping a key on the phone changes nothing visible: the properties start around y=640, below the fold.
- **Risk:** Behavior choice (scroll vs sheet); the deck page has its own per-page counts, keep both consistent.
- **Effort:** Low

### Editor /config/: reorder keys on touch
- **Category:** UI-UX
- **Flagged by:** QA, UX
- **Source:** code read of `public/config/canvas.js` (native HTML5 drag and drop, which mobile browsers do not fire on touch)
- **What:** Add "mover para a esquerda/direita" buttons in the properties head, or pointer-event drag like `public/tile-drag.js` on the deck.
- **Where:** `public/config/inspector.js`, `public/config/main.js` (`moveKey` already exists)
- **Why:** On the phone there is no way to change key order in the editor.
- **Risk:** New control in the inspector; pick buttons vs drag.
- **Effort:** Low (buttons) / Medium (drag)

### Editor /config/: name new Site keys from the URL
- **Category:** UI-UX
- **Flagged by:** UX, PO
- **Source:** headless run: adding "Site" creates a key named "Site" with a monogram "S"; typing the URL leaves the name as "Site"
- **What:** When the step target changes and the key name is still the action default ("Site"), set the name from the host (`youtube.com` -> "YouTube" via a capitalized second-level domain).
- **Where:** `public/config/step-fields.js` (target `change`), or `public/config/main.js` (`save`)
- **Why:** Every site key today needs two edits (URL and name), and a deck full of "SITE" tiles is unreadable.
- **Risk:** Must not overwrite a name the user typed; only replace the exact default.
- **Effort:** Low

### House rules: comments left in server code and scripts
- **Category:** Refactor
- **Flagged by:** Dev Pleno (house-rules: zero comments)
- **Source:** `grep` on 2026-12-16
- **What:** Remove the ~39 comments in `src/` (mostly `src/lib/stats.ts`) and the ~170 `#` lines in `scripts/*.ps1`. The front end (`public/`) is already clean.
- **Where:** `src/lib/*.ts`, `scripts/*.ps1`
- **Why:** House rule. Mechanical work, a good fit for legwork.
- **Risk:** `.ps1` files embed C# in here-strings with `//`, and PowerShell has `#Requires` and `<# #>`; a blind regex can break them. Run the scripts' tests after.
- **Effort:** Low

### House rules: UI without a framework
- **Category:** Refactor
- **Flagged by:** Arquiteto (house-rules: always a framework, never manual DOM)
- **Source:** whole `public/` is vanilla `document.createElement`
- **What:** Move the deck and the editor to a framework (the owner's web stack is React 19 + Vite 8).
- **Where:** `public/**`
- **Why:** House rule; the editor alone has ~1.7k lines of manual DOM.
- **Risk:** Large rewrite and a build step for a LAN tool that works today.
- **Effort:** High

### House rules: theme colors in hex with solid borders
- **Category:** UI-UX
- **Flagged by:** UI (house-rules: OKLCH palette, borders with alpha)
- **Source:** `public/style.css` theme blocks (`--edge: #2b3038` and 8 themes)
- **What:** Rewrite the theme tokens in `oklch()` with matching lightness, and `--edge` as a translucent color.
- **Where:** `public/style.css` (`:root` and `[data-theme=...]` blocks)
- **Why:** House rule; translucent borders blend with every theme background.
- **Risk:** Visual change on all 8 themes; contrast needs a check per theme.
- **Effort:** Medium

### Editor settings show Claude toggles with no Claude data
- **Category:** UI-UX
- **Flagged by:** UX (rule: no option that does nothing)
- **Source:** the old CONFIG panel hid "Claude 5h" and "Claude semanal" when `/api/stats` had no `claude`; `/config/` always shows them.
- **What:** In `public/config/main.js`, fetch `/api/stats` once and skip the two Claude toggles when `claude` is missing.
- **Where:** `public/config/main.js` (stat toggles loop)
- **Why:** Users without claude-hud see two toggles that never show anything.
- **Risk:** None for the owner, who has the data.
- **Effort:** Low

## Notes

Baseline before this cycle: `npm run typecheck` clean, `npm test` 73/73 passing, `npm audit` 0 vulnerabilities. Codebase is unusually well-documented (rationale comments on nearly every non-obvious decision) and defensive already — most of the obvious "safe fix" categories (dead code, missing tests on pure functions, a11y gaps) came up empty on this pass. No safe changes were applied this cycle; everything found needed a judgment call, so it's queued above instead.

### 2026-09-12 pass

Found the working tree already carrying an uncommitted, functionally-complete feature (long-press-to-kill on file-browser tiles: `public/grid.js`, `src/lib/executor.ts` `killByPath`, `src/server.ts` `POST /api/fs/kill`) — left it as-is (not mine to add or revert per this pass's scope) but added the missing test coverage for it, since that part was a shipped-but-untested code path:
- `test/executor.test.ts`: unit test for `killByPath`'s non-`.exe` branch (pure, no process spawned).
- `test/server.test.ts`: `POST /api/fs/kill` 400-without-path and ok:false-for-non-.exe-target cases, mirroring the existing `/api/fs/open` test's pattern of only covering the side-effect-free branches.

Also found both READMEs (`README.md`, `README.pt-BR.md`) undocumented for 2 of the 5 `PresetStep` types (`sound`, `obs` — only `launch`/`cmd`/`key` were described) and missing the audio mixer, OBS control, and file-folder browsing entirely from the Features list, despite all three being shipped and tested. Fixed both files' step-type and Features sections to match `src/types.ts` and the actual `public/*.js` modules.

`npm audit` now shows 2 vulnerabilities (0 at the last pass) — queued above rather than fixed, since fixing means bumping `fastify` and this pass's scope excludes dependency upgrades.

Baseline after this cycle: `npm run typecheck` clean, `npm test` 76/76 passing (73 + 3 new).

### 2026-09-23 pass (3 cycles, Claude usage-tiles feature review)

Target this pass was the Claude 5h/weekly usage tiles feature shipped earlier
in the same session (`src/lib/stats.ts`, `public/status.js`, `public/editor.js`,
`public/state.js`) — new code from this session, not yet reviewed by this
skill. Researched locally (read the claude-hud plugin source on disk for the
`usage-snapshot.json` schema) instead of web search, since the exact source
was available and more precise than a search result.

**Cycle 1 — correctness/testability:**
- `src/lib/stats.ts`: extracted `isSnapshotStale(updatedAtMs, nowMs)` as an
  exported pure function out of `getClaudeSessionStats` (same pattern as the
  existing `cpuPercentFromSamples`) so the 15-minute staleness boundary is
  unit-testable without depending on the real clock or a snapshot file on disk.
- `test/stats.test.ts`: added 4 tests for `isSnapshotStale` — fresh, just past
  the boundary, exactly at the boundary (inclusive), and future timestamp
  (clock skew) treated as stale.
- `public/editor.js`: null-guard on `document.getElementById('stat-toggle-...')`
  in the CONFIG-panel wiring loop, so a future `STAT_KEYS` entry without a
  matching checkbox in `index.html` fails silently instead of throwing.
- `public/style.css`: `.stats:empty { display: none }` — if the user unchecks
  every stat tile, the bar no longer leaves an empty padded strip.

**Cycle 2 — docs (UX/PO: shipped-but-undocumented feature, same pattern as the
2026-09-12 pass):**
- `README.md`, `README.pt-BR.md`: "Live stats" bullet now mentions the Claude
  usage tiles and the CONFIG-panel picker; the `stats.ts` line in the repo-tree
  comment updated to say what it now covers.
- `CHANGELOG.md`: added an `[Unreleased] / Added` entry for both the usage
  tiles and the visibility picker (file was empty under `[Unreleased]`).

**Cycle 3 — UX (dead-option cleanup):**
- `public/status.js`: added `hasClaudeData()` (true once `/api/stats` has
  returned a non-null `claude` field at least once).
- `public/editor.js`: CONFIG panel now hides the "Claude 5h" / "Claude
  semanal" checkboxes when the user has no claude-hud snapshot at all,
  re-checked every time the panel opens — a user without claude-hud installed
  was previously shown two checkboxes that could never do anything.

Nothing sensitive surfaced on this target — no new entries added to the
Pending Changes list above (all queued items are unchanged from 2026-09-12).

Baseline after this pass: `npm run typecheck` clean, `npm test` 81/81 passing
(77 + 4 new). All changes above are uncommitted per this skill's rule.

### 2026-12-16 pass (3 cycles, button editor /config/ usability)

Tested on a copy of the presets (server on :4399) at 1366x768, 500x844 and 844x390. Applied, uncommitted:
- `public/config/config.css`: the deck's `html`/`body` rules in `style.css` (overflow hidden, fixed height, `transform` on body) leaked into the editor: on desktop the properties were cut off with no scroll, and with scrolling the `position:fixed` "+ Ação" button and sheets anchored to the body instead of the screen. Overridden for the editor page only. Also uniform 13px labels in rows and bottom padding so the floating button does not cover the last field.
- `public/config/main.js`: after adding an action, focus and scroll to the step's main empty field (URL, command, sound path). `reload()` no longer redraws while focus is inside the properties (the SSE echo of the editor's own POST was wiping focus mid-edit). Deleting a folder now deletes its descendants too (before, they stayed orphaned and invisible in presets.json) and Desfazer restores the whole tree. Escape also closes the actions sheet.
- `public/config/step-fields.js`: monitors numbered from 1, "+ Adicionar passo" instead of "+ Adicionar ação", clearer process placeholder.
- `public/config/index.html`: favicon link (removed a 404), hint copy mentions tapping an action.

