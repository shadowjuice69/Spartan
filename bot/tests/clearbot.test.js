const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config/config');
const handler = require('../handlers/commands/clearbotHandler');
const commands = require('../core/commands');

const { validateCleanupIds, isCleanupChannel, runCleanup, safeEditReply } = handler;

const DAY = 24 * 60 * 60 * 1000;
const CHANNEL = '1546379989484830730';
const AUTHOR = '1518122625354956820';
const OTHER = '222222222222222222';

test('clearbot fails closed when either configured ID is missing', () => {
  assert.deepEqual(validateCleanupIds(null, AUTHOR), { ok: false, reason: 'missing' });
  assert.deepEqual(validateCleanupIds(CHANNEL, null), { ok: false, reason: 'missing' });
});

test('clearbot rejects malformed configured IDs', () => {
  assert.deepEqual(validateCleanupIds('not-a-channel', AUTHOR), { ok: false, reason: 'invalid' });
  assert.deepEqual(validateCleanupIds(CHANNEL, '123'), { ok: false, reason: 'invalid' });
});

test('clearbot accepts valid Discord snowflakes', () => {
  assert.deepEqual(validateCleanupIds(CHANNEL, AUTHOR), { ok: true });
});

test('clearbot only runs in its configured channel', () => {
  assert.equal(isCleanupChannel(CHANNEL, CHANNEL), true);
  assert.equal(isCleanupChannel('111111111111111111', CHANNEL), false);
  assert.equal(isCleanupChannel(CHANNEL, null), false);
});

// ---- helpers: a tiny stand-in for discord.js Collection and messages

class FakeCollection extends Map {
  filter(fn) {
    const out = new FakeCollection();
    for (const [k, v] of this) if (fn(v, k)) out.set(k, v);
    return out;
  }
  last() {
    let v;
    for (const x of this.values()) v = x;
    return v;
  }
}

function makeChannel(now, specs) {
  const log = { bulk: [], single: [] };
  const batch = new FakeCollection();
  for (const [id, authorId, ageDays] of specs) {
    batch.set(id, {
      id,
      author: { id: authorId },
      createdTimestamp: now - ageDays * DAY,
      delete: async () => { log.single.push(id); },
    });
  }
  const channel = {
    isTextBased: () => true,
    messages: { fetch: async () => batch },
    bulkDelete: async (col) => { log.bulk.push([...col.keys()]); return { size: col.size }; },
  };
  return { channel, log };
}

test('cleanup bulk-deletes messages under 14 days and deletes older ones one by one', async () => {
  const now = Date.now();
  const { channel, log } = makeChannel(now, [
    ['recent13', AUTHOR, 13],
    ['old15', AUTHOR, 15],
    ['other1', OTHER, 1],
    ['fresh1', AUTHOR, 1],
    ['edge14', AUTHOR, 14],
  ]);
  const client = { channels: { fetch: async () => channel } };
  const result = await runCleanup({ client, channelId: CHANNEL, authorId: AUTHOR, now });
  assert.deepEqual(log.bulk, [['recent13', 'fresh1']]);
  assert.deepEqual(log.single, ['old15', 'edge14']); // exactly 14 days counts as old
  assert.equal(result.deleted, 4);
  assert.equal(result.scanned, 5);
  assert.ok(![...log.bulk.flat(), ...log.single].includes('other1'), 'other authors are never touched');
});

test('cleanup keeps going when an old message cannot be deleted', async () => {
  const now = Date.now();
  const { channel, log } = makeChannel(now, [['oldA', AUTHOR, 20], ['oldB', AUTHOR, 21]]);
  const first = channel.messages.fetch;
  const batch = await first();
  batch.get('oldA').delete = async () => { throw new Error('Unknown Message'); };
  const client = { channels: { fetch: async () => channel } };
  const result = await runCleanup({ client, channelId: CHANNEL, authorId: AUTHOR, now });
  assert.deepEqual(log.single, ['oldB']);
  assert.equal(result.deleted, 1);
});

test('cleanup refuses bad IDs before touching Discord', async () => {
  const client = { channels: { fetch: async () => { throw new Error('should not fetch'); } } };
  await assert.rejects(runCleanup({ client, channelId: 'x', authorId: AUTHOR }), /missing or invalid/);
});

// ---- the command handler's gates

