import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const html = new URL('./webctr.html', import.meta.url);
const number = (value) => Number.isFinite(value) && Math.abs(value) <= 1e6;
const label = (value) => typeof value === 'string' && value.length > 0 && value.length <= 120;

export function validEvent(event) {
  if (!event || typeof event !== 'object') return false;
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

// Replace this handler to connect buttons, sliders, knobs and switches to your own app.
export function eventHandler(options = {}) {
  const target = options.target || inputTarget(options);
  const log = options.log || console.log;
  let wheelX = 0, wheelY = 0;
  return async (event) => {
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

export function createServer({ target = inputTarget(), onEvent = eventHandler({ target }) } = {}) {
  return http.createServer(async (req, res) => {
    const reply = (code, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const path = req.url?.split('?')[0];
    try {
      if (req.method === 'GET' && (path === '/' || path === '/webctr.html')) {
        return reply(200, await readFile(html, 'utf8'), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && path === '/api/status') {
        return reply(200, { ok: true, mode: target.mode, id: targetId(target), view: target.mode === 'pob' });
      }
      if (req.method === 'GET' && path === '/api/view') {
        // Pob answers a GET on its instance address with the current frame.
        if (target.mode !== 'pob') return reply(404, { error: 'View needs the Pob backend' });
        const asked = Number(new URL(req.url, 'http://x').searchParams.get('w'));
        const url = new URL(target.url);
        url.search = '';
        url.searchParams.set('format', 'jpeg');
        url.searchParams.set('q', '60');
        if (Number.isFinite(asked) && asked > 0) url.searchParams.set('w', String(Math.min(Math.round(asked), 2560)));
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
      await onEvent(event);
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
  const target = process.env.INPUT_URL !== undefined
    ? detectInputTarget(process.env.INPUT_URL)
    : inputTarget();
  createServer({ target }).listen(port, host, () => {
    console.log(`webctr: http://${host}:${port}`);
    console.log(target.url ? `Forwarding keyboard/mouse to ${target.mode}.` : 'Event mode: inputs are printed here. Configure POB_URL or PICO_HID_URL for input forwarding.');
    if (process.send) process.send('ready');
  });
}
