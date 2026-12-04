import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, runInNewContext } from 'node:vm';

const html = await readFile(new URL('./public/webctr.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

test('frontend avoids syntax and APIs unavailable on old iPad Safari', () => {
  new Script(script);
  // Guard the compatibility-sensitive APIs that previously stopped startup.
  // This is a regression guard, not a substitute for testing on real hardware.
  const code = script.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /=>|\?\.|`|\b(?:const|let|async|await)\s|catch\s*\{/);
  assert.doesNotMatch(code, /\b(?:fetch|Promise|AbortSignal|globalThis|Map|Set)\b|\.(?:at|includes|find|findIndex|append|replaceChildren)\s*\(/);
  assert.match(code, /new XMLHttpRequest\(\)/);
  assert.match(code, /addEventListener\(\s*['"]touchstart['"]/);
  assert.match(code, /addEventListener\(\s*['"]touchmove['"]/);
});

test('modal stays hidden before startup and does not need native dialog support', () => {
  assert.match(html, /id="add-overlay"[^>]*hidden/);
  assert.match(html, /id="add-dialog"[^>]*role="dialog"/);
  assert.doesNotMatch(html, /<dialog\b/);
  assert.match(html, /\.mode\s*\{[^}]*top:\s*0;[^}]*right:\s*0;[^}]*bottom:\s*0;[^}]*left:\s*0;/);
});

test('keyboard forwards full edits but previews only the final Unicode character', () => {
  assert.match(html, /id="key-preview"[^>]*><\/span>/);
  const events = [];
  const input = { value: '', setSelectionRange() { } };
  const preview = { textContent: '', hidden: true };
  const typed = { textContent: '', scrollHeight: 0 };
  const context = {
    $: (id) => id === 'key-preview' ? preview : id === 'typed-preview' ? typed : input,
    send: (event) => events.push(JSON.parse(JSON.stringify(event))),
    each: (items, callback) => items.forEach(callback),
  };
  const start = script.indexOf('function characters(text)');
  const end = script.search(/input\.addEventListener\(\s*['"]compositionstart['"]/);
  assert.ok(start >= 0 && end > start);
  runInNewContext(script.slice(start, end), context);
  const edit = (value) => { input.value = value; context.textChanged(); };
  edit('');
  assert.equal(preview.textContent, '');
  edit('a');
  edit('ab');
  assert.equal(input.value, 'b');
  assert.equal(preview.textContent, 'b');
  assert.equal(typed.textContent, 'ab');
  edit('b日本語');
  assert.equal(input.value, '語');
  edit('語😀');
  assert.equal(input.value, '😀');
  edit('');
  assert.equal(input.value, '');
  assert.equal(preview.textContent, '⌫');
  assert.equal(preview.hidden, false);
  assert.equal(typed.textContent, 'ab日本語😀⌫');
  assert.deepEqual(events, [
    { type: 'text', text: 'a' },
    { type: 'text', text: 'b' },
    { type: 'text', text: '日本語' },
    { type: 'text', text: '😀' },
    { type: 'key', key: 'Backspace' },
  ]);
  // Replacement/autocorrect deletes the old baseline, not the remote history.
  edit('hello');
  assert.equal(preview.hidden, false);
  assert.equal(preview.textContent, 'o');
  edit('O');
  assert.equal(input.value, 'O');
  assert.deepEqual(events.slice(-3), [
    { type: 'text', text: 'hello' },
    { type: 'key', key: 'Backspace' },
    { type: 'text', text: 'O' },
  ]);
  const count = events.length;
  context.showKey('Enter');
  assert.equal(input.value, '');
  assert.equal(preview.textContent, '⏎');
  edit('z');
  assert.equal(input.value, 'z');
  assert.equal(preview.hidden, false);
  assert.equal(preview.textContent, 'z');
  assert.deepEqual(events.slice(count), [{ type: 'text', text: 'z' }]);
  context.showKey('ArrowLeft', { metaKey: true });
  assert.equal(preview.textContent, '⌘←');
  edit('123456789😀');
  assert.equal(typed.textContent, '456789😀');
  assert.equal(Array.from(typed.textContent).length, 7);
  context.sendKeyboard({ type: 'key', key: 'Enter' });
  context.showKey('Enter');
  assert.equal(typed.textContent, '56789😀⏎');
  assert.equal(preview.textContent, '⏎');
  assert.doesNotMatch(typed.textContent, /[\r\n]/);
  assert.deepEqual(events.at(-1), { type: 'key', key: 'Enter' });
  context.sendKeyboard({ type: 'key', key: 'Tab' });
  assert.ok(typed.textContent.endsWith('⏎⇥'));
  assert.doesNotMatch(typed.textContent, /\t/);
  context.sendKeyboard({ type: 'key', key: 'Backspace' });
  assert.ok(typed.textContent.endsWith('⏎⇥⌫'));
  assert.deepEqual(events.at(-1), { type: 'key', key: 'Backspace' });
});
