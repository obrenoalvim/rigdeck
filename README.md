<div align="center">

<img src="public/icon.svg" alt="RigDeck logo" width="120" height="120">

# // RigDeck

**A Stream Deck with no hardware.**<br>
Your phone opens a web page and controls your Windows PC over the local network: launch apps, games and sites, place windows on specific monitors, and close what you opened with a tap. No native app on the phone.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/obrenoalvim/rigdeck?style=flat&logo=github&color=ff9a3d)](https://github.com/obrenoalvim/rigdeck/stargazers)
[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white)](#prerequisites)
[![Fastify](https://img.shields.io/badge/Fastify-000000?logo=fastify&logoColor=white)](#stack)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](#stack)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)](#features)

**English** · [Português](README.pt-BR.md)

[Features](#features) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Stack](#stack) · [Usage](#usage) · [FAQ](#faq) · [Landing page](https://rigdeck.vercel.app)

<img src=".github/demo.gif" alt="RigDeck demo: a tap on the phone opens apps on the PC monitors" width="860">

</div>

---

![RigDeck running in landscape mode](.github/screenshot.jpg)

## Quick start

```bash
git clone https://github.com/obrenoalvim/rigdeck.git
cd rigdeck
npm install
npm run build
npm start
```

Open `http://localhost:4321` on your PC, or `http://<your-pc-ip>:4321` from your phone on the same network. Details are under [Getting started](#getting-started).

## About

RigDeck started from one specific problem: gaming with friends meant opening
Discord on one monitor and the game on another, by hand, every single time.
It grew into a full automation panel: a grid of configurable buttons
organized in folders, just like a real Stream Deck, served as a PWA. A small
backend drives Windows underneath.

It's a personal desktop automation tool, built to run on a local network
controlling a single machine. This repository serves as an architecture
reference and a base for anyone who wants to adapt it to their own setup.

## How it works

```mermaid
flowchart TD
    A["📱 Phone or any browser<br/>static PWA, vanilla JS, no build step"]
    B["⚙️ Fastify API<br/>Node + TypeScript"]
    C["🖥️ PowerShell scripts"]
    D["🪟 Real Windows windows"]
    A -- "HTTP + JSON over the local network" --> B
    B -. "live sync (SSE)" .-> A
    B -- "spawns" --> C
    C -- "Win32 API: SetWindowPos, ShowWindow,<br/>SendKeys, EnumWindows, taskkill" --> D
```

1. **Frontend.** Plain JavaScript PWA, no framework, no build step, served
   as static files. The button grid (presets) is organized in folders, the
   editor is built into the app itself, and the client reloads itself when
   the server ships a new version.
2. **Backend.** Fastify API in TypeScript. Receives the request to run a
   preset, resolves its steps, and calls the executor.
3. **Executor.** Decides how each step runs: opens a program, sends a key,
   runs a command, or closes something that was already open.
4. **PowerShell scripts.** The layer that talks to Windows: enumerate
   monitors, move and resize windows via the Win32 API, extract icons from
   `.exe` files, discover games installed on Steam and Epic, send keys via
   `SendKeys`.

Each layer only knows its neighbor's interface: the frontend doesn't know
PowerShell exists, the executor doesn't know a button grid exists. Each one
can be tested in isolation.

## Features

- **Presets in folders.** Organizes shortcuts in nested folders, just like
  Elgato's physical Stream Deck.
- **Five step types per preset.**
  - `launch`: opens an `.exe`, shortcut, protocol (`steam://`,
    `epicgames://`) or URL, with per-monitor window positioning and optional
    fullscreen.
  - `cmd`: runs any shell command and returns the output.
  - `key`: sends a keystroke (F11, ESC, Alt+Enter...) to the focused window
    or to a specific process. Includes `MAXIMIZE`/`RESTORE` as real window
    actions, which don't depend on the app listening for the key.
  - `sound`: plays a local audio file without blocking the preset.
  - `close`: asks every window of a program to close, like the X button,
    without killing it.
  - `audio`: sets the volume of the PC or the microphone, mutes or unmutes it
    and switches the default device.
  - `power`: locks the PC, turns the screen off, sleeps, restarts or shuts down
    (the last two ask first).
  - `text`: types a saved text in the focused program, with an optional Enter.
    Saved unencrypted, so do not use it for passwords.
  - `obs`: drives OBS via its WebSocket API (switch scene, mute/unmute mic,
    start/stop recording or streaming).
- **Multi-step presets.** One button opens Spotify, Brave and VS Code at
  once, for example.
- **Wait between steps.** Each step can wait a few seconds before it runs,
  so one button can open Discord, wait 3 seconds and then open the game.
- **Per-monitor positioning.** Each step picks its monitor and decides
  whether to go fullscreen or use a specific position and size.
- **Hold to close.** Holding a button closes exactly what that preset
  opened, tracked by PID or HWND. It doesn't kill processes with the same
  name that were already open for another reason.
- **Double tap.** A button can run a second list of steps on a double tap.
  Holding still closes everything both lists opened.
- **Buttons that show state.** A button can follow the OBS mic, recording
  or stream, or the Windows mic or sound mute, and light up with its own
  icon and color while that state is on.
- **URLs in their own window.** Open via `--app=`, with no tabs or address
  bar, and close individually without taking down the whole browser.
- **Automatic program discovery.** Scans the Start Menu, Desktop, and the
  Steam and Epic Games Launcher manifests, and classifies what's a game and
  what's a regular program on its own.
- **Audio mixer.** Adjust master, mic and per-app volume, a 2-band EQ, and a
  voice effect, plus a soundboard with keyboard/Discord-keybind triggers.
- **OBS control.** Switch scenes, mute the mic, and start/stop
  recording or streaming, straight from a preset.
- **File-folder browsing.** Point a preset at a folder and browse it as a
  grid of tappable files, without pre-registering each one.
- **Live stats.** CPU, RAM and free disk in the status bar, plus Claude Code
  5h/weekly usage percentage (account-wide, so it stays current even when
  usage happens on another machine). Pick which tiles show from the CONFIG
  panel.
- **Button editor.** Redesigned like the Stream Deck app: keys on the left, searchable action list, properties of the selected key, autosave. Opens at `/config/` from the ⚙ button.
- **Icon editor and live icons.** Upload your own image for a button, pick a
  background color, move the title to the top or hide it, and show a live
  value on the face (CPU, RAM, free disk or the clock).
- **Live sync.** Every open phone or tab updates as soon as something
  changes on another one.
- **Installable PWA.** Works as a home-screen app on the phone, with a
  layout that measures the screen and pages sideways when the buttons do
  not fit, with page dots or a page counter.
- **Deck on the PC.** Ctrl+Alt+D opens or hides a small RigDeck window that
  stays on top of everything on the PC itself, like Elgato's Virtual Stream
  Deck. It uses Brave, Chrome or Edge in app mode.
- **Profiles.** Separate sets of buttons (Work, Games, Stream), each with
  its own theme. Switching applies to every device at once, and a button
  can be copied to another profile from its right-click menu.
- **Connect by QR code.** The editor settings show a QR code for each
  network, so a phone joins by pointing the camera at the screen.
- **Tabs.** Separate screens of buttons inside the same profile. The `+` next
  to the tabs creates an empty one, and the editor moves buttons between them.
- **Blue light filter.** A widget that warms the whole PC screen, with less blue,
  in one tap. Works even where Windows night light has no effect.
- **Notifications widget.** Rotates through the open apps that have something
  new, with the unread count, and pulses when a notification arrives. Tap to
  see the list and bring the app to the front.
- **Button search.** The magnifier on the top bar, or the `/` key, finds a button
  by name or initials in any tab or folder and takes you to it.
- **Send to PC widget.** Type or paste a text on the phone and have the PC type
  it in the focused program, copy it or open the link. It also brings the text
  copied on the PC to the phone, only when you tap; a password marked as
  protected never leaves the PC.
- **Webhook action.** One tap sends an HTTP request from the PC to Home Assistant, Discord,
  n8n or any address, with an optional body and token header. Secrets stay out of the log.
- **Window action.** Minimize, maximize, snap to the left or right half, send to the next
  monitor, keep on top or show the desktop, for the front window or a program you name.
- **Ready-made kits.** Music, daily life, streaming, study, games or PC control: one tap in
  the editor creates the whole set of buttons, with Undo.
- **Open program widget.** Search every program and game installed on the PC and open
  it with a tap, without making a button. The + makes one if you want it.
- **News widget.** The latest headlines of an RSS or Atom feed of your choice. Tap a
  story to open it on the PC or on the phone.
- **Scoreboard widget.** Points for 2 to 6 players in a board game or a match, with
  undo and a mark on who is ahead.
- **Local servers widget.** The development servers open on the PC, with port and
  program. Open the site you are building on the phone with one tap, or stop the server.
- **Shut down later widget.** The PC shuts down, sleeps or locks after 1 to 720
  minutes. One minute before, every open deck shows Cancel and 15 more minutes.
- **Touchpad widget.** The phone becomes the mouse of the PC: one finger moves, a
  tap clicks, two fingers scroll or right-click, and a double tap and hold drags.
  Three speeds, saved on each device. The Keyboard button types on the PC too, with
  Ctrl, Alt, Shift and Win.
- **Volume widget.** Drag the button up or down to change the volume of the PC, the
  microphone or one program; tap to mute.
- **Presentation widget.** Next, back, start, black screen and exit for the slides in
  the front window, with a timer that counts up or down to your total time.
- **Program shortcuts widget.** Big buttons with the keys of the program in focus on the PC
  (browser tabs, VS Code, Explorer, and Copy, Paste, Undo, Save for the rest). Tap to send the key.
- **Background photo.** Put your own photo behind the buttons, on each device. It never
  leaves that device.
- **Photos and files to the PC.** The Send to PC widget also takes photos and files, up
  to 2 GB each. They land in `Downloads\RigDeck` and are never opened by themselves.
  For the way back, put files in `Downloads\RigDeck\Para o celular` and download them on the phone.
- **Reminders widget.** A text at a set time, once or every day, with sound on every
  device with the deck open. A phone that wakes up to 1 hour late still warns you.
- **Counter widget.** A named number that goes up or down by 1, 5 or 10, the
  same on every device.
- **Draw widget.** Flip a coin, roll a die from 4 to 100 sides or pick a name from
  your list.
- **Battery widget.** Charge of the laptop and of the connected Bluetooth devices that
  report it to Windows, lowest first, with an optional warning at 20%.
- **Disk widget.** Free space of the drive you pick, with an alert color below
  10%. Tap to see every drive.
- **Water and currency widgets.** Glasses of water today against your goal, and
  the daily rate of one currency in another, with the change from the previous
  business day.
- **Buttons on a schedule.** A button can run by itself at a set time on the days you pick. The editor settings list them all, with the last result and a switch to pause. A failure shows up on the deck.
- **Brightness widget.** Change the brightness of each monitor from the phone, when the monitor accepts it (DDC/CI).
- **Note widget.** Free text saved with the button, the same on every device.
- **Edit lock per device.** Stops moving, resizing or deleting buttons by accident on that phone.
- **Turn on another PC.** A button wakes another computer on your network (Wake-on-LAN).
- **Ask before running.** An option on any button, for the ones you do not want to press by accident.
- **Two actions in one button.** The first tap runs one, the next tap runs the other, and every device shows which side is on.
- **Many buttons at once.** In the editor, Ctrl or Shift+click to choose several, then move, color, duplicate or delete them together, with Undo.
- **Your accent color.** Pick any color on top of the theme; it is adjusted to stay readable.
- **English or Portuguese.** On a new device, the deck and the editor follow the language of the browser. To choose it on a device, open the editor, then Settings, "This device".
- **Interval training widget.** Sets of work and rest with big numbers and sound cues.
- **World clock widget.** The time in up to 4 cities on one key.
- **Calendar widget.** Today, the month and the Brazilian national holidays, without internet.
- **Performance widget.** Processor, memory and disk use, with a chart of the last 2 minutes.
- **Switch profile button.** One tap changes the profile on every open deck, alone or as a step of a bigger button.
- **Site status widget.** Whether an address answers and how fast, with the last 20 checks.
- **Habits widget.** Mark what you did today and see the last 7 days and the streak of each habit.
- **Countdown and to-do widgets.** Days left until a date, and a short task
  list shared by every device.
- **Clock widget** in any time zone, and an **FPS** reading from RivaTuner
  in the status bar (optional).
- **Export and import.** Back up all presets in a single JSON file, or export one button or folder and add it to another deck. Only import files from people you trust: buttons open programs and run commands.
- **Automatic backups.** One copy of the buttons per day, the last 14 kept, with Restore in the editor settings.
- **Auto-start without admin.** Starts itself on login via a shortcut in the
  Windows Startup folder, with no elevated privileges required.

## Stack

| Layer | Technology |
|---|---|
| Backend | [Fastify](https://fastify.dev) + TypeScript, Node.js 22.13+ |
| Frontend | Plain JavaScript (ES modules), zero framework, zero build step |
| Automation | PowerShell (Win32 API via inline `Add-Type`) |
| Tests | native `node:test`, `tsx` as the loader |
| Persistence | Local JSON (no database) |

## Why Fastify?

The original backend used Express. The switch to Fastify and TypeScript was
deliberate for this public version: end-to-end typing, native route schemas,
a base closer to what's used in production. The minimalist philosophy stays
the same: no ORM, no dependency injection layer, no abstraction the project
doesn't need.

## Getting started

### Prerequisites

- Windows 10/11
- [Node.js](https://nodejs.org) 22.13 or newer
- PowerShell (already on Windows)

### Installation

```bash
git clone https://github.com/obrenoalvim/rigdeck.git
cd rigdeck
npm install
npm run build
npm start
```

The server starts at `http://localhost:4321`. Access it from any device on
the same local network via the machine's IP (`http://192.168.x.x:4321`).

For development with automatic reload:

```bash
npm run dev
```

### Configuration

Copy `.env.example` to `.env` if you want to change the port or the presets
file path:

```bash
cp .env.example .env
```

RigDeck answers on the PC's IP, its name or a local network name. If you put a
reverse proxy with your own domain in front of it, list the domain in
`ALLOWED_HOSTS` (separate several with commas).

### Auto-start on login, no admin required

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-startup-shortcut.ps1
```

Creates a shortcut in the Windows Startup folder that starts the server on
its own on every login.

## Usage

1. Open `http://localhost:4321`, or the machine's IP, on your phone or
   browser.
2. Tap **EDITAR** (edit) to open the configuration panel.
3. Create a folder or a shortcut, pick the step type (**Launch**, **CMD
   Command** or **Key**), fill in the target and save.
4. Tap the button you created to run the preset. Hold it to close what it
   opened.

### Example: Discord and a game on separate monitors

```json
{
  "name": "Gaming session",
  "steps": [
    { "type": "launch", "target": "C:\\...\\Discord.exe", "monitor": 0 },
    { "type": "launch", "target": "steam://rungameid/730", "monitor": 1, "fullscreen": true }
  ]
}
```

## Project structure

```
rigdeck/
├── src/
│   ├── server.ts        # Fastify routes
│   ├── types.ts         # shared types
│   └── lib/
│       ├── executor.ts       # decides how each step runs
│       ├── presets-store.ts  # persistence (local JSON)
│       ├── launch.ts         # opens programs/URLs
│       ├── stats.ts          # CPU/RAM/disk/Claude usage
│       ├── icons.ts          # extracts icons from .exe files
│       └── monitors.ts, programs.ts, json-array.ts
├── scripts/            # PowerShell: the layer that talks to Windows
├── public/             # PWA (plain HTML/CSS/JS, no build)
├── test/               # node:test
└── run-hidden.vbs      # starts the server without opening a console window
```

## Known limitations

- **Windows only.** All window control depends on the Win32 API via
  PowerShell.
- **One machine, one user, one local network.** There's no authentication.
  Don't expose port 4321 to the internet without something in front of it,
  like a VPN or a reverse proxy with auth.
- **In-memory tracking.** Restarting the server clears the fine-grained
  PID/HWND tracking. Closing falls back to killing by process name.

---

## FAQ

**Do I need to install an app on my phone?**
No. The PC serves a web page, and your phone opens it in the browser. You can add it to the home screen as an installable PWA.

**Does it work on macOS or Linux?**
No. All window control depends on the Win32 API through PowerShell, so it is Windows only.

**Is it safe to expose to the internet?**
No. The only lock is Approve new devices, in the editor settings: off by default, it makes each new device on your network wait for your OK. It is not a login for the open internet, and anything that reaches RigDeck through a proxy on this PC counts as the PC. Keep it on your local network, or put a VPN or a reverse proxy with auth in front of port 4321.

**Does auto-start need admin rights?**
No. It starts on login through a shortcut in the Windows Startup folder, with no elevated privileges.

## More Windows tools by the same author

- [**WinDock**](https://github.com/obrenoalvim/windock): a glass dock for Windows. RigDeck also runs inside it as a widget, so you get your shortcuts and PC controls on the dock with no server.
- [**claude-usage-tray**](https://github.com/obrenoalvim/claude-usage-tray): a tray icon with your Claude Code 5-hour usage.
- [**win-mute**](https://github.com/obrenoalvim/win-mute): a PowerShell toolkit that turns off Windows AI, telemetry and bloatware.
- [**claude-terminal-hub**](https://github.com/obrenoalvim/claude-terminal-hub): resume Claude Code sessions in up to four terminal panes.

## Links

- Landing page: https://rigdeck.vercel.app
- [Contributing](CONTRIBUTING.md) and [changelog](CHANGELOG.md)

## License

MIT, see [LICENSE](LICENSE).

---

<div align="center">

If RigDeck replaced a Stream Deck on your desk, a ⭐ helps other people find it.

<sub>**Topics:** stream-deck · remote-control · windows-automation · pwa · fastify · typescript · powershell · gaming · home-automation · obs</sub>

</div>
