# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Program shortcuts widget: big buttons with the keys of the program in focus on the PC. Browsers (new, close, reopen and switch tabs, reload, find), VS Code, Explorer, and Copy, Paste, Undo, Redo, Save and Select all for other programs. Nothing closes a whole program, shuts down or deletes files. The phone checks the program in focus before sending a key and says so when it changed.
- Local servers widget: the development servers open on the PC, with port and program. Open here shows the site you are building on the phone, when the server is open on the network. Stop asks first and checks that the program is still the same. Show all ports lists the rest.
- Shut down later widget: the PC shuts down, sleeps or locks after 1 minute to 12 hours. The countdown is one for all devices. One minute before, a notice on every open deck has Cancel and 15 more minutes. If the PC slept past the time or the server stopped, nothing runs.
- Keyboard in the Touchpad panel: type on the phone and the text goes to the program in front on the PC, with Esc, Tab, Enter, arrows and Ctrl, Alt, Shift and Win for the next key. What you type never goes to the log.
- Background photo for the deck, chosen in the editor settings on each device, with a slider to darken it. The photo stays on the device and never goes to the PC.
- Files from the PC to the phone: put them in `Downloads\RigDeck\Para o celular` and download them from the Send to PC panel. The phone only sees what is directly in that folder.
- Send to PC now takes photos and files, up to 2 GB each, from the phone or by dragging into the panel. They land in `Downloads\RigDeck`, never overwrite anything and are never opened by themselves.
- Volume widget: a button that is a slider. Drag up or down to change the volume of the PC, the microphone or one program, tap to mute, and hold for the panel. The volume never jumps when you touch it.
- Presentation widget: big Next and Back buttons, start, black screen and exit for the slides on the PC, with a timer that counts up or down. Taps that wait more than 2 seconds for the PC are dropped, so slides never jump later.
- Webhook action: send a GET or POST request from the PC, with an optional body and one header for a token. Addresses, bodies and tokens stay out of the log, and exporting a button that carries them asks first.
- Window action: minimize, maximize or restore, left or right half, next monitor, always on top and show desktop, for the front window or a named program. The deck itself, the desktop and the taskbar are never touched.
- Ready-made kits: six sets of buttons (music, daily life, streaming, study, games, PC control) created in one tap in the editor, with Undo. An empty deck links straight to them.
- Open program widget: search every installed program and game and open it from the phone without making a button. Shows the last ones opened on that device.
- Approve new devices: an option in the editor settings that makes every new phone or computer on the network show a 4-digit code and wait for your OK. The QR code in the settings lets the phone straight in, once, for 5 minutes. Remove a device at any time. Off by default; this PC always gets in.
- English interface: deck, widgets, editor and error messages. New devices follow the browser language; the ones already in use stay in Portuguese. Each device can choose Auto, Português or English in the editor settings.
- Battery widget: charge of the laptop and of the connected Bluetooth devices, lowest first, with an optional warning at 20%.
- Rest screen: after 1, 5, 15 or 30 minutes without a touch, the deck shows a big clock, the date, the weather and the song playing on a black screen. Per device, off by default; the first touch only brings the deck back.
- Lyrics in the Now playing panel, following the song line by line; tap a line to jump there. Off until you turn it on, because the song and artist names go to lrclib.net.
- Weather widget shows the feels-like temperature next to the current one, on the button and in the panel. The panel also has humidity, wind, the high and low of today, the chance of rain by hour and when to expect it.
- Scoreboard widget: points for 2 to 6 players, with undo, reset and a mark on who is ahead. Two devices can score at the same time.
- News widget: the latest headlines of an RSS or Atom feed. The PC fetches it at most every 10 minutes, only while a deck is open; open a story on the PC or on the phone.
- Touchpad widget: the phone becomes the mouse of the PC. One finger moves, a tap clicks, two fingers scroll or right-click, and a double tap and hold drags.
- Switch profile action: one button changes the profile on every open deck, alone or as a step of a bigger button.
- Site status widget: shows whether an address answers and how fast, with the last 20 checks. The PC checks it at most once a minute, only while a deck is open.
- Change many buttons at once in the editor: Ctrl or Shift+click, Ctrl+A or Select many, then move, color, duplicate or delete them together, with Undo.
- A button can switch between two actions: the first tap runs one, the next tap runs the other. Every device shows which side is on.
- Turn on another PC: a button that wakes a computer on your network (Wake-on-LAN).
- Ask before running: an option on any button, so a stray tap does nothing.
- Accent color: pick your own on top of any theme, per profile, always readable.
- Edit lock for one device: in Preferences, it stops moving, resizing, deleting and
  creating buttons by accident on that phone. Everything that runs keeps working.
