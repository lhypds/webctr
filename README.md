# webctr

A small, no-build controller. The entire static frontend is [public/webctr.html](public/webctr.html): no dependencies, fonts, assets, or CDN requests. A dependency-free Node.js backend receives inputs.

## Quick start

Requires Node.js 22+. Run `npm start` and open <http://127.0.0.1:3000>. Run `npm test` for tests.

For a background server, run `./setup.sh` once, then `./start.sh` (or `./install.sh` for a `webctr` command).

## Docs

- [Running](docs/running.md): PM2 scripts, the `webctr` command, configuration, access from another device
- [Controls](docs/controls.md): keyboard, view, touchpad and custom controls
- [Home Assistant](docs/home-assistant.md): lights, air conditioners and other smart-home devices
- [Backend](docs/backend.md): event API, Pob and pico-hid input targets, static hosting

Do not expose this unauthenticated controller to the public internet.
