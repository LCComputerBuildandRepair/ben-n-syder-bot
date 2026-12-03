'use strict';
/** Moderation: /warn /warnings /timeout /kick /ban /purge. Everything is logged to #mod-logs. */
const { SlashCommandBuilder, PermissionFlagsBits: P } = require('discord.js');
const db = require('../database');
const E = require('../utils/embeds');
const { EPH, log, parseDuration, duration, ts } = require('../utils/helpers');

/** Can the moderator act on this target? (not self, not the owner, lower role than both mod and bot) */
function guard(i, target) {
  if (!target) return 'That person isn\'t in the server.';
  if (target.id === i.user.id) return 'You can\'t do that to yourself.';
  if (target.id === i.guild.ownerId) return 'That\'s the server owner.';
  if (target.user.bot) return 'That\'s a bot.';
  if (i.member.id !== i.guild.ownerId && target.roles.highest.position >= i.member.roles.highest.position) return 'They have a role equal to or higher than yours.';
  if (target.roles.highest.position >= i.guild.members.me.roles.highest.position) return 'My role is below theirs. Drag the bot\'s role higher in Server Settings → Roles.';
  return null;
}

async function dm(user, embed) {
  return user.send({ embeds: [embed] }).then(() => true).catch(() => false);
}

const userOpt = (o) => o.setName('member').setDescription('Who').setRequired(true);
const reasonOpt = (o) => o.setName('reason').setDescription('Why').setMaxLength(400);

