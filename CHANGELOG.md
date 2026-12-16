# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Music widget controls: previous, play/pause and next on the Wide and Large
  sizes, plus a time bar on the Large size that you can tap to jump
  (`POST /api/media/seek`). The reported position now accounts for the time
  since Windows last updated it.
- Status bar choice and default weather city are saved in the profile and
  follow every device, with a "Só neste aparelho" option for the status bar
  (`GET/PUT /api/profiles/prefs`).
- Profiles: separate sets of buttons, each with its own theme, switched for
  every device at once (`/api/profiles`). A button or folder can be copied to
  another profile from the deck's right-click menu.
- QR codes to connect a phone, in the editor settings (`GET /api/connect`).
- Site buttons named after the page title when the URL is typed. The server
  only fetches public addresses (`GET /api/link-meta`).
- Themed confirmation dialog instead of the browser's `confirm()`.
- Weather city search with suggestions, saved with coordinates so a city with
  the same name elsewhere is never picked (`GET /api/widgets/weather/cities`).
- Clock widget in any time zone.
- Optional FPS reading from RivaTuner Statistics Server in the status bar
  (`GET /api/fps`).
- Live sync: a new `GET /api/events` server-sent-events stream pushes
  `presets-changed` to every open device, so an edit on one phone shows up
  on the others right away.
- Stateful buttons: a launcher can follow a state source (OBS mic muted,
  OBS recording, OBS live, Windows mic muted, Windows sound muted) and
  light up with its own icon and color while the state is on. The server
  reads the states every 2 s only while someone is connected. New
  `GET /api/states` route.
- Wait between steps: each step can wait a number of seconds before it
  runs (`delayMs`, capped at 60 s), so a multi-action can open Discord,
  wait 3 s, then open the game.
- Double tap: a launcher can have a second list of steps for a double tap
  (`doubleSteps`, `POST /api/presets/:id/run?variant=double`). Holding
  still closes what both lists opened.
- Icon editor: upload your own image (resized to 128 px in the browser),
  pick a background color and put the title at the bottom, at the top or
  hide it.
- Live icon: a tile can show a live value over its icon (CPU %, RAM %,
  free disk, clock).
- Deck on the PC: Ctrl+Alt+D opens or hides a small always-on-top
  RigDeck window on the PC itself, like Elgato's Virtual Stream Deck.
- Screen preview: a 🖥️ button in the media bar opens a screenshot of each
  monitor (JPEG, captured on demand, nothing stored) so you can check the PC
  from your phone. New `GET /api/screens/:index` route. Needs the `scripts`
  folder excluded from Windows Defender, whose AMSI flags screen-capture
  PowerShell.
- Right-click menu on the deck: on a tile (run/open, edit, pin, duplicate,
  remove) or on the background (add programs, add disk folder, new folder,
  new shortcut), using the same flows as the CONFIG panel.
- Program picker (inspired by WinDock): searchable catalog of Start Menu
  apps, Steam and Epic games with icons, category tabs and multi-select.
  "ADICIONAR PROGRAMAS" creates one shortcut per checked program in the
  open folder; a 🔍 button on each launch step picks a single one.
- Disk browser (drives, Desktop/Documents/Downloads, editable path bar) for
  "PASTA DO DISCO" and for finding any .exe/.lnk outside the catalog.
  New `GET /api/fs/roots` route.
- Claude Code 5h/weekly usage tiles in the status bar, read directly from
  Anthropic's OAuth usage API (account-wide, self-refreshing) with the
  claude-hud plugin's snapshot as fallback for machines with no usable
  Claude Code credentials.
- A "Barra de status" picker in the CONFIG panel to choose which stat
  tiles (CPU/RAM/disk/Claude) show.

### Changed
- A step that is not fullscreen keeps the program's own window size: it is
  restored if minimized and only moved, centered, when it is on a different
  monitor. Before, the window was stretched to the whole monitor.
- Buttons are added only in the editor. The deck's right-click menu now has a single "Adicionar botão…" entry, and the editor's "Programa ou jogo" lets you pick several programs at once and uses the native Windows folder dialog on the PC.
- The sound mixer loads in the background after the deck opens, so its tabs show up right away.
- Button editor redesigned like the Stream Deck app: keys on the left, searchable action list, properties of the selected key, autosave. Opens at `/config/` from the ⚙ button; the old CONFIG panel is gone.

### Fixed
- Stat tile visibility no longer gets permanently stuck hidden by a stale
  localStorage whitelist — now stores hidden tiles instead of shown ones,
  so new/returning tiles default to visible.
