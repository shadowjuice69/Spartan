const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCleanupIds, isCleanupChannel } = require('../handlers/commands/clearbotHandler');

test('clearbot fails closed when either configured ID is missing', () => {
  assert.deepEqual(validateCleanupIds(null, '1518122625354956820'), { ok: false, reason: 'missing' });
  assert.deepEqual(validateCleanupIds('1546379989484830730', null), { ok: false, reason: 'missing' });
});

test('clearbot rejects malformed configured IDs', () => {
  assert.deepEqual(validateCleanupIds('not-a-channel', '1518122625354956820'), { ok: false, reason: 'invalid' });
  assert.deepEqual(validateCleanupIds('1546379989484830730', '123'), { ok: false, reason: 'invalid' });
});

test('clearbot accepts valid Discord snowflakes', () => {
  assert.deepEqual(validateCleanupIds('1546379989484830730', '1518122625354956820'), { ok: true });
});

test('clearbot only runs in its configured channel', () => {
  assert.equal(isCleanupChannel('1546379989484830730', '1546379989484830730'), true);
  assert.equal(isCleanupChannel('111111111111111111', '1546379989484830730'), false);
  assert.equal(isCleanupChannel('1546379989484830730', null), false);
});
