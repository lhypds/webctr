import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const html = new URL('./public/webctr.html', import.meta.url);
const number = (value) => Number.isFinite(value) && Math.abs(value) <= 1e6;
const label = (value) => typeof value === 'string' && value.length > 0 && value.length <= 120;
// A Home Assistant entity id: domain.object_id, e.g. light.living_room.
export const validEntity = (value) => typeof value === 'string' && value.length <= 120 && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(value);

// The HVAC mode a climate control turns the device on in.
export const HVAC_MODES = ['heat', 'cool', 'dry', 'fan_only', 'heat_cool', 'auto'];

export function validEvent(event) {
  if (!event || typeof event !== 'object') return false;
  if (event.entity !== undefined && !(['button', 'slider', 'knob', 'switch'].includes(event.type) && validEntity(event.entity))) return false;
  if (event.mode !== undefined && !(['button', 'switch'].includes(event.type) && event.entity?.startsWith('climate.') && HVAC_MODES.includes(event.mode))) return false;
  switch (event.type) {
    case 'text': return typeof event.text === 'string' && event.text.length > 0 && event.text.length <= 8192;
    case 'key': return label(event.key);
    case 'move': case 'scroll': return number(event.x) && number(event.y);
    case 'click': return ['left', 'right'].includes(event.button);
    case 'button': return label(event.id) && label(event.label) && (event.key === undefined || label(event.key));
    case 'slider': case 'knob': return label(event.id) && label(event.label) && number(event.value);
    case 'switch': return label(event.id) && label(event.label) && typeof event.value === 'boolean';
    default: return false;
  }
}

function pobKey(key) {
  const names = {
    ARROWUP: 'UP', ARROWDOWN: 'DOWN', ARROWLEFT: 'LEFT', ARROWRIGHT: 'RIGHT',
    PAGEUP: 'PAGE_UP', PAGEDOWN: 'PAGE_DOWN', META: 'GUI', CMD: 'GUI',
    ' ': 'SPACE',
  };
  return key.split(',').map((chord) => chord.split('+').map((part) => {
    const upper = part.toUpperCase();
    return names[upper] || upper;
  }).join('+')).join(',');
}

export function pobCommand(event) {
  switch (event.type) {
    case 'text': return `typing=${event.text}`;
    case 'key': return `keycode=${pobKey(event.key)}`;
    case 'button': return event.key ? `keycode=${pobKey(event.key)}` : null;
    case 'move': return `mouse=MOVE(${Math.round(event.x)},${Math.round(event.y)})`;
    case 'scroll': return `mouse=SCROLL(${event.x / 40},${-event.y / 40})`;
    case 'click': return `mouse=${event.button === 'right' ? 'RIGHT_CLICK' : 'CLICK'}(0,0)`;
    default: return null;
  }
}

export function inputTarget({
  pobUrl = process.env.POB_URL || '',
  picoHidUrl = process.env.PICO_HID_URL || '',
  backend = process.env.INPUT_BACKEND || '',
} = {}) {
  if (!backend) {
    if (pobUrl && picoHidUrl) throw new Error('Set INPUT_BACKEND=pob or pico-hid when both URLs are configured.');
    backend = picoHidUrl ? 'pico-hid' : pobUrl ? 'pob' : 'events';
  }
  if (!['events', 'pob', 'pico-hid'].includes(backend)) throw new Error('Invalid INPUT_BACKEND: use events, pob, or pico-hid.');
  if (backend === 'events') return { mode: 'events', url: '' };
  const url = backend === 'pob' ? pobUrl : picoHidUrl;
  if (!url) throw new Error(`Missing ${backend === 'pob' ? 'POB_URL' : 'PICO_HID_URL'}.`);
  if (!['http:', 'https:'].includes(new URL(url).protocol)) throw new Error('Input URL must use HTTP or HTTPS.');
  return { mode: backend, url };
}

// The device's id as its address names it, e.g. pb-a703 or ph-desk; else the mode.
export function targetId(target) {
  if (!target.url) return target.mode;
  const url = new URL(target.url);
  const match = (url.hostname + url.pathname).match(/(?:^|[^a-z0-9])((?:pb|ph)-[a-z0-9]+)/i);
  return match ? match[1].toLowerCase() : target.mode;
}