- Interval training widget: work and rest sets with big numbers, sound cues and the right
  phase even after the screen was off.
- World clock widget: the time in up to 4 cities on one key, with the date and the
  difference to your local time in the panel.
- Text action: writes a saved text (up to 2000 characters) in the focused
  program, with an optional Enter at the end. The text never goes to the log.
- Close program action: asks every window of a program to close, like the X
  button, so unsaved work is never lost. Put it before a launch step to close the
  browser and open a game with one tap.
- Sound action: sets the volume of the PC or the microphone, mutes or unmutes it
  and switches the default device, alone or as a step of a bigger button.
- Game Time action: a ready-made button that closes a program, sets the volume
  and opens the game you pick.
- Automatic time: a button can run by itself at a set time on the days you pick,
  as long as the PC is on. Buttons with a Power step are left out on purpose.
- Take everything to another PC: one file with every profile, sounds and equalizer
  settings. Importing keeps a copy of what was there and leaves the schedules paused.
- Reminders widget: a text at a set time, once or every day, with sound on every open
  deck. A phone that wakes up to 1 hour late still warns you.
- Widget gallery: search by name, by what the widget does or by category.
- Send to PC widget: bring the text copied on the PC to the phone, only when you tap.
  A password marked as protected never leaves the PC.
- Open apps: tap an app, or one of its windows, to bring it to the front on the PC.
- Pomodoro times: choose the focus, the breaks and how many focuses come before the
  long break. They are saved in the button, the same on every device.
- Calendar widget: today on the button, the month and the Brazilian national holidays
  in the panel, worked out on the device.
- Performance widget: processor, memory or disk use on a button, with a chart of the
  last 2 minutes.
- Habits widget: mark what you did today, fix one of the last 7 days and see the
  streak of each habit.
- Hold the volume buttons of the media bar to keep turning the volume up or down.
- Rename a profile from the Profiles window.
- Export a single button or a folder with everything inside, and import it into
  another deck without replacing the buttons already there.
- A scheduled button that fails shows a message on every open deck, and the list
  in the editor settings tells when each one last ran and why it failed.
- List of scheduled buttons in the editor settings, with the next run of each one
  and a switch to pause them all.
- Brightness widget: see and change the brightness of each monitor from the
  phone, by DDC/CI or on the laptop screen.
- Automatic backups: one copy of the buttons per day, the last 14 kept, with a
  Restore button in the editor settings (`GET /api/backups`,
  `POST /api/backups/restore`).
- Note widget: free text saved with the button, the same on every device. The
  text never goes to the log.
- Draw widget: flip a coin, roll a die or pick a name from a list.
- Counter widget: a named number that goes up or down by 1, 5 or 10.
- Power action: lock the PC, turn the screen off, sleep, restart or shut down.
  Restart and shut down ask first and let programs with unsaved work hold it.
- Button search: the magnifier on the top bar, or the `/` key, finds a button by
  name or initials in any tab or folder and takes you to it.
- Send to PC widget: a text from the phone is typed in the focused program,
  copied to the PC clipboard or opened as a link (`POST /api/widgets/send`).
- Disk widget: free space of one drive on the button and all of them in the
  panel, with an alert color below 10% (`GET /api/widgets/disks`).
- Water widget: glasses of water today against a goal, back to zero every day.
- Currency widget: one currency in another, with the change from the previous
  business day. Daily rates from frankfurter.dev
  (`GET /api/widgets/currency?from=USD&to=BRL`).
- Duplicate button in the editor.
- When you add several programs at once, you can put them all in a new folder.
- Countdown widget: days left until a date, with an optional name.
- To-do widget: a short task list saved with the button, so every device sees
  the same list.