module.exports = [
  {
    data: new SlashCommandBuilder().setName('warn').setDescription('Warn a member (DMs them, logged)')
      .setDefaultMemberPermissions(P.ModerateMembers)
      .addUserOption(userOpt)
      .addStringOption((o) => reasonOpt(o).setRequired(true)),
    async execute(i) {
      const target = i.options.getMember('member');
      const bad = guard(i, target);
      if (bad) return i.reply({ embeds: [E.err('Can\'t warn', bad)], flags: EPH });
      const reason = i.options.getString('reason');
      const list = (db.d.warnings[target.id] ||= []);
      list.push({ by: i.user.id, reason, at: Date.now() });
      db.save();
      const sent = await dm(target.user, E.warn(`⚠️ Warning in ${i.guild.name}`, `**Reason:** ${reason}\n\nThis is warning **#${list.length}**. Please read the rules.`));
      log(i.guild, E.warn('⚠️ Warn', `${target} warned by ${i.user}\n**Reason:** ${reason}\nTotal warnings: **${list.length}**`));
      return i.reply({ embeds: [E.ok('Warned', `${target} now has **${list.length}** warning(s).${sent ? '' : '\n(Their DMs are closed, so they weren\'t notified.)'}`)], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('warnings').setDescription('See or clear someone\'s warnings')
      .setDefaultMemberPermissions(P.ModerateMembers)
      .addUserOption(userOpt)
      .addBooleanOption((o) => o.setName('clear').setDescription('Clear all their warnings')),
    async execute(i) {
      const user = i.options.getUser('member');
      if (i.options.getBoolean('clear')) {
        const n = (db.d.warnings[user.id] || []).length;
        delete db.d.warnings[user.id];
        db.save();
        log(i.guild, E.info('🧹 Warnings cleared', `${user} (${n}) by ${i.user}`));
        return i.reply({ embeds: [E.ok('Cleared', `Removed ${n} warning(s) from ${user}.`)], flags: EPH });
      }
      const list = db.d.warnings[user.id] || [];
      return i.reply({
        embeds: [E.info(`Warnings for ${user.username}`, list.length ? list.map((w, n) => `**${n + 1}.** ${w.reason} · by <@${w.by}> ${ts(w.at, 'R')}`).join('\n').slice(0, 4000) : 'Clean record ✨')],
        flags: EPH,
      });
    },
  },
  {
    data: new SlashCommandBuilder().setName('timeout').setDescription('Time someone out (or lift it with length 0)')
      .setDefaultMemberPermissions(P.ModerateMembers)
      .addUserOption(userOpt)
      .addStringOption((o) => o.setName('length').setDescription('e.g. 10m, 1h, 1d (max 28d). 0 removes the timeout').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(i) {
      const target = i.options.getMember('member');
      const bad = guard(i, target);
      if (bad) return i.reply({ embeds: [E.err('Can\'t time out', bad)], flags: EPH });
      const raw = i.options.getString('length').trim();
      const reason = i.options.getString('reason') || 'No reason given';
      if (raw === '0') {
        await target.timeout(null, reason);
        log(i.guild, E.info('🔈 Timeout removed', `${target} by ${i.user}`));
        return i.reply({ embeds: [E.ok('Timeout lifted', `${target} can talk again.`)], flags: EPH });
      }
      const ms = parseDuration(raw);
      if (!ms || ms > 28 * 864e5) return i.reply({ embeds: [E.err('Bad length', 'Use `10m`, `1h`, `1d`… up to `28d`.')], flags: EPH });
      await target.timeout(ms, `${reason} (by ${i.user.tag})`);
      dm(target.user, E.warn(`⏳ Timed out in ${i.guild.name}`, `For **${duration(ms)}**.\n**Reason:** ${reason}`));
      log(i.guild, E.warn('⏳ Timeout', `${target} for **${duration(ms)}** by ${i.user}\n**Reason:** ${reason}`));
      return i.reply({ embeds: [E.ok('Timed out', `${target} for ${duration(ms)}.`)], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('kick').setDescription('Kick a member')
      .setDefaultMemberPermissions(P.KickMembers)
      .addUserOption(userOpt)
      .addStringOption(reasonOpt),
    async execute(i) {
      const target = i.options.getMember('member');
      const bad = guard(i, target);
      if (bad) return i.reply({ embeds: [E.err('Can\'t kick', bad)], flags: EPH });
      const reason = i.options.getString('reason') || 'No reason given';
      await dm(target.user, E.err(`👢 Kicked from ${i.guild.name}`, `**Reason:** ${reason}`));
      await target.kick(`${reason} (by ${i.user.tag})`);
      log(i.guild, E.err('👢 Kick', `${target.user.tag} (${target.id}) by ${i.user}\n**Reason:** ${reason}`));
      return i.reply({ embeds: [E.ok('Kicked', `${target.user.tag}`)], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('ban').setDescription('Ban someone (works even if they already left)')
      .setDefaultMemberPermissions(P.BanMembers)
      .addUserOption(userOpt)
      .addStringOption(reasonOpt)
      .addIntegerOption((o) => o.setName('delete_days').setDescription('Delete their messages from the last N days').setMinValue(0).setMaxValue(7)),
    async execute(i) {
      const user = i.options.getUser('member');
      const target = i.options.getMember('member');
      if (target) {
        const bad = guard(i, target);
        if (bad) return i.reply({ embeds: [E.err('Can\'t ban', bad)], flags: EPH });
      }
      const reason = i.options.getString('reason') || 'No reason given';
      if (target) await dm(user, E.err(`🔨 Banned from ${i.guild.name}`, `**Reason:** ${reason}`));
      await i.guild.members.ban(user.id, { reason: `${reason} (by ${i.user.tag})`, deleteMessageSeconds: (i.options.getInteger('delete_days') || 0) * 86400 });
      log(i.guild, E.err('🔨 Ban', `${user.tag} (${user.id}) by ${i.user}\n**Reason:** ${reason}`));
      return i.reply({ embeds: [E.ok('Banned', user.tag)], flags: EPH });
    },
  },
  {
    data: new SlashCommandBuilder().setName('purge').setDescription('Bulk delete recent messages')
      .setDefaultMemberPermissions(P.ManageMessages)
      .addIntegerOption((o) => o.setName('count').setDescription('How many (1-100)').setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((o) => o.setName('from').setDescription('Only messages from this person')),
    async execute(i) {
      await i.deferReply({ flags: EPH });
      const count = i.options.getInteger('count');
      const from = i.options.getUser('from');
      let msgs = await i.channel.messages.fetch({ limit: 100 });
      if (from) msgs = msgs.filter((m) => m.author.id === from.id);
      const deleted = await i.channel.bulkDelete([...msgs.values()].slice(0, count), true);
      log(i.guild, E.info('🧹 Purge', `${deleted.size} message(s) in ${i.channel} by ${i.user}${from ? ` (from ${from})` : ''}`));
      return i.editReply({ embeds: [E.ok('Cleaned up', `Deleted **${deleted.size}** message(s).${deleted.size < count ? '\nMessages older than 14 days can\'t be bulk deleted.' : ''}`)] });
    },
  },
];