export function detectInputTarget(inputUrl) {
  if (!inputUrl) return { mode: 'events', url: '' };
  const url = new URL(inputUrl);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('INPUT_URL must use HTTP or HTTPS.');
  if (url.username || url.password) throw new Error('INPUT_URL must not contain credentials.');
  // Identify only from the destination hostname/path, not query or fragment.
  const identity = (url.hostname + url.pathname).toLowerCase();
  const pob = identity.includes('pb-'), pico = identity.includes('ph-');
  if (pob === pico) throw new Error('INPUT_URL must contain exactly one of pb- (Pob) or ph- (pico-hid).');
  url.hash = '';
  return { mode: pob ? 'pob' : 'pico-hid', url: url.href };
}

// INPUT_URL may list several devices separated by semicolons; the first is the
// default. Each gets an id for the page to pick it by; repeated ids are numbered.
export function detectInputTargets(inputUrls) {
  const urls = (inputUrls || '').split(';').map((url) => url.trim()).filter(Boolean);
  if (!urls.length) return [detectInputTarget('')];
  const used = new Set();
  return urls.map((url) => {
    const target = detectInputTarget(url);
    const base = targetId(target);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { ...target, id };
  });
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const ON_OFF = ['light', 'switch', 'fan', 'climate', 'input_boolean', 'media_player', 'humidifier', 'siren', 'automation', 'water_heater', 'vacuum'];

// The Home Assistant service a control event with an entity calls, or null if
// that kind of entity has no matching action. Switches turn it on/off, buttons
// toggle (or run a scene/script, or press a button entity), and sliders/knobs
// set the value that suits the domain: brightness %, target temperature, etc.
export function homeCall(event) {
  const entity = event.entity;
  if (!validEntity(entity)) return null;
  const domain = entity.split('.')[0];
  const call = (service, data = {}, serviceDomain = domain) => ({ domain: serviceDomain, service, data: { entity_id: entity, ...data } });
  // A climate control with a mode sets it: plain turn_on may restore the wrong
  // mode (SwitchBot IR air conditioners come back on in fan_only).
  if (domain === 'climate' && event.mode && (event.type === 'button' || (event.type === 'switch' && event.value))) {
    return call('set_hvac_mode', { hvac_mode: event.mode });
  }
  if (event.type === 'switch') {
    if (domain === 'cover') return call(event.value ? 'open_cover' : 'close_cover');
    if (domain === 'lock') return call(event.value ? 'lock' : 'unlock');
    return ON_OFF.includes(domain) ? call(event.value ? 'turn_on' : 'turn_off') : call(event.value ? 'turn_on' : 'turn_off', {}, 'homeassistant');
  }
  if (event.type === 'button') {
    if (['scene', 'script'].includes(domain)) return call('turn_on');
    if (['button', 'input_button'].includes(domain)) return call('press');
    return call('toggle', {}, 'homeassistant');
  }
  if (event.type === 'slider' || event.type === 'knob') {
    const value = event.value;
    switch (domain) {
      case 'light': return value <= 0 ? call('turn_off') : call('turn_on', { brightness_pct: clamp(Math.round(value), 1, 100) });
      case 'climate': case 'water_heater': return call('set_temperature', { temperature: value });
      case 'fan': return call('set_percentage', { percentage: clamp(Math.round(value), 0, 100) });
      case 'cover': return call('set_cover_position', { position: clamp(Math.round(value), 0, 100) });
      case 'media_player': return call('volume_set', { volume_level: clamp(value / 100, 0, 1) });
      case 'humidifier': return call('set_humidity', { humidity: clamp(Math.round(value), 0, 100) });
      case 'number': case 'input_number': return call('set_value', { value });
      default: return null;
    }
  }
  return null;
}

export function homeTarget({ url = process.env.HA_URL || '', token = process.env.HA_TOKEN || '' } = {}) {
  if (!url) return null;
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('HA_URL must use HTTP or HTTPS.');
  if (parsed.username || parsed.password) throw new Error('HA_URL must not contain credentials.');
  if (!token) throw new Error('HA_TOKEN is required when HA_URL is set.');
  return { url: parsed.origin + parsed.pathname.replace(/\/+$/, ''), token };
}

async function callHome(home, { domain, service, data }) {
  const response = await fetch(`${home.url}/api/services/${domain}/${service}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${home.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Home Assistant returned ${response.status} for ${domain}.${service}`);
}

async function getHome(home, path) {
  const response = await fetch(`${home.url}${path}`, {
    headers: { Authorization: `Bearer ${home.token}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Home Assistant returned ${response.status} for ${path.split('?')[0]}`);
  return response.json();
}

// The climate entity's current state, and the last HVAC mode it ran in, from
// Home Assistant's history (kept 10 days by default). Null when unknown.
export async function climateModes(home, entity) {
  const now = await getHome(home, `/api/states/${entity}`).then((s) => s.state, () => null);
  if (HVAC_MODES.includes(now)) return { now, last: now };
  // Without end_time, Home Assistant returns only the day after the start.
  const since = new Date(Date.now() - 30 * 864e5).toISOString(), until = new Date().toISOString();
  const history = await getHome(home, `/api/history/period/${since}?end_time=${until}&filter_entity_id=${entity}&minimal_response&no_attributes`)
    .then((h) => (Array.isArray(h?.[0]) ? h[0] : []), () => []);
  // A fan_only straight after off is the integration's turn_on fallback, not a
  // mode anyone chose, so it does not count.
  const states = history.map((s) => s.state);
  let last = null;
  for (let i = states.length - 1; i >= 0 && !last; i--) {
    if (HVAC_MODES.includes(states[i]) && !(states[i] === 'fan_only' && states[i - 1] === 'off')) last = states[i];
  }
  return { now, last };
}

// A climate switch or button without its own mode turns the device on in the
// mode it last ran in, not in whatever the integration's turn_on falls back to.
async function withClimateMode(home, event) {
  if (!event.entity.startsWith('climate.') || event.mode) return event;
  if (event.type === 'switch' && event.value) {
    const { last } = await climateModes(home, event.entity);
    return last ? { ...event, mode: last } : event;
  }
  if (event.type === 'button') {
    const { now, last } = await climateModes(home, event.entity);
    if (HVAC_MODES.includes(now)) return { ...event, type: 'switch', value: false };
    return last ? { ...event, mode: last } : event;
  }
  return event;
}

// Replace this handler to connect buttons, sliders, knobs and switches to your own app.
export function eventHandler(options = {}) {
  const target = options.target || inputTarget(options);
  const home = options.home === undefined ? null : options.home;
  const log = options.log || console.log;
  let wheelX = 0, wheelY = 0;
  return async (event) => {
    if (event.entity) {
      if (!home) throw new Error('This control names an entity, but HA_URL is not set.');
      const call = homeCall(await withClimateMode(home, event));
      if (!call) throw new Error(`No ${event.type} action for ${event.entity}.`);
      await callHome(home, call);
    }
    if (target.url) {
      let command = pobCommand(event);
      // CircuitPython's US keyboard layout cannot type arbitrary Unicode.
      if (target.mode === 'pico-hid' && event.type === 'text' && /[^\x20-\x7e\r\n\t]/.test(event.text)) {
        throw new Error('pico-hid typing supports US-layout ASCII text only.');
      }
      if (event.type === 'scroll') {
        // Pob and the firmware both parse whole wheel notches, so small finger
        // movements accumulate until they add up to one. pico-hid's USB mouse
        // has a vertical wheel only.
        wheelY -= event.y / 40;
        if (target.mode === 'pob') wheelX += event.x / 40;
        const stepsX = Math.trunc(wheelX), stepsY = Math.trunc(wheelY);
        wheelX -= stepsX;
        wheelY -= stepsY;
        command = stepsX || stepsY ? `mouse=SCROLL(${stepsX},${stepsY})` : null;
      }
      if (command) {
        const response = await fetch(target.url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          body: command,
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error(`${target.mode} returned ${response.status}`);
      }
    }
    log(JSON.stringify(event));
  };
}

// Whether the input device answers at all: any HTTP reply counts, only a
// network error or timeout does not. Pob gets a tiny frame so the check is cheap.
export async function reachable(target) {
  if (!target.url) return true;
  const url = new URL(target.url);
  if (target.mode === 'pob') {
    url.search = '';
    url.searchParams.set('format', 'jpeg');
    url.searchParams.set('q', '10');
    url.searchParams.set('w', '8');
  }
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    await response.body?.cancel();
    return true;
  } catch {
    return false;
  }
}

const staticAssets = {
  '/assets/icon.svg': ['public/assets/icon.svg', 'image/svg+xml'],
  '/assets/favicon.svg': ['public/assets/favicon.svg', 'image/svg+xml'],
  '/assets/icon-192.png': ['public/assets/icon-192.png', 'image/png'],
  '/assets/icon-512.png': ['public/assets/icon-512.png', 'image/png'],
  '/assets/apple-touch-icon.png': ['public/assets/apple-touch-icon.png', 'image/png'],
  '/assets/favicon.png': ['public/assets/favicon.png', 'image/png'],
  '/assets/favicon-32.png': ['public/assets/favicon-32.png', 'image/png'],
  '/assets/manifest.webmanifest': ['public/assets/manifest.webmanifest', 'application/manifest+json'],
};

// `targets` lists the input devices; each request names one with ?device=<id>,
// and gets the first when it names none or one that is not configured.
export function createServer({ target, targets = [target || inputTarget()], home = null, onEvent } = {}) {
  const devices = targets.map((t) => ({ target: t, id: t.id || targetId(t), onEvent: onEvent || eventHandler({ target: t, home }) }));
  return http.createServer(async (req, res) => {
    const reply = (code, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(typeof body === 'string' ? body : Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    const path = req.url?.split('?')[0];
    const asked = new URLSearchParams(req.url?.split('?')[1] || '').get('device');
    const device = devices.find((d) => d.id === asked) || devices[0];
    const { target } = device;
    try {
      if (req.method === 'GET' && (path === '/' || path === '/webctr.html')) {
        return reply(200, await readFile(html, 'utf8'), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && path === '/api/status') {
        return reply(200, { ok: true, mode: target.mode, id: device.id, reachable: await reachable(target), view: target.mode === 'pob', home: !!home, devices: devices.map((d) => d.id) });
      }
      if (req.method === 'GET' && path === '/api/view') {
        // Pob answers a GET on its instance address with the current frame.
        if (target.mode !== 'pob') return reply(404, { error: 'View needs the Pob backend' });
        const width = Number(new URL(req.url, 'http://x').searchParams.get('w'));
        const url = new URL(target.url);
        url.search = '';
        url.searchParams.set('format', 'jpeg');
        url.searchParams.set('q', '60');
        if (Number.isFinite(width) && width > 0) url.searchParams.set('w', String(Math.min(Math.round(width), 2560)));
        const upstream = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (!upstream.ok) return reply(502, { error: `pob returned ${upstream.status}` });
        const frame = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(200, {
          'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
          'Content-Length': frame.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(frame);
      }
      if (['GET', 'HEAD'].includes(req.method) && staticAssets[path]) {
        const [file, type] = staticAssets[path];
        const body = await readFile(new URL(`./${file}`, import.meta.url));
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': body.length,
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (req.method !== 'POST' || path !== '/api/events') return reply(404, { error: 'Not found' });
      // No cross-origin control or HTML-form POSTs. Bind to loopback by default.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) {
        return reply(403, { error: 'Cross-origin requests are not allowed' });
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') return reply(403, { error: 'Cross-site request' });
      if (!req.headers['content-type']?.startsWith('application/json')) {
        return reply(415, { error: 'Expected application/json' });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return reply(413, { error: 'Event is too large' });
        chunks.push(chunk);
      }
      let event;
      try { event = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return reply(400, { error: 'Invalid JSON' }); }
      if (!validEvent(event)) return reply(400, { error: 'Invalid event' });
      await device.onEvent(event);
      reply(200, { ok: true });
    } catch (error) {
      console.error(error.message);
      if (!res.headersSent) reply(502, { error: path === '/api/view' ? 'Could not fetch view' : 'Could not deliver event' });
      else res.end();
    }
  });
}

// PM2 loads ESM through its own wrapper, so argv[1] is not always our file.
const entryPoint = process.env.pm_exec_path || process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(entryPoint).href) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3000);
  // INPUT_URL is preferred; legacy explicit backend settings remain supported.
  const targets = process.env.INPUT_URL !== undefined
    ? detectInputTargets(process.env.INPUT_URL)
    : [inputTarget()];
  const home = homeTarget();
  createServer({ targets, home }).listen(port, host, () => {
    console.log(`webctr: http://${host}:${port}`);
    console.log(targets[0].url ? `Forwarding keyboard/mouse to ${targets.map((t) => t.id || targetId(t)).join(', ')}.` : 'Event mode: inputs are printed here. Set INPUT_URL for input forwarding.');
    if (home) console.log(`Controls with an entity call Home Assistant at ${home.url}.`);
    if (process.send) process.send('ready');
  });
}
