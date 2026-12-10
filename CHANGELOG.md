# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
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

### Fixed
- Stat tile visibility no longer gets permanently stuck hidden by a stale
  localStorage whitelist — now stores hidden tiles instead of shown ones,
  so new/returning tiles default to visible.
