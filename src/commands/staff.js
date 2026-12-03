'use strict';
/** Mod/streamer tools: /gamenight /giveaway /announce /poll /live /panel */
const {
  SlashCommandBuilder, PermissionFlagsBits: P, ChannelType,
  GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel,
} = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { EPH, channel, parseDuration, zonedToUtc, ts, duration } = require('../utils/helpers');
const giveaways = require('../services/giveaways');
const panels = require('../panels');

const STAFF = P.ManageMessages;

module.exports = [
  {
    data: new SlashCommandBuilder().setName('gamenight').setDescription('Schedule a community game night (shows on Discord + the website)')
      .setDefaultMemberPermissions(STAFF)
      .addStringOption((o) => o.setName('game').setDescription('What are we playing?').setRequired(true).setMaxLength(80))
      .addStringOption((o) => o.setName('date').setDescription('YYYY-MM-DD').setRequired(true).setMinLength(10).setMaxLength(10))
      .addStringOption((o) => o.setName('time').setDescription(`24h time HH:MM (${config.timezone})`).setRequired(true).setMaxLength(5))
      .addIntegerOption((o) => o.setName('hours').setDescription('How long (default 2)').setMinValue(1).setMaxValue(12))
      .addChannelOption((o) => o.setName('voice').setDescription('Voice channel (default: Gaming 1)').addChannelTypes(ChannelType.GuildVoice))
      .addStringOption((o) => o.setName('details').setDescription('Extra info').setMaxLength(500))
      .addBooleanOption((o) => o.setName('ping').setDescription('Ping Game Night role in announcements (default yes)')),
    async execute(i) {
      const date = i.options.getString('date'), time = i.options.getString('time');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return i.reply({ embeds: [E.err('Bad date/time', 'Use date `2026-12-05` and time `20:00`.')], flags: EPH });
      const start = zonedToUtc(date, time, config.timezone);
      if (!start || start < Date.now() + 60e3) return i.reply({ embeds: [E.err('That time has passed', 'Pick a time in the future.')], flags: EPH });
      await i.deferReply({ flags: EPH });
      const game = i.options.getString('game');
      const vc = i.options.getChannel('voice') || (await channel(i.guild, 'vc_gaming1'));
      if (!vc) return i.editReply({ embeds: [E.err('No voice channel', 'Pick one with the `voice` option.')] });
      const hours = i.options.getInteger('hours') || 2;
      const details = i.options.getString('details');
      const ev = await i.guild.scheduledEvents.create({
        name: `🎮 Game Night: ${game}`.slice(0, 100),
        scheduledStartTime: new Date(start),
        scheduledEndTime: new Date(start + hours * 36e5),
        privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
        entityType: GuildScheduledEventEntityType.Voice,
        channel: vc.id,
        description: `${details ? `${details}\n\n` : ''}Community game night hosted by ${i.member.displayName}. Hit "Interested" to get a reminder.`.slice(0, 1000),
        reason: `game night by ${i.user.tag}`,
      });
      if (i.options.getBoolean('ping') !== false) {
        const ann = await channel(i.guild, 'announcements');
        const role = db.roleId('ping_gamenight');
        if (ann) {
          await ann.send({
            content: `${role ? `<@&${role}> ` : ''}🎮 **Game night: ${game}** · ${ts(start, 'F')} (${ts(start, 'R')}) in ${vc}\n${ev.url}`,
            allowedMentions: { roles: role ? [role] : [] },
          }).catch(() => {});
        }
      }
      return i.editReply({ embeds: [E.ok('Game night scheduled', `**${game}** ${ts(start, 'F')} in ${vc}.\nIt's on the server events list and the website schedule.\n${ev.url}`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('giveaway').setDescription('Run a giveaway')
      .setDefaultMemberPermissions(STAFF)
      .addSubcommand((s) => s.setName('start').setDescription('Start one')
        .addStringOption((o) => o.setName('prize').setDescription('What are you giving away?').setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName('length').setDescription('How long, e.g. 30m, 2h, 1d').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners (default 1)').setMinValue(1).setMaxValue(20))
        .addIntegerOption((o) => o.setName('min_level').setDescription('Minimum level to enter').setMinValue(1).setMaxValue(100))
        .addChannelOption((o) => o.setName('channel').setDescription('Where (default #giveaways)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
      .addSubcommand((s) => s.setName('end').setDescription('End one now').addStringOption((o) => o.setName('message_id').setDescription('Giveaway message ID').setRequired(true).setAutocomplete(true)))
      .addSubcommand((s) => s.setName('reroll').setDescription('Pick new winners').addStringOption((o) => o.setName('message_id').setDescription('Giveaway message ID').setRequired(true).setAutocomplete(true))),
    async autocomplete(i) {
      const sub = i.options.getSubcommand();
      const list = Object.entries(db.d.giveaways).filter(([, g]) => (sub === 'end' ? !g.ended : g.ended)).slice(-25).reverse();
      await i.respond(list.map(([id, g]) => ({ name: `${g.prize}`.slice(0, 90), value: id })));
    },
    async execute(i) {
      const sub = i.options.getSubcommand();
      if (sub === 'start') {
        const ms = parseDuration(i.options.getString('length'));
        if (!ms || ms < 60e3 || ms > 30 * 864e5) return i.reply({ embeds: [E.err('Bad length', 'Use something like `30m`, `2h`, `1d` (1 minute to 30 days).')], flags: EPH });
        const ch = i.options.getChannel('channel') || (await channel(i.guild, 'giveaways')) || i.channel;
        const msg = await giveaways.start(ch, { prize: i.options.getString('prize'), ms, winners: i.options.getInteger('winners') || 1, hostId: i.user.id, requirement: i.options.getInteger('min_level') });
        return i.reply({ embeds: [E.ok('Giveaway started', `[Jump to it](${msg.url}) · ends in ${duration(ms)}`)], flags: EPH });
      }
      const id = i.options.getString('message_id');
      if (!db.d.giveaways[id]) return i.reply({ embeds: [E.err('Not found', 'No giveaway with that message ID.')], flags: EPH });
      await i.deferReply({ flags: EPH });
      const g = await giveaways.end(i.client, id, { reroll: sub === 'reroll' });
      return i.editReply({ embeds: [E.ok(sub === 'reroll' ? 'Rerolled' : 'Ended', g.winnerIds.length ? `Winner(s): ${g.winnerIds.map((x) => `<@${x}>`).join(', ')}` : 'Nobody to pick.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('announce').setDescription('Post an announcement (also shows on the website)')
      .setDefaultMemberPermissions(STAFF)
      .addStringOption((o) => o.setName('title').setDescription('Headline').setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName('message').setDescription('Body (use \\n for new lines)').setRequired(true).setMaxLength(3500))
      .addStringOption((o) => o.setName('ping').setDescription('Who to ping').addChoices(
        { name: 'Nobody', value: 'none' }, { name: 'News role', value: 'ping_news' }, { name: 'Live Alerts role', value: 'ping_live' },
        { name: 'Game Night role', value: 'ping_gamenight' }, { name: '@everyone', value: 'everyone' }))
      .addAttachmentOption((o) => o.setName('image').setDescription('Optional image')),
    async execute(i) {
      const ch = await channel(i.guild, 'announcements');
      if (!ch) return i.reply({ embeds: [E.err('No announcements channel', 'Run /setup first.')], flags: EPH });
      const ping = i.options.getString('ping') || 'none';
      const roleId = ping.startsWith('ping_') ? db.roleId(ping) : null;
      const title = i.options.getString('title');
      const body = i.options.getString('message').replace(/\\n/g, '\n');
      const embed = E.brand(title, body).setAuthor({ name: i.member.displayName, iconURL: i.user.displayAvatarURL({ size: 64 }) });
      const img = i.options.getAttachment('image');
      if (img?.contentType?.startsWith('image/')) embed.setImage(img.url);
      const msg = await ch.send({
        content: ping === 'everyone' ? '@everyone' : roleId ? `<@&${roleId}>` : undefined,
        embeds: [embed],
        allowedMentions: ping === 'everyone' ? { parse: ['everyone'] } : { roles: roleId ? [roleId] : [] },
      });
      if (ch.type === ChannelType.GuildAnnouncement) msg.crosspost().catch(() => {});
      // the messageCreate listener captures this for the website too, but set it directly so it's exact
      db.d.lastAnnouncement = { title, text: body.slice(0, 600), at: Date.now(), url: msg.url, by: i.member.displayName };
      db.save();
      require('../services/site').pushSoon();
      return i.reply({ embeds: [E.ok('Announced', `[View it](${msg.url})`)], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('poll').setDescription('Quick native poll')
      .setDefaultMemberPermissions(STAFF)
      .addStringOption((o) => o.setName('question').setDescription('The question').setRequired(true).setMaxLength(300))
      .addStringOption((o) => o.setName('options').setDescription('Answers separated by | (e.g. GTA | Fortnite | Souls)').setRequired(true))
      .addIntegerOption((o) => o.setName('hours').setDescription('How long (default 24)').setMinValue(1).setMaxValue(168))
      .addBooleanOption((o) => o.setName('multi').setDescription('Allow picking more than one')),
    async execute(i) {
      const answers = i.options.getString('options').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 10);
      if (answers.length < 2) return i.reply({ embeds: [E.err('Need 2+ answers', 'Separate them with `|`.')], flags: EPH });
      await i.reply({
        poll: {
          question: { text: i.options.getString('question') },
          answers: answers.map((text) => ({ text: text.slice(0, 55) })),
          duration: i.options.getInteger('hours') || 24,
          allowMultiselect: !!i.options.getBoolean('multi'),
        },
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('live').setDescription('Stream status / force a live check')
      .setDefaultMemberPermissions(STAFF),
    async execute(i) {
      await i.deferReply({ flags: EPH });
      const tw = require('../services/twitch');
      await tw.tick();
      const s = tw.getState();
      const site = require('../services/site').status();
      return i.editReply({
        embeds: [E.brand(s.live ? '🔴 Live' : '⚫ Offline', [
          s.live ? `**${s.title || ''}**\n${s.game || ''} · ${s.viewers ?? '?'} viewers` : 'Not streaming right now.',
          '',
          `Data source: **${config.twitchClientId ? 'Twitch API' : 'decapi (add Twitch keys for more detail)'}**`,
          s.followers != null ? `Followers: **${s.followers}**` : null,
          `Website sync: **${site.enabled ? (site.lastPush ? `last push ${ts(site.lastPush, 'R')}` : 'waiting for first push') : 'off (no SITE_BRIDGE_SECRET)'}**${site.lastError ? `\n⚠️ ${site.lastError}` : ''}`,
        ].filter((x) => x !== null).join('\n'))],
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('panel').setDescription('Re-post or refresh a bot panel')
      .setDefaultMemberPermissions(P.ManageGuild)
      .addStringOption((o) => o.setName('which').setDescription('Panel').setRequired(true).addChoices(...panels.keys.map((k) => ({ name: k, value: k })), { name: 'all', value: 'all' }))
      .addBooleanOption((o) => o.setName('repost').setDescription('Delete and post fresh instead of editing')),
    async execute(i) {
      await i.deferReply({ flags: EPH });
      const which = i.options.getString('which');
      const keys = which === 'all' ? panels.keys : [which];
      const out = [];
      for (const k of keys) out.push(`**${k}:** ${(await panels.publish(i.guild, k, { force: !!i.options.getBoolean('repost') }).catch((e) => `error (${e.message})`)) || 'channel missing, run /setup'}`);
      if (which === 'all') await require('../services/schedule').sync(i.guild).catch(() => {});
      return i.editReply({ embeds: [E.ok('Panels', out.join('\n'))] });
    },
  },
];
