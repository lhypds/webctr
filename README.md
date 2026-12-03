# webctr

A small, no-build controller. The entire static frontend is [webctr.html](webctr.html): no dependencies, fonts, assets, or CDN requests. A dependency-free Node.js backend receives inputs.

## Run

Requires Node.js 22+. Run `npm start` and open <http://127.0.0.1:3000>. No install or build step is needed. Run `npm test` for backend tests.

### Background server (PM2)

- `./setup.sh` checks Node.js 22+, installs PM2 globally if missing (requires npm), and copies [.env.example](.env.example) to `.env` only if no local configuration exists. Existing settings are preserved. Edit `INPUT_URL` to enable desktop control; the example defaults to logging only. Run once before starting. If Node.js is missing or outdated, setup asks you to install it first.
- `./start.sh` starts or restarts the `webctr` process under PM2.
- `./stop.sh` stops only that PM2 process and retains its entry. Repeated stops are safe.
- `./restart.sh` starts or restarts it using the current shell environment. It does not pull code, install packages, or build anything.

#### `webctr` command

Run `./install.sh` to put a `webctr` command on your PATH. It is a symlink to this checkout, in `/usr/local/bin` if writable, otherwise `~/.local/bin`; set `BIN_DIR` to choose another directory. `./uninstall.sh` removes only that symlink.

