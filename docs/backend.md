# Backend

The frontend sends JSON to `POST /api/events`. By default the server **logs events only**; it does not inject OS input. Customize `eventHandler()` in [server.mjs](../server.mjs) to connect your application. Sliders/knobs produce numeric values and switches produce `true`/`false`, without assuming what they control.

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

`button`, `slider`, `knob` and `switch` may also carry `entity`, a [Home Assistant](home-assistant.md) entity id.

Events are sent sequentially. Pending motion/value changes are coalesced, and failed events are not retried to avoid duplicate input. Connection/delivery errors appear on the home screen.

## Optional Pob desktop control

Set `INPUT_URL=http://127.0.0.1:8033/pb-xxxx` in your local `.env`, substituting the actual port and instance ID from `pob status`, then restart. Keyboard/mouse events and shortcut buttons use Pob's existing HTTP API. Only use a trusted URL; keyboard text is sent there.

## Optional pico-hid USB control

Connect the pico-hid board's USB to the computer you want to control and put the board on a network reachable by this Node backend. Set `INPUT_URL=http://ph-xxxx.local/` in your local `.env`, replacing the hostname with your board's actual `ph-` hostname. Restart and reload; the initial status shows `connected · pico-hid`. No Pob app is needed, and the controlled computer can differ from the Node host. A bare IP URL has no `ph-` marker; use the board's hostname or the legacy explicit settings below.

- Only one target receives events, never both. Legacy `POB_URL`, `PICO_HID_URL`, and `INPUT_BACKEND` remain supported when `INPUT_URL` is absent. This also supports a pico-hid IP address without a naming marker. If both legacy URLs are configured, select `INPUT_BACKEND=pob` or `pico-hid` explicitly.
- Keyboard, text, shortcut buttons, relative pointer motion, clicks and vertical scroll use the same plain-text protocol as Pob. Small scroll movements accumulate into whole wheel steps; pico-hid does not support horizontal scrolling.
- The board's US keyboard layout supports ASCII text, not arbitrary Unicode/IME text. Unsupported text is rejected before sending it to the board. The target computer's keyboard layout affects the resulting characters.
- Pico-hid returns `OK` even for some unsupported commands. A successful response means HTTP delivery, not proof the target computer accepted an input. The status identifies the configured backend, not a continuous board-health check.
- Sliders/knobs and buttons without shortcuts remain custom logged events; they have no default HID action.

Pico-hid has no HTTP authentication. Keep the board and controller on a trusted network; do not expose either on the public internet. To switch targets, change `INPUT_URL` and restart.

## Static hosting

The HTML can be copied unchanged into another web server. Route `/api/events` and `/api/status` on the same origin to the Node backend (or implement the documented API yourself). Opening the HTML directly or serving it without an API displays the UI but cannot deliver input. No bundling is required.
