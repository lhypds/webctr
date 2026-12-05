import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer, validEvent, pobCommand, eventHandler, inputTarget, detectInputTarget, detectInputTargets, targetId, homeCall, homeTarget } from './server.mjs';

test('detects INPUT_URL from pb-/ph- without contacting the destination', () => {
  assert.deepEqual(detectInputTarget(''), { mode: 'events', url: '' });
  const pob = 'http://127.0.0.1:8033/pb-example';
  const pico = 'http://192.168.0.10/ph-example';
  assert.deepEqual(detectInputTarget(pob), { mode: 'pob', url: pob });
  assert.deepEqual(detectInputTarget(pico), { mode: 'pico-hid', url: pico });
  assert.equal(detectInputTarget('http://PB-example.local/').mode, 'pob');
  assert.equal(detectInputTarget('http://ph-example.local/').mode, 'pico-hid');
  assert.throws(() => detectInputTarget('http://localhost/'), /exactly one/);
  assert.throws(() => detectInputTarget('http://ph-example.local/pb-example'), /exactly one/);
  assert.throws(() => detectInputTarget('http://localhost/?target=pb-example'), /exactly one/);
  assert.throws(() => detectInputTarget('file:///tmp/pb-example'), /HTTP/);
  assert.throws(() => detectInputTarget('http://user:password@pb-example.local/'), /credentials/);
});

test('selects one input backend explicitly and preserves existing Pob configuration', () => {
  const empty = { pobUrl: '', picoHidUrl: '', backend: '' };
  assert.equal(inputTarget(empty).mode, 'events');
  assert.equal(inputTarget({ ...empty, pobUrl: 'http://localhost:8033/pb-test' }).mode, 'pob');
  assert.equal(inputTarget({ ...empty, picoHidUrl: 'http://ph-test.local/' }).mode, 'pico-hid');
  const both = { pobUrl: 'http://localhost:8033/pb-test', picoHidUrl: 'http://ph-test.local/', backend: '' };
  assert.throws(() => inputTarget(both), /INPUT_BACKEND/);
  assert.equal(inputTarget({ ...both, backend: 'pico-hid' }).url, both.picoHidUrl);
  assert.equal(inputTarget({ ...both, backend: 'pob' }).url, both.pobUrl);
  assert.equal(inputTarget({ ...both, backend: 'events' }).url, '');
  assert.throws(() => inputTarget({ ...empty, backend: 'pico-hid' }), /PICO_HID_URL/);
  assert.throws(() => inputTarget({ ...empty, backend: 'other' }), /Invalid/);
  assert.throws(() => inputTarget({ ...empty, picoHidUrl: 'file:///tmp/test' }), /HTTP/);
});

test('validates each supported event and rejects invalid input', () => {
  for (const event of [
    { type: 'text', text: '日本語 👋' }, { type: 'key', key: 'CTRL+c' },
    { type: 'move', x: -1.5, y: 2 }, { type: 'scroll', x: 0, y: 40 },
    { type: 'click', button: 'left' }, { type: 'click', button: 'right' },
    { type: 'button', id: 'one', label: 'Play', key: 'Space' },
    { type: 'slider', id: 'two', label: 'Level', value: 10 },
    { type: 'knob', id: 'three', label: 'Pan', value: -0.5 },
    { type: 'switch', id: 'four', label: 'Mute', value: true },
  ]) assert.equal(validEvent(event), true, JSON.stringify(event));
  for (const event of [null, {}, [], { type: 'unknown' }, { type: 'text', text: '' },
    { type: 'text', text: 'x'.repeat(8193) }, { type: 'key', key: 12 },
    { type: 'move', x: Infinity, y: 0 }, { type: 'click', button: 'middle' },
    { type: 'knob', id: 'a', label: 'A', value: '10' },
    { type: 'switch', id: 'a', label: 'A', value: 1 },
  ]) assert.equal(validEvent(event), false);
});