- Four themes: Floresta, Café, Neon and Cereja.
- Papel, the first light theme, for the deck and the button editor.
- Three more themes: Lavanda and Menta, both light, and Alto contraste, pure black with white text, visible borders and thick keyboard focus.
- Automatic theme: light or dark, following each device.
- Tabs: separate screens of buttons inside a profile, created with the `+` next
  to the tabs or in the editor. A tab can be renamed, reordered, given an emoji
  or opened by a program, and a button can be moved between tabs.
- Blue light filter widget: warms the whole PC screen with one tap, using the
  Windows color effect API instead of night light (`GET/POST /api/widgets/night-light`).
- CS2 widget sets up the game integration by itself, with no install button,
  and tells whether a defuse still fits with or without a kit, using the game's
  own bomb clock.
- Notifications widget: rotates through open apps with unread badges, a count
  in the window title or a flashing taskbar button, shows the text of the
  notifications kept by Windows, pulses on new ones and
  brings the app to the front. A closed notification stays hidden until that
  app has something new (`GET /api/widgets/notifications`). Requires
  Node.js 22.13 or newer.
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
- The program and game list loads about a third faster, with the same entries: the shortcut scan and the uninstall registry read skip the slow PowerShell cmdlets.
- PowerShell helper scripts keep their compiled C# in a `type-cache` folder, so a new helper process starts without compiling it again.
- Weather widget redesigned so nothing is cut: each size has its own layout, with the next hours beside the temperature on the wide one and today and tomorrow in two columns on the large one. The panel shows the city, the condition, a rain notice and feels-like, humidity and wind in separate boxes.
- The Sound mixer gets its channels through the live stream it already used for the level bars, instead of asking every 2 seconds. A volume changed on the PC shows up in about a quarter of a second, and the list is only redrawn when something changed.
- Opening the deck again no longer asks the server about files that did not
  change: only the page itself is checked.
- A step that is not fullscreen keeps the program's own window size: it is
  restored if minimized and only moved, centered, when it is on a different
  monitor. Before, the window was stretched to the whole monitor.
- Buttons are added only in the editor. The deck's right-click menu now has a single "Adicionar botão…" entry, and the editor's "Programa ou jogo" lets you pick several programs at once and uses the native Windows folder dialog on the PC.
- The sound mixer loads in the background after the deck opens, so its tabs show up right away.
- Button editor redesigned like the Stream Deck app: keys on the left, searchable action list, properties of the selected key, autosave. Opens at `/config/` from the ⚙ button; the old CONFIG panel is gone.

