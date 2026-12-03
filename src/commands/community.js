'use strict';
/** Everyday member commands: /rank /leaderboard /socials /schedule /suggest /website /help */
const { SlashCommandBuilder, ActionRowBuilder } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { EPH, ts } = require('../utils/helpers');
const levels = require('../services/levels');
const suggestions = require('../services/suggestions');
const { LEVEL_ROLES } = require('../structure');
const { socialsRow, link } = require('../panels');

const bar = (frac, n = 14) => '▰'.repeat(Math.round(frac * n)) + '▱'.repeat(n - Math.round(frac * n));

module.exports = [
  {
    data: new SlashCommandBuilder().setName('rank').setDescription('Your level and XP (or someone else\'s)')
      .addUserOption((o) => o.setName('member').setDescription('Who?')),
    async execute(i) {
      const user = i.options.getUser('member') || i.user;
      const rec = db.level(user.id);
      const { level, into, need } = levels.levelFromXp(rec.xp);
      const position = db.topLevels(10000).findIndex((r) => r.id === user.id) + 1;
      const next = LEVEL_ROLES.find((r) => r.level > level);
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      return i.reply({
        embeds: [E.brand(`${member?.displayName || user.username} · Level ${level}`, `${bar(into / need)}  ${into}/${need} XP`)
          .setThumbnail(user.displayAvatarURL({ size: 128 }))
          .addFields(
            { name: 'Rank', value: position ? `#${position}` : '—', inline: true },
            { name: 'Messages', value: String(rec.messages || 0), inline: true },
            { name: 'Voice', value: `${Math.round((rec.voiceMinutes || 0) / 6) / 10}h`, inline: true },
            ...(next ? [{ name: 'Next role', value: `**${next.name}** at level ${next.level}` }] : []),
          )],
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('leaderboard').setDescription('Top 10 most active members'),
    async execute(i) {
      const top = db.topLevels(10);
      const medals = ['🥇', '🥈', '🥉'];
      const lines = top.map((r, n) => `${medals[n] || `**${n + 1}.**`} <@${r.id}> · level **${r.level}** · ${r.xp.toLocaleString()} XP`);
      return i.reply({
        embeds: [E.brand('🏆 Leaderboard', lines.join('\n') || 'Nobody yet. Start chatting!').addFields({ name: '​', value: `Also on the website: ${config.siteUrl}/community` })],
        allowedMentions: { users: [] },
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('socials').setDescription('All of Ben\'s links'),
    async execute(i) {
      return i.reply({
        embeds: [E.brand(`${config.name}`, `🌐 **Website:** ${config.siteUrl}\n💜 **Twitch:** ${config.links.twitch}\n🎵 **TikTok:** ${config.links.tiktok}\n▶️ **YouTube:** ${config.links.youtube}\n🎞️ **Full VODs:** ${config.links.vods}\n💬 **Invite friends:** ${config.links.discord}`)],
        components: [socialsRow()],
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('schedule').setDescription('When Ben streams next'),
    async execute(i) {
      await i.deferReply();
      const evs = await require('../services/schedule').upcoming(i.guild);
      const tw = require('../services/twitch').getState();
      const lines = evs.slice(0, 8).map((e) => `${e.kind === 'stream' ? '🔴' : '🎮'} ${ts(e.start, 'F')} (${ts(e.start, 'R')}) · **${e.name}**`);
      return i.editReply({
        embeds: [E.brand('📅 Schedule', `${tw.live ? `**🔴 Ben is live right now:** ${tw.title || ''}\n\n` : ''}${lines.join('\n') || 'Nothing planned yet. Turn on **Live Alerts** in get-roles so you never miss one.'}`)],
        components: [new ActionRowBuilder().addComponents(link('Full schedule', `${config.siteUrl}/schedule`, '📅'), link('Watch live', `${config.siteUrl}/live`, '🔴'))],
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('suggest').setDescription('Suggest a game, stream idea or server idea')
      .addStringOption((o) => o.setName('idea').setDescription('Your idea').setRequired(true).setMinLength(4).setMaxLength(800))
      .addStringOption((o) => o.setName('type').setDescription('What kind of idea').addChoices(...Object.entries(suggestions.KINDS).map(([value, name]) => ({ name, value })))),
    async execute(i) {
      await i.deferReply({ flags: EPH });
      const { s, msg } = await suggestions.create(i.guild, {
        text: i.options.getString('idea'), kind: i.options.getString('type') || 'game',
        authorId: i.user.id, authorName: i.member.displayName, avatar: i.user.displayAvatarURL({ size: 64 }),
      });
      return i.editReply({ embeds: [E.ok(`Suggestion #${s.id} posted`, `[See it here](${msg.url}). People can vote on it now.`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('website').setDescription('The website, and whether you show up on it')
      .addSubcommand((s) => s.setName('link').setDescription('Get the website link'))
      .addSubcommand((s) => s.setName('privacy').setDescription('Show or hide yourself on the website leaderboard and clips wall')
        .addBooleanOption((o) => o.setName('hide').setDescription('Hide me from the website').setRequired(true))),
    async execute(i) {
      if (i.options.getSubcommand() === 'privacy') {
        const hide = i.options.getBoolean('hide');
        db.setOptOut(i.user.id, hide);
        require('../services/site').pushSoon();
        return i.reply({ embeds: [E.ok(hide ? 'Hidden from the website' : 'Visible on the website', hide ? 'Your name, avatar and clips won\'t appear on the website (updates within a couple of minutes).' : 'You can show up on the website leaderboard and clips wall again.')], flags: EPH });
      }
      return i.reply({ embeds: [E.brand('🌐 The website', `${config.siteUrl}\n\nWatch live with chat, catch past streams, see the schedule, and the community page shows this server's leaderboard, clips and top suggestions.`)], components: [new ActionRowBuilder().addComponents(link('Open the website', config.siteUrl, '🌐'))], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('help').setDescription('What this bot can do'),
    async execute(i) {
      return i.reply({
        embeds: [E.brand('🤖 Commands', [
          '**Everyone**',
          '`/rank` · `/leaderboard` · `/schedule` · `/socials`',
          '`/suggest` – idea for a game or stream (people vote)',
          '`/lfg` – find people to play with',
          '`/website` – site link, or hide yourself from it',
          '',
          '**Mods**',
          '`/gamenight` · `/giveaway` · `/announce` · `/live`',
          '`/warn` · `/warnings` · `/timeout` · `/kick` · `/ban` · `/purge`',
          '`/setup` · `/panel`',
          '',
          `XP comes from chatting and voice. Roles at level ${LEVEL_ROLES.map((r) => r.level).join(', ')}.`,
        ].join('\n'))],
        flags: EPH,
      });
    },
  },
];