test('maps keyboard/mouse events to Pob without inventing slider actions', () => {
  assert.equal(pobCommand({ type: 'text', text: 'a&b=字' }), 'typing=a&b=字');
  assert.equal(pobCommand({ type: 'key', key: 'Enter' }), 'keycode=ENTER');
  assert.equal(pobCommand({ type: 'key', key: 'META+ArrowLeft' }), 'keycode=GUI+LEFT');
  assert.equal(pobCommand({ type: 'key', key: 'PageDown' }), 'keycode=PAGE_DOWN');
  assert.equal(pobCommand({ type: 'move', x: 1.8, y: -3.2 }), 'mouse=MOVE(2,-3)');
  assert.equal(pobCommand({ type: 'scroll', x: 0, y: 80 }), 'mouse=SCROLL(0,-2)');
  assert.equal(pobCommand({ type: 'click', button: 'right' }), 'mouse=RIGHT_CLICK(0,0)');
  assert.equal(pobCommand({ type: 'button', key: 'Space' }), 'keycode=SPACE');
  assert.equal(pobCommand({ type: 'slider', value: 3 }), null);
});

test('serves static HTML and handles event validation, origin and failures', async (t) => {
  const events = [];
  const server = createServer({
    onEvent: async (event) => {
      if (event.key === 'fail') throw new Error('test delivery failure');
      events.push(event);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = {}) => fetch(`${base}/api/events`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<title>webctr<\/title>/);
  assert.equal((await fetch(`${base}/webctr.html`)).status, 200);
  assert.equal((await (await fetch(`${base}/api/status`)).json()).ok, true);
  const event = { type: 'text', text: 'hello 日本語 👋' };
  assert.equal((await post(event, { Origin: base })).status, 200);
  assert.deepEqual(events, [event]);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post({ type: 'oops' })).status, 400);
  assert.equal((await post(event, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(event, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post(event, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('x'.repeat(65537))).status, 413);
  assert.equal((await post({ type: 'key', key: 'fail' })).status, 502);
  assert.equal((await fetch(`${base}/server.mjs`)).status, 404);
});

test('optional Pob forwarding posts plain text; custom values remain local', async (t) => {
  const received = [], logged = [];
  const pob = createServer({ onEvent: () => { } });
  // A tiny HTTP receiver stands in for Pob's existing command endpoint.
  pob.removeAllListeners('request');
  pob.on('request', async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push(body);
    res.end('ok');
  });
  await new Promise((resolve) => pob.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => pob.close(resolve)));
  const handler = eventHandler({ pobUrl: `http://127.0.0.1:${pob.address().port}/`, log: (event) => logged.push(event) });
  await handler({ type: 'key', key: 'Enter' });
  await handler({ type: 'knob', id: 'a', label: 'A', value: 5 });
  // Pob parses whole notches: small two-finger deltas accumulate, never send fractions.
  for (let i = 0; i < 4; i++) await handler({ type: 'scroll', x: 0, y: 10 });
  await handler({ type: 'scroll', x: 80, y: -80 });
  assert.deepEqual(received, ['keycode=ENTER', 'mouse=SCROLL(0,-1)', 'mouse=SCROLL(2,2)']);
  assert.equal(logged.length, 7);
});

test('pico-hid receives keyboard, mouse and integer scroll commands through the API', async (t) => {
  const received = [];
  const device = createServer({ target: { mode: 'events', url: '' }, onEvent: () => { } });
  device.removeAllListeners('request');
  let upstreamFailure = false;
  device.on('request', async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push({ path: req.url, method: req.method, type: req.headers['content-type'], body: Buffer.concat(chunks).toString() });
    res.writeHead(upstreamFailure ? 503 : 200);
    res.end('OK');
  });
  await new Promise(resolve => device.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => device.close(resolve)));
  const target = { mode: 'pico-hid', url: `http://127.0.0.1:${device.address().port}/` };
  const server = createServer({ target, onEvent: eventHandler({ target, log: () => { } }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = event => fetch(base + '/api/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event),
  });
  const status = await (await fetch(base + '/api/status')).json();
  assert.equal(status.mode, 'pico-hid');
  assert.equal(status.reachable, true);
  received.length = 0; // The status check's own probe.
  for (const event of [
    { type: 'text', text: 'Hello & world! ' },
    { type: 'key', key: 'META+ArrowLeft' },
    { type: 'key', key: 'Backspace' },
    { type: 'button', id: 'b', label: 'Return', key: 'Enter' },
    { type: 'move', x: 12.4, y: -3.1 },
    { type: 'click', button: 'left' }, { type: 'click', button: 'right' },
    ...Array.from({ length: 4 }, () => ({ type: 'scroll', x: 0, y: 10 })),
    { type: 'scroll', x: 0, y: -80 },
    { type: 'scroll', x: 80, y: 0 },
    { type: 'slider', id: 's', label: 'Value', value: 2 },
  ]) assert.equal((await post(event)).status, 200);
  assert.deepEqual(received.map(r => r.body), [
    'typing=Hello & world! ', 'keycode=GUI+LEFT', 'keycode=BACKSPACE', 'keycode=ENTER',
    'mouse=MOVE(12,-3)', 'mouse=CLICK(0,0)', 'mouse=RIGHT_CLICK(0,0)',
    'mouse=SCROLL(0,-1)', 'mouse=SCROLL(0,2)',
  ]);
  assert.ok(received.every(r => r.path === '/' && r.method === 'POST' && r.type === 'text/plain; charset=utf-8'));
  const count = received.length;
  assert.equal((await post({ type: 'text', text: '日本語' })).status, 502);
  assert.equal(received.length, count);
  upstreamFailure = true;
  assert.equal((await post({ type: 'key', key: 'Enter' })).status, 502);
});

test('view proxies Pob\'s current frame as a sized JPEG, only for the Pob backend', async (t) => {
  const asked = [];
  const pob = createServer({ target: { mode: 'events', url: '' }, onEvent: () => { } });
  pob.removeAllListeners('request');
  pob.on('request', (req, res) => {
    asked.push({ method: req.method, url: req.url });
    res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    res.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  });
  await new Promise(resolve => pob.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => pob.close(resolve)));
  const target = { mode: 'pob', url: `http://127.0.0.1:${pob.address().port}/pb-a703` };
  const server = createServer({ target, onEvent: () => { } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await (await fetch(base + '/api/status')).json(), { ok: true, mode: 'pob', id: 'pb-a703', reachable: true, view: true, home: false, devices: ['pb-a703'] });
  asked.length = 0; // The status check's own tiny probe frame.
  const frame = await fetch(base + '/api/view?w=800&t=1');
  assert.equal(frame.status, 200);
  assert.equal(frame.headers.get('content-type'), 'image/jpeg');
  assert.equal(frame.headers.get('cache-control'), 'no-store');
  assert.deepEqual([...new Uint8Array(await frame.arrayBuffer())], [0xff, 0xd8, 0xff, 0xd9]);
  assert.deepEqual(asked, [{ method: 'GET', url: '/pb-a703?format=jpeg&q=60&w=800' }]);

  const plain = createServer({ target: { mode: 'events', url: '' }, onEvent: () => { } });
  await new Promise(resolve => plain.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => plain.close(resolve)));
  const other = `http://127.0.0.1:${plain.address().port}`;
  assert.deepEqual(await (await fetch(other + '/api/status')).json(), { ok: true, mode: 'events', id: 'events', reachable: true, view: false, home: false, devices: ['events'] });
  const gone = createServer({ target: { mode: 'pob', url: 'http://127.0.0.1:9/pb-gone' }, onEvent: () => { } });
  await new Promise(resolve => gone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => gone.close(resolve)));
  assert.equal((await (await fetch(`http://127.0.0.1:${gone.address().port}/api/status`)).json()).reachable, false);
  assert.equal(targetId({ mode: 'pico-hid', url: 'http://ph-desk.local/' }), 'ph-desk');
  assert.equal(targetId({ mode: 'pob', url: 'http://192.168.1.4:8033/' }), 'pob');
  assert.equal((await fetch(other + '/api/view')).status, 404);
});

