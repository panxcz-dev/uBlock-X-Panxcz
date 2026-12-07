# uBlock X Panxcz — Fork changes

This file records changes made in this unofficial fork relative to upstream
uBlock Origin Lite (MV3).

Upstream: <https://github.com/gorhill/uBlock> — `platform/mv3`
Fork: <https://github.com/panxcz-dev/uBlock-X-Panxcz>

## 2026-12-08

### Branding

- Renamed all user-visible branding from `uBlock Origin Lite` / `uBO Lite` to
  `uBlock X Panxcz` across:
  - `platform/mv3/chromium/manifest.json`
  - `platform/mv3/firefox/manifest.json`
  - `platform/mv3/safari/manifest.json`
  - `platform/mv3/extension/_locales/*/messages.json`
  - `platform/mv3/extension/*.html`
  - `platform/mv3/description/*`
- Added fork attribution to the dashboard About pane.
- Added `NOTICE.md` and this change log.
- Kept `LICENSE.txt` and all original copyright headers unchanged.

### Icons

- Generated Chromium/Edge icon sizes 16, 32, 64, 128 and 512 from
  `logonew/logo.png`.
- Generated disabled-toolbar variants (`*_off.png`) from the same source.
- Replaced the dashboard `img/ublock.svg` with an embedded PNG version of the
  new shield logo.

### Per-site pause with timer (15/30/60 minutes)

- New module: `platform/mv3/extension/js/pause-manager.js`.
- Uses `chrome.alarms` (already declared in the MV3 manifest) to restore the
  previous filtering mode when the timer expires.
- Persists pause entries in `chrome.storage.local` so the state survives
  service-worker restarts and browser restarts.
- Re-arms alarms on service-worker startup.
- New popup controls in `platform/mv3/extension/popup.html`.
- New dashboard controls in `platform/mv3/extension/dashboard.html`:
  global pause for all sites (15/30/60 minutes), a "Resume all" button, and
  a live list of paused sites with individual resume buttons.
- New background messages: `pauseFiltering`, `resumeFiltering`,
  `getPauseState`, `getPauseStates`, `resumeAllPauses`.
- Global pause snapshots the exact per-site filtering table before pausing and
  restores it afterwards, so per-site overrides are not lost.
- An explicit filtering-mode change cancels the running pause for that site;
  restoring settings cancels all pauses.
- No new permissions were added.

### Per-site switches (uBO-like)

- Added "Block media" and "Block remote fonts" switches to the popup, inspired
  by uBlock Origin's per-site switches.
- New module: `platform/mv3/extension/js/site-switches.js`.
- Implemented with `declarativeNetRequest` dynamic rules scoped through
  `initiatorDomains`, using rule ids in a reserved range (7,000,000+) so the
  upstream ruleset manager does not touch them.
- Switches are persisted in `chrome.storage.local` and restored on startup.
- Included in JSON backup/restore.

### Theme

- Added `platform/mv3/extension/css/panxcz-theme.css`: OLED dark-blue theme
  with electric blue/cyan accents, neon glow, and a subtle grid backdrop.
- `platform/mv3/extension/js/theme.js` now selects the dark Panxcz palette by
  default.
- Updated `meta[name="color-scheme"]` to `dark` on all extension pages.
- The theme is implemented with local CSS only; no remote fonts or remote
  assets are loaded.

### Backup / restore

- The upstream JSON backup/restore feature already existed in
  `platform/mv3/extension/js/backup-restore.js`; it was kept and verified.
- Backup files now include fork metadata (`fork`, `forkVersion`).
- The downloaded backup filename is now `uBlock-X-Panxcz-settings.json`.

### uBlock Origin features that are impossible or limited in MV3

These are architectural limits of Chromium MV3, not missing code in this fork:

- **Full dynamic filtering matrix** (per-request allow/block/noop with the
  uBO matrix UI). MV3 `declarativeNetRequest` rules are evaluated by the
  browser, not by a synchronous extension callback.
- **Full real-time network logger** with every request and filter decision.
  MV3 only exposes matched-rule feedback, and `declarativeNetRequestFeedback`
  is a debug-only permission.
- **Granular per-site toggles** for media, remote fonts, inline scripts, etc.
  MV3 has no equivalent of uBO's per-request type filtering; this fork keeps
  the uBO Lite filtering-mode model.
- **Automatic scriptlet/cosmetic injection without user scripts permission**.
  Chromium requires the `userScripts` permission and explicit user opt-in for
  arbitrary scriptlets.
- **Runtime remote filter-list execution**. Rules must be packaged as static
  or dynamic declarative rulesets; remote code execution is not allowed.

### Build

- Target remains the upstream MV3 build:
  `git submodule init && git submodule update && make mv3-chromium`
- Output: `dist/build/uBOLite.chromium`
- The output folder name is intentionally kept as `uBOLite.chromium` to match
  the upstream build target and avoid breaking the build scripts.
- The upstream local-build shortcut that always added
  `declarativeNetRequestFeedback` was changed: that debug-only permission is now
  added only when `UBO_DEV=1` is set. Normal `make mv3-chromium` builds keep the
  permission list minimal.
