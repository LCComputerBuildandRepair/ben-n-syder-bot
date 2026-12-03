'use strict';
/** Joins and leaves: welcome post, logs, stat counter. Exports two event handlers. */
const { Events, ActionRowBuilder } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { channel, log } = require('../utils/helpers');
const stats = require('../services/stats');
const { link } = require('../panels');

module.exports = [
  {
    name: Events.GuildMemberAdd,
    async execute(member) {
      if (member.guild.id !== config.guildId) return;
      if (member.user.bot) {
        const botRole = db.roleId('bot');
        if (botRole) member.roles.add(botRole).catch(() => {});
        return;
      }
      const ch = await channel(member.guild, 'welcome');
      const rules = db.channelId('rules');
      const humans = member.guild.members.cache.filter((m) => !m.user.bot).size;
      await ch?.send({
        content: `${member}`,
        embeds: [E.brand(`Welcome, ${member.displayName}! 👋`, `You're member **#${humans || member.guild.memberCount}**.\n${rules ? `Accept the rules in <#${rules}> to unlock everything.` : ''}`)
          .setThumbnail(member.displayAvatarURL({ size: 256 }))],
        components: [new ActionRowBuilder().addComponents(link('Website', config.siteUrl, '🌐'), link('Twitch', config.links.twitch, '💜'))],
        allowedMentions: { users: [member.id] },
      }).catch(() => {});
      const age = Math.floor((Date.now() - member.user.createdTimestamp) / 864e5);
      log(member.guild, E.info('📥 Joined', `${member} (${member.user.tag})\nAccount age: **${age} days**${age < 7 ? ' ⚠️ new account' : ''}`));
      stats.refresh(member.guild).catch(() => {});
      require('../services/site').pushSoon();
    },
  },
  {
    name: Events.GuildMemberRemove,
    async execute(member) {
      if (member.guild.id !== config.guildId) return;
      log(member.guild, E.warn('📤 Left', `${member.user.tag} (${member.id})${member.joinedTimestamp ? `\nWas here ${Math.round((Date.now() - member.joinedTimestamp) / 864e5)} days` : ''}`));
      stats.refresh(member.guild).catch(() => {});
    },
  },
];