function fakeInteraction(over = {}) {
  const calls = { replies: [], defers: 0, edits: [], dms: [] };
  const interaction = {
    guildId: '1',
    channelId: CHANNEL,
    memberPermissions: { has: () => true },
    user: { id: '9', send: async (p) => { calls.dms.push(p); } },
    client: { channels: { fetch: async () => ({ isTextBased: () => false }) } },
    reply: async (p) => { calls.replies.push(p); },
    deferReply: async () => { calls.defers++; },
    editReply: async (p) => { calls.edits.push(p); },
    ...over,
  };
  return { interaction, calls };
}

async function withConfig(channelId, authorId, fn) {
  const saved = [config.cleanupChannelId, config.cleanupAuthorId];
  config.cleanupChannelId = channelId;
  config.cleanupAuthorId = authorId;
  try { await fn(); } finally { [config.cleanupChannelId, config.cleanupAuthorId] = saved; }
}

test('handler rejects use outside a server', async () => {
  const { interaction, calls } = fakeInteraction({ guildId: null });
  await handler(interaction);
  assert.match(calls.replies[0].content, /server/);
  assert.equal(calls.replies[0].ephemeral, true);
  assert.equal(calls.defers, 0);
});

test('handler rejects non-administrators', async () => {
  await withConfig(CHANNEL, AUTHOR, async () => {
    const { interaction, calls } = fakeInteraction({ memberPermissions: { has: () => false } });
    await handler(interaction);
    assert.match(calls.replies[0].content, /Administrator/);
    assert.equal(calls.replies[0].ephemeral, true);
    assert.equal(calls.defers, 0);
  });
});

test('handler is disabled when the env IDs are missing or malformed', async () => {
  for (const [c, a] of [[null, AUTHOR], [CHANNEL, null], ['bad', AUTHOR]]) {
    await withConfig(c, a, async () => {
      const { interaction, calls } = fakeInteraction();
      await handler(interaction);
      assert.match(calls.replies[0].content, /disabled/);
      assert.equal(calls.defers, 0);
    });
  }
});

test('handler rejects the wrong channel', async () => {
  await withConfig(CHANNEL, AUTHOR, async () => {
    const { interaction, calls } = fakeInteraction({ channelId: '111111111111111111' });
    await handler(interaction);
    assert.match(calls.replies[0].content, /configured cleanup channel/);
    assert.equal(calls.defers, 0);
  });
});

test('a second cleanup is refused while one is running, then allowed again', async () => {
  await withConfig(CHANNEL, AUTHOR, async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const slow = fakeInteraction({ client: { channels: { fetch: () => gate } } });
    const running = handler(slow.interaction);
    await new Promise((resolve) => setImmediate(resolve));

    const second = fakeInteraction();
    await handler(second.interaction);
    assert.match(second.calls.replies[0].content, /already running/);
    assert.equal(second.calls.defers, 0);

    release({ isTextBased: () => false }); // cleanup fails fast, which must still release the guard
    await running;
    assert.match(slow.calls.edits[0], /Cleanup failed/);

    const third = fakeInteraction();
    await handler(third.interaction);
    assert.equal(third.calls.defers, 1);
    assert.equal(third.calls.replies.length, 0);
  });
});

// ---- expired interaction token

test('result falls back to a private DM when the reply cannot be edited', async () => {
  const { interaction, calls } = fakeInteraction({ editReply: async () => { throw new Error('Invalid Webhook Token'); } });
  assert.equal(await safeEditReply(interaction, 'done'), true);
  assert.deepEqual(calls.dms, ['done']);
});

test('a failed reply and a failed DM are logged, never thrown or posted publicly', async () => {
  const { interaction, calls } = fakeInteraction({
    editReply: async () => { throw new Error('Invalid Webhook Token'); },
    user: { id: '9', send: async () => { throw new Error('Cannot send messages to this user'); } },
  });
  assert.equal(await safeEditReply(interaction, 'done'), false);
  assert.equal(calls.dms.length, 0);
});

test('a working reply does not DM anyone', async () => {
  const { interaction, calls } = fakeInteraction();
  assert.equal(await safeEditReply(interaction, 'done'), true);
  assert.deepEqual(calls.edits, ['done']);
  assert.equal(calls.dms.length, 0);
});

// ---- registration

test('/clearbot is registered as an administrator-only, server-only command', () => {
  const cmd = commands.topLevel.find((c) => c.name === 'clearbot');
  assert.ok(cmd, 'clearbot must be in topLevel or the next boot deletes it');
  assert.equal(cmd.default_member_permissions, '8');
  assert.equal(cmd.dm_permission, false);
  assert.equal(cmd.options, undefined, 'no arguments, so IDs cannot be overridden');
});
