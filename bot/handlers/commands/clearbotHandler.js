const { PermissionFlagsBits } = require('discord.js');
const config = require('../../config/config');
const logger = require('../../services/logger');
const errorHandler = require('../../services/errorHandler');

function validateCleanupIds(channelId, authorId) {
  if (!channelId || !authorId) return { ok: false, reason: 'missing' };
  if (!/^\\d{17,20}$/.test(String(channelId)) || !/^\\d{17,20}$/.test(String(authorId))) {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true };
}

function isCleanupChannel(actualChannelId, configuredChannelId) {
  return Boolean(configuredChannelId) && String(actualChannelId) === String(configuredChannelId);
}

async function runCleanup({ client, channelId, authorId, now = Date.now() }) {
  const validation = validateCleanupIds(channelId, authorId);
  if (!validation.ok) throw new Error('Cleanup channel and author IDs are missing or invalid.');

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.messages) {
    throw new Error('The configured cleanup channel is not a text channel I can read.');
  }

  let before;
  let deleted = 0;
  let scanned = 0;

  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;

    scanned += batch.size;
    const targets = batch.filter(message => message.author?.id === authorId);
    if (targets.size) {
      const removable = targets.filter(message => now - message.createdTimestamp < 14 * 24 * 60 * 60 * 1000);
      const old = targets.filter(message => now - message.createdTimestamp >= 14 * 24 * 60 * 60 * 1000);

      if (removable.size) deleted += (await channel.bulkDelete(removable, true)).size;
      for (const message of old.values()) {
        try {
          await message.delete();
          deleted++;
        } catch (error) {
          logger.warn(`[CLEARBOT] Could not delete old message ${message.id}: ${error.message}`);
        }
      }
    }

    before = batch.last()?.id;
    if (!before || batch.size < 100) break;
  }

  return { deleted, scanned, channelId, authorId };
}

module.exports = async function clearbotHandler(interaction) {
  if (!interaction.guildId) {
    return interaction.reply({ content: '❌ /clearbot can only be used in a server.', ephemeral: true });
  }
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({ content: '❌ Discord Administrator permission is required.', ephemeral: true });
  }

  const { cleanupChannelId, cleanupAuthorId } = config;
  const validation = validateCleanupIds(cleanupChannelId, cleanupAuthorId);
  if (!validation.ok) {
    logger.warn(`[CLEARBOT] Ignored: configured cleanup IDs are ${validation.reason}`);
    return interaction.reply({
      content: '❌ Cleanup is disabled until valid CLEANUP_CHANNEL_ID and CLEANUP_AUTHOR_ID values are configured.',
      ephemeral: true,
    });
  }
  if (!isCleanupChannel(interaction.channelId, cleanupChannelId)) {
    return interaction.reply({ content: `❌ Run /clearbot in the configured cleanup channel <#${cleanupChannelId}>.`, ephemeral: true });
  }

  await interaction.deferReply({ ephemeral: true });
  try {
    const result = await runCleanup({
      client: interaction.client,
      channelId: cleanupChannelId,
      authorId: cleanupAuthorId,
    });
    await interaction.editReply(
      `✅ Cleared ${result.deleted} message(s) from <#${result.channelId}> posted by <@${result.authorId}>. Scanned ${result.scanned} message(s).`
    );
    logger.info(`[CLEARBOT] deleted=${result.deleted} scanned=${result.scanned} channel=${result.channelId} actor=${interaction.user.id}`);
  } catch (error) {
    errorHandler.handle(error, { source: 'discord.clearbot' });
    await interaction.editReply(`❌ Cleanup failed: ${errorHandler.userMessage(error)}`);
  }
};

module.exports.validateCleanupIds = validateCleanupIds;
module.exports.isCleanupChannel = isCleanupChannel;
module.exports.runCleanup = runCleanup;