test('maps entity controls to Home Assistant services', () => {
  const e = (type, entity, value) => homeCall({ type, id: 'i', label: 'L', entity, value });
  assert.deepEqual(e('switch', 'light.desk', true), { domain: 'light', service: 'turn_on', data: { entity_id: 'light.desk' } });
  assert.deepEqual(e('switch', 'climate.ac', false), { domain: 'climate', service: 'turn_off', data: { entity_id: 'climate.ac' } });
  assert.equal(e('switch', 'cover.blind', true).service, 'open_cover');
  assert.equal(e('switch', 'group.all', true).domain, 'homeassistant');
  assert.deepEqual(e('button', 'light.desk'), { domain: 'homeassistant', service: 'toggle', data: { entity_id: 'light.desk' } });
  assert.equal(e('button', 'scene.movie').service, 'turn_on');
  assert.equal(e('button', 'button.restart').service, 'press');
  assert.deepEqual(e('knob', 'climate.ac', 24.5).data, { entity_id: 'climate.ac', temperature: 24.5 });
  assert.equal(e('slider', 'climate.ac', 24.5).service, 'set_temperature');
  assert.deepEqual(e('slider', 'light.desk', 150).data, { entity_id: 'light.desk', brightness_pct: 100 });
  assert.equal(e('slider', 'light.desk', 0).service, 'turn_off');
  assert.equal(e('slider', 'media_player.tv', 30).data.volume_level, 0.3);
  assert.equal(e('slider', 'sensor.temp', 3), null);
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, entity: 'light.desk' }), true);
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, entity: 'Light Desk' }), false);
  assert.equal(validEvent({ type: 'key', key: 'a', entity: 'light.desk' }), false);
  assert.equal(homeTarget({ url: '', token: '' }), null);
  assert.deepEqual(homeTarget({ url: 'http://ha.local:8123/', token: 't' }), { url: 'http://ha.local:8123', token: 't' });
  assert.throws(() => homeTarget({ url: 'http://ha.local:8123', token: '' }), /HA_TOKEN/);
  assert.throws(() => homeTarget({ url: 'ftp://ha.local', token: 't' }), /HTTP/);
});

