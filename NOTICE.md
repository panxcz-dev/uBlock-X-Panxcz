# uBlock X Panxcz — Notice and attribution

**uBlock X Panxcz** is an **unofficial fork** of uBlock Origin Lite.

- Original project: uBlock Origin / uBlock Origin Lite
- Original author and copyright holder: **Raymond Hill** and contributors
- Upstream repositories:
  - <https://github.com/gorhill/uBlock>
  - <https://github.com/uBlockOrigin/uBOL-home>
- Fork maintainer: **Panxcz** (<https://github.com/panxcz-dev>)
- Fork repository: <https://github.com/panxcz-dev/uBlock-X-Panxcz>

This fork is **not affiliated with, endorsed by, or supported by** Raymond Hill
or the uBlock Origin project. Please do not report issues caused by this fork to
the upstream issue trackers.

## License

This project is distributed under the **GNU General Public License v3.0 or
later**. The original `LICENSE.txt` is kept unchanged in this repository. All
original copyright notices in source files are preserved.

Because this is a GPLv3 project, the complete corresponding source code for any
distributed build is available in this repository.

## What changed

See [`FORK-CHANGES.md`](FORK-CHANGES.md) for the full change log.

## Privacy

- No telemetry.
- No analytics.
- No remote code execution.
- No additional permissions beyond what the upstream MV3 extension already
  declares. The per-site pause feature uses the existing `alarms` and
  `storage` permissions.

Filter lists are converted into declarative rulesets at **build time** by the
upstream build scripts. The extension does not fetch or execute remote code at
runtime.
