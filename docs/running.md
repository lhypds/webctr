# Running

Requires Node.js 22+. Run `npm start` and open <http://127.0.0.1:3000>. No install or build step is needed. Run `npm test` for backend tests.

## Background server (PM2)

- `./setup.sh` checks Node.js 22+, installs PM2 globally if missing (requires npm), and copies [.env.example](../.env.example) to `.env` only if no local configuration exists. Existing settings are preserved. Edit `INPUT_URL` to enable desktop control; the example defaults to logging only. Run once before starting. If Node.js is missing or outdated, setup asks you to install it first.
- `./start.sh` starts or restarts the `webctr` process under PM2.
- `./stop.sh` stops only that PM2 process and retains its entry. Repeated stops are safe.
- `./restart.sh` starts or restarts it using the current shell environment. It does not pull code, install packages, or build anything.

### `webctr` command

Run `./install.sh` to put a `webctr` command on your PATH. It is a symlink to this checkout, in `/usr/local/bin` if writable, otherwise `~/.local/bin`; set `BIN_DIR` to choose another directory. `./uninstall.sh` removes only that symlink.

- `webctr start`, `webctr stop` and `webctr restart` run the scripts above.
- `webctr set input_url=http://127.0.0.1:8033/pb-xxxx` saves a setting in `.env`. The key is case-insensitive, and `INPUT_URL`, `HOST`, `PORT`, `HA_URL` and `HA_TOKEN` are accepted (see [Home Assistant](home-assistant.md)). The URL is checked the same way the server checks it, and `webctr set INPUT_URL=` switches back to logging only. For several devices, separate the URLs with semicolons and quote the argument so the shell keeps it whole: `webctr set 'input_url=http://127.0.0.1:8033/pb-xxxx;http://192.168.1.5/ph-xxxx'`. Run `webctr restart` afterwards to apply the change.

These scripts work from any working directory. PM2 manages the process, automatic crash restarts, and logs; no app-managed PID files are used. View output with `pm2 logs webctr` and status with `pm2 status webctr`. Configuration is in [ecosystem.config.cjs](../ecosystem.config.cjs).

Set `INPUT_URL` in the local git-ignored `.env`, then run `./restart.sh`. A URL containing `pb-` in its hostname or path selects Pob; `ph-` selects pico-hid. Detection requires no network requests and preserves the supplied command URL. URLs containing both markers or neither are rejected. Empty `INPUT_URL` disables forwarding. Examples are in [.env.example](../.env.example). Explicit shell settings take priority. Use `PM2_NAME` consistently for a custom process name. Direct `npm start` uses shell settings only. See [Backend](backend.md) for the input targets.

If the server is already running via `npm start` or a VS Code task, stop it there first, or choose another `PORT`. The scripts never stop unrelated processes occupying the port.

## Access from another device

The PM2 scripts listen on all IPv4 interfaces by default. Run `./start.sh`, connect the other device to the same **trusted local network**, then open `http://YOUR_COMPUTER_LAN_IP:3000` (not `localhost`). On macOS, `ipconfig getifaddr en0` usually prints the Wi-Fi address. If macOS asks, allow incoming connections for Node.js; guest Wi-Fi/client isolation can also block device-to-device access.

To restrict PM2 to this computer, use `HOST=127.0.0.1 ./restart.sh`. Direct `npm start` remains loopback-only unless you set `HOST=0.0.0.0` explicitly. Do not expose this unauthenticated controller to the public internet or forward its port on your router.