- `webctr start`, `webctr stop` and `webctr restart` run the scripts above.
- `webctr set input_url=http://127.0.0.1:8033/pb-xxxx` saves a setting in `.env`. The key is case-insensitive, and `INPUT_URL`, `HOST`, `PORT`, `HA_URL` and `HA_TOKEN` are accepted (see [Home Assistant](#home-assistant-lights-air-conditioners-)). The URL is checked the same way the server checks it, and `webctr set INPUT_URL=` switches back to logging only. Run `webctr restart` afterwards to apply the change.

These scripts work from any working directory. PM2 manages the process, automatic crash restarts, and logs; no app-managed PID files are used. View output with `pm2 logs webctr` and status with `pm2 status webctr`. Configuration is in [ecosystem.config.cjs](ecosystem.config.cjs).

Set `INPUT_URL` in the local git-ignored `.env`, then run `./restart.sh`. A URL containing `pb-` in its hostname or path selects Pob; `ph-` selects pico-hid. Detection requires no network requests and preserves the supplied command URL. URLs containing both markers or neither are rejected. Empty `INPUT_URL` disables forwarding. Examples are in [.env.example](.env.example). Explicit shell settings take priority. Use `PM2_NAME` consistently for a custom process name. Direct `npm start` uses shell settings only.

If the server is already running via `npm start` or a VS Code task, stop it there first, or choose another `PORT`. The scripts never stop unrelated processes occupying the port.

### Access from another device

The PM2 scripts listen on all IPv4 interfaces by default. Run `./start.sh`, connect the other device to the same **trusted local network**, then open `http://YOUR_COMPUTER_LAN_IP:3000` (not `localhost`). On macOS, `ipconfig getifaddr en0` usually prints the Wi-Fi address. If macOS asks, allow incoming connections for Node.js; guest Wi-Fi/client isolation can also block device-to-device access.

To restrict PM2 to this computer, use `HOST=127.0.0.1 ./restart.sh`. Direct `npm start` remains loopback-only unless you set `HOST=0.0.0.0` explicitly. Do not expose this unauthenticated controller to the public internet or forward its port on your router.

## Controls

The frontend includes older iPad/Safari fallbacks: ES5 JavaScript, XMLHttpRequest, touch events, a custom modal, and a layout that does not require CSS Grid, CSS variables, or flex gaps. These fallbacks are checked in automated/browser simulations; real-device testing is still needed for a specific old iOS version. If updating an already-open iPad page, reload it to replace the old script.

- **Keyboard:** shows one large latest character in the middle, with recent typed text in gray above it. Tap the panel to focus the native keyboard. Special keys use Pob-style symbols such as Backspace `⌫`, Return `⏎`, Tab `⇥`, or arrows; display icons are never sent as text. All typed/pasted text is forwarded, and IME input stays intact until committed. The gray text is a local preview capped at 512 characters, not a synchronized remote document. Supports mobile keyboards, hardware shortcuts, and special keys. Back returns home.
- **View:** shows the controlled screen, refreshed up to about 10 times a second while the view is open. It uses Pob's view API (a GET on the Pob instance address, as a JPEG sized to the phone), proxied through `GET /api/view?w=<px>`. The View button appears only when the backend is Pob.
- **Touchpad:** drag to move, tap to left-click, long-press (hold one finger still for 0.5 s, then lift) or two-finger tap to right-click, two-finger drag or mouse wheel to scroll. Dedicated left/right click buttons are also available. Arrow keys move the pointer; Enter/Space clicks when the pad is focused.
- **Add control:** add a button, slider, knob, or switch. Buttons can send an optional key/shortcut (e.g. `Space`, `Enter`, `CTRL+c`). Drag knobs up/down or use arrow keys. Tap a switch to turn it on or off; it sends `true` or `false`. The page always spans the full window; once a control exists, it becomes a grid of squares the size of the Keyboard button, with the mode buttons first. Buttons, knobs and switches take a size from 1 to 4 squares wide (default 1, a square); sliders are always 2. Controls and values persist in local browser storage; × removes them. Saved values are not automatically sent when the page loads.

## Home Assistant (lights, air conditioners, …)

Controls can drive smart-home devices through [Home Assistant](https://www.home-assistant.io/), which supports most light and AC brands and can still be linked to Google Home for voice. Google's own Home APIs are mobile-app only, and its server API (SDM) covers Nest devices only, so webctr talks to Home Assistant instead.

1. In Home Assistant, open your profile → Security → **Long-lived access tokens** and create one.
2. `webctr set ha_url=http://homeassistant.local:8123`, `webctr set ha_token=<token>`, then `webctr restart`.
3. In webctr, add or edit a control and fill in **Home Assistant entity**, such as `light.living_room` or `climate.bedroom` (Settings → Devices & services → Entities shows the ids). The field appears once the server has `HA_URL`.

What each control does with an entity:

| Control      | Action                                                                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch       | `turn_on` / `turn_off` (covers open/close, locks lock/unlock)                                                                                                                                                                            |
| Button       | toggle; a `scene` or `script` runs, a `button` entity is pressed                                                                                                                                                                         |
| Slider, knob | `light`: brightness % (0 turns it off) · `climate`/`water_heater`: target temperature · `fan`: speed % · `cover`: position % · `media_player`: volume % · `humidifier`: humidity % · `number`/`input_number`: the value itself |

For an air conditioner, use a switch for power and a knob with, say, min 16, max 30, step 0.5 for the temperature. A button may have both a key and an entity; both are sent. A failed Home Assistant call shows as an undelivered input. The token stays on the server and never reaches the page.

## Backend

The frontend sends JSON to `POST /api/events`. By default the server **logs events only**; it does not inject OS input. Customize `eventHandler()` in [server.mjs](server.mjs) to connect your application. Sliders/knobs produce numeric values and switches produce `true`/`false`, without assuming what they control.

Event shapes:

| Type             | Additional fields                     |
| ---------------- | ------------------------------------- |
| `text`           | `text`                                |
| `key`            | `key` (e.g. `Enter`, `CTRL+c`)        |
| `move`           | `x`, `y` (relative pixels)            |
| `scroll`         | `x`, `y` (pixels; positive y is down) |
| `click`          | `button`: `left` or `right`           |
| `button`         | `id`, `label`, optional `key`         |
| `slider`, `knob` | `id`, `label`, `value`                |
| `switch`         | `id`, `label`, `value` (boolean)      |

`button`, `slider`, `knob` and `switch` may also carry `entity`, a Home Assistant entity id.

Events are sent sequentially. Pending motion/value changes are coalesced, and failed events are not retried to avoid duplicate input. Connection/delivery errors appear on the home screen.

### Optional Pob desktop control

Set `INPUT_URL=http://127.0.0.1:8033/pb-xxxx` in your local `.env`, substituting the actual port and instance ID from `pob status`, then restart. Keyboard/mouse events and shortcut buttons use Pob's existing HTTP API. Only use a trusted URL; keyboard text is sent there.

### Optional pico-hid USB control

Connect the pico-hid board's USB to the computer you want to control and put the board on a network reachable by this Node backend. Set `INPUT_URL=http://ph-xxxx.local/` in your local `.env`, replacing the hostname with your board's actual `ph-` hostname. Restart and reload; the initial status shows `connected · pico-hid`. No Pob app is needed, and the controlled computer can differ from the Node host. A bare IP URL has no `ph-` marker; use the board's hostname or the legacy explicit settings below.

- Only one target receives events, never both. Legacy `POB_URL`, `PICO_HID_URL`, and `INPUT_BACKEND` remain supported when `INPUT_URL` is absent. This also supports a pico-hid IP address without a naming marker. If both legacy URLs are configured, select `INPUT_BACKEND=pob` or `pico-hid` explicitly.
- Keyboard, text, shortcut buttons, relative pointer motion, clicks and vertical scroll use the same plain-text protocol as Pob. Small scroll movements accumulate into whole wheel steps; pico-hid does not support horizontal scrolling.
- The board's US keyboard layout supports ASCII text, not arbitrary Unicode/IME text. Unsupported text is rejected before sending it to the board. The target computer's keyboard layout affects the resulting characters.
- Pico-hid returns `OK` even for some unsupported commands. A successful response means HTTP delivery, not proof the target computer accepted an input. The status identifies the configured backend, not a continuous board-health check.
- Sliders/knobs and buttons without shortcuts remain custom logged events; they have no default HID action.

Pico-hid has no HTTP authentication. Keep the board and controller on a trusted network; do not expose either on the public internet. To switch targets, change `INPUT_URL` and restart.

### Static hosting

The HTML can be copied unchanged into another web server. Route `/api/events` and `/api/status` on the same origin to the Node backend (or implement the documented API yourself). Opening the HTML directly or serving it without an API displays the UI but cannot deliver input. No bundling is required.
