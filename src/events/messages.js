'use strict';
/** Messages: XP, clip capture, announcement tracking, light spam guard, edit/delete logs. */
const { Events } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { isStaff, log } = require('../utils/helpers');
const levels = require('../services/levels');
const clips = require('../services/clips');

const recent = new Map(); // userId -> timestamps

function spamCheck(message) {
  if (isStaff(message.member)) return false;
  const now = Date.now();
  const list = (recent.get(message.author.id) || []).filter((t) => now - t < config.spam.seconds * 1000);
  list.push(now);
  recent.set(message.author.id, list);
  if (list.length < config.spam.messages) return false;
  recent.delete(message.author.id);
  message.member.timeout(config.spam.timeoutMinutes * 60e3, 'Spamming').catch(() => {});
  message.channel.send({ content: `${message.author}, slow down. Timed out for ${config.spam.timeoutMinutes} minutes.`, allowedMentions: { users: [message.author.id] } }).catch(() => {});
  log(message.guild, E.warn('⏱️ Auto-timeout', `${message.author} sent ${config.spam.messages} messages in ${config.spam.seconds}s in ${message.channel}.`));
  return true;
}

module.exports = [
  {
    name: Events.MessageCreate,
    async execute(message) {
      if (!message.guild || message.guild.id !== config.guildId || message.author.bot || !message.member) return;
      if (spamCheck(message)) return;

      // the latest staff post in #announcements is shown on the website
      if (message.channelId === db.channelId('announcements') && isStaff(message.member) && message.content) {
        db.d.lastAnnouncement = { text: message.content.slice(0, 600), by: message.member.displayName, at: message.createdTimestamp, url: message.url };
        db.save();
        require('../services/site').pushSoon();
      }
      await clips.onMessage(message).catch(() => {});
      await levels.onMessage(message).catch(() => {});
    },
  },
  {
    name: Events.MessageDelete,
    async execute(message) {
      if (!message.guild || message.guild.id !== config.guildId) return;
      clips.onDelete(message.id);
      if (db.d.suggestions[message.id]) { delete db.d.suggestions[message.id]; db.save(); }
      if (message.partial || message.author?.bot || !message.content) return;
      if (message.channelId === db.channelId('modlog')) return;
      log(message.guild, E.warn('🗑️ Message deleted', `By ${message.author} in ${message.channel}\n>>> ${message.content.slice(0, 1000)}`));
    },
  },
  {
    name: Events.MessageUpdate,
    async execute(before, after) {
      if (!after.guild || after.guild.id !== config.guildId || after.author?.bot) return;
      if (before.partial || before.content === after.content || !before.content) return;
      log(after.guild, E.info('✏️ Message edited', `By ${after.author} in ${after.channel} · [jump](${after.url})\n**Before:** ${before.content.slice(0, 500)}\n**After:** ${(after.content || '').slice(0, 500)}`));
      if (after.channelId === db.channelId('clips')) clips.onMessage(after).catch(() => {});
    },
  },
];