test('entity controls call Home Assistant with the token; failures are reported', async (t) => {
  const received = [];
  let status = 200;
  const ha = createServer({ onEvent: () => { } });
  ha.removeAllListeners('request');
  ha.on('request', async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.method === 'GET') {
      // The AC is off; history holds heat, then a fan_only fallback right after off.
      const states = ['heat', 'off', 'fan_only', 'off'].map((state) => ({ state }));
      res.end(JSON.stringify(req.url.startsWith('/api/states/') ? { state: 'off' } : [states]));
      return;
    }
    received.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    res.writeHead(status);
    res.end('[]');
  });
  await new Promise(resolve => ha.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => ha.close(resolve)));
  const target = { mode: 'events', url: '' };
  const home = homeTarget({ url: `http://127.0.0.1:${ha.address().port}`, token: 'secret' });
  const server = createServer({ target, home, onEvent: eventHandler({ target, home, log: () => { } }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = event => fetch(base + '/api/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event),
  });
  assert.equal((await (await fetch(base + '/api/status')).json()).home, true);
  assert.equal((await post({ type: 'switch', id: 'a', label: 'AC', value: true, entity: 'climate.ac' })).status, 200);
  assert.equal((await post({ type: 'knob', id: 'b', label: 'Temp', value: 23, entity: 'climate.ac' })).status, 200);
  assert.equal((await post({ type: 'slider', id: 'c', label: 'Plain', value: 3 })).status, 200);
  assert.deepEqual(received, [
    { url: '/api/services/climate/set_hvac_mode', auth: 'Bearer secret', body: { entity_id: 'climate.ac', hvac_mode: 'heat' } },
    { url: '/api/services/climate/set_temperature', auth: 'Bearer secret', body: { entity_id: 'climate.ac', temperature: 23 } },
  ]);
  assert.equal((await post({ type: 'slider', id: 'd', label: 'S', value: 3, entity: 'sensor.temp' })).status, 502);
  status = 401;
  assert.equal((await post({ type: 'switch', id: 'a', label: 'AC', value: false, entity: 'climate.ac' })).status, 502);
  const plain = eventHandler({ target, log: () => { } });
  await assert.rejects(plain({ type: 'switch', id: 'a', label: 'AC', value: true, entity: 'climate.ac' }), /HA_URL/);
});