### Fixed
- Album cover shows up even when Windows sends it a moment after the song title.
- Holding a button that alternates between two actions now closes the program of both sides, not only the first one.
- Programs, their icons and their sounds work when the folder name has square brackets, like `Jogo [v1.2]`: they no longer vanish from the program list or lose the icon, and a sound no longer says "file not found".
- Holding a button to close what it opened works every time: a finger that rolls a little no longer cancels the hold, holding over the icon no longer starts dragging the picture, and letting go no longer opens the program again. Moving a button now needs a slightly longer drag.
- Clock with AM and PM, local servers with many ports and the battery notice no longer spill out of the small button.
- Games released recently on Steam show their cover on the button, in the games list, in the program picker and in the editor. Steam moved those pictures and the old address no longer has them.
- Renewing the Claude sign-in for the usage numbers no longer writes over a sign-in that Claude Code saved at the same moment.
- Sending a file over 2 GB, or a very small one, no longer leaves the phone screen on until you leave the deck.
- Site names with codes such as `&#8211;` in the title are read right when you add a site button.
- Game covers looked up at the same time are all remembered, instead of only the last one.
- The size shown while you drag the corner of a widget follows the interface language.
- The weather gives up after 10 seconds without an answer, and tries again later.
- A scheduled button that could not run because the monitors were not read shows the failure, instead of nothing.
- The deck no longer asks the PC which window is in front when no folder opens by program, and the Batteries panel stops reading while the page is hidden.
- Close program and Window find the program even with a stray space around its name, and maximizing a minimized window always maximizes it.
- Claude usage updates right when the 5-hour window renews, instead of showing the old percentage for up to 5 minutes.
- Weather tries again 30 seconds after a network failure instead of showing no data for 10 minutes.
- Weather uses the time zone of the city: hours, today, tomorrow and day or night icons are right for any place, and the panel shows the local time there when it differs from yours.
- Undo in the Scoreboard no longer takes points away after another device reset the game, a manual check in Site status no longer lands on an address you just changed, and news links with & in Atom feeds open the right page.
- One notification with an invalid character code no longer stops the list from being read.
- OBS buttons say that OBS is closed instead of showing a connection error.
- The mixer no longer jumps back to an old volume when an update from the PC arrives right after you move a control, an edited equalizer rule takes effect while its program is open, and a sound meter that fails to start no longer closes the server.
- The deck only opens or closes files inside a disk folder you put on it, and Back from a folder at the root of a drive goes to the drive.
- A hold interrupted by a call, a second finger or the screen turning off no longer closes the program, a tap followed by a hold runs only one action, and a key held down runs the button once.
- The editor keeps what could not be saved and tries again, saves when you leave the page, and warns when another device changes or deletes the button you are editing.
- Two devices at once: marking tasks, habits, water or the counter on one no longer erases what the other just did, and open panels follow along.
- Error notices show the reason in plain words instead of the raw server answer.
- Keyboard and screen readers: an open panel keeps the focus inside, gives it back when closed, and messages are announced.
- An icon lookup no longer hangs when the store does not answer.
- A failed Claude usage request waits one minute before trying again instead of repeating on every refresh.
- With the PC off or stuck, the deck no longer waits forever: a request without an answer ends with a clear message. Slow actions, such as picking a folder, keep a longer limit.
- The deck opens even when the browser storage is full.
- Holding a button to close never ends the Windows desktop, the RigDeck server itself or
  several programs through a `*` in the process name.
- Holding to close checks that the program is still the one the button opened, because
  Windows can give the same number to another program.
- The server no longer stops when a PowerShell helper dies while receiving a request.
- A process typed with `.exe` (`spotify.exe`) now lights the button, closes the program
  and receives the shortcut.
- Site names keep their accents on pages that are not in UTF-8.
- A damaged buttons file no longer overwrites the good safety copies.
- Importing a file with repeated button ids is refused instead of creating twin buttons.
- iPhone home screen icon: the phone now shows the RigDeck icon instead of a page
  capture.
- A power cut while saving no longer breaks the list of profiles, and renaming a
  profile or changing the theme keeps every device in the folder it had open.
- Long texts in a widget, like "Alto-falantes" or "Sem controle", no longer get
  cut at the edges of the key.
- A power cut while saving no longer corrupts the buttons file.
- The program picker no longer stays empty when opened before the list loads.
- Messages now show above an open panel instead of dimmed behind it.
- The Voz tab of the mixer answers in a few milliseconds instead of about 400,
  after the first read.
- The sound meter process is closed together with the server.
- On the phone, tapping a key in the editor brings its properties into view, and
  only the last row is filled with empty slots.
- Other websites open in your browser can no longer send commands to RigDeck, and
  a public domain that points to your PC is refused. Behind a reverse proxy, put
  your domain in `ALLOWED_HOSTS`.
- The log keeps only the start of each request body.
- Duplicating a folder copies what is inside it, and the copy stays next to the
  original.
- Undoing a deleted button in the editor puts it back where it was, not at the
  end.
- One stuck PowerShell call no longer fails every other call waiting behind it.
  Calls now run one at a time, each with its own time limit, and the media
  scripts give up after 3 seconds instead of waiting forever.
- `server.log` is rotated to `server.old.log` at startup once it passes 5 MB.
- Icons that do not exist are no longer requested again on every page load.
- The editor only offers the Claude usage tiles when there is Claude data.
- Secondary text in the Lagoa theme now has enough contrast.
- Stat tile visibility no longer gets permanently stuck hidden by a stale
  localStorage whitelist — now stores hidden tiles instead of shown ones,
  so new/returning tiles default to visible.

### Security
- Updated `fastify`, `ws` and `fast-uri` to versions without known high severity
  advisories.