test('climate controls with a mode set it instead of plain turn_on', () => {
  const ac = (type, value, mode) => homeCall({ type, id: 'i', label: 'AC', entity: 'climate.ac', value, mode });
  assert.deepEqual(ac('switch', true, 'heat'), { domain: 'climate', service: 'set_hvac_mode', data: { entity_id: 'climate.ac', hvac_mode: 'heat' } });
  assert.equal(ac('switch', false, 'heat').service, 'turn_off');
  assert.equal(ac('switch', true).service, 'turn_on');
  assert.equal(ac('button', undefined, 'cool').data.hvac_mode, 'cool');
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, entity: 'climate.ac', mode: 'heat' }), true);
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, entity: 'climate.ac', mode: 'warm' }), false);
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, entity: 'light.desk', mode: 'heat' }), false);
  assert.equal(validEvent({ type: 'knob', id: 'a', label: 'A', value: 20, entity: 'climate.ac', mode: 'heat' }), false);
  assert.equal(validEvent({ type: 'switch', id: 'a', label: 'A', value: true, mode: 'heat' }), false);
});

test('lists several input devices and sends each request to the one it names', async (t) => {
  assert.deepEqual(detectInputTargets(''), [{ mode: 'events', url: '' }]);
  assert.deepEqual(detectInputTargets(' http://127.0.0.1:8033/pb-one ; http://10.0.0.2/ph-two;;http://10.0.0.3/pb-one; ').map((d) => [d.id, d.mode]),
    [['pb-one', 'pob'], ['ph-two', 'pico-hid'], ['pb-one-2', 'pob']]);
  assert.throws(() => detectInputTargets('http://127.0.0.1:8033/pb-one;http://localhost/'), /exactly one/);

  const got = [];
  const device = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    got.push(`${req.method} ${req.url} ${body}`);
    res.end('OK');
  });
  await new Promise(resolve => device.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => device.close(resolve)));
  const at = `http://127.0.0.1:${device.address().port}`;
  const server = createServer({ targets: detectInputTargets(`${at}/pb-one;${at}/ph-two`) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const status = async (query) => (await fetch(base + '/api/status' + query)).json();
  assert.deepEqual(await status(''), { ok: true, mode: 'pob', id: 'pb-one', reachable: true, view: true, home: false, devices: ['pb-one', 'ph-two'] });
  assert.deepEqual(await status('?device=ph-two'), { ok: true, mode: 'pico-hid', id: 'ph-two', reachable: true, view: false, home: false, devices: ['pb-one', 'ph-two'] });
  assert.equal((await status('?device=gone')).id, 'pb-one');
  got.length = 0;
  const post = (query) => fetch(base + '/api/events' + query, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'key', key: 'Enter' }),
  });
  assert.equal((await post('?device=ph-two')).status, 200);
  assert.equal((await post('')).status, 200);
  assert.deepEqual(got, ['POST /ph-two keycode=ENTER', 'POST /pb-one keycode=ENTER']);
  assert.equal((await fetch(base + '/api/view?device=ph-two')).status, 404);
});
