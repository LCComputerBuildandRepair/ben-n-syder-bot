'use strict';
const path = require('path');
const fs = require('fs');
const {
  SlashCommandBuilder, PermissionFlagsBits, PermissionsBitField, ChannelType, AutoModerationRuleTriggerType,
  AutoModerationRuleKeywordPresetType, AutoModerationActionType, AutoModerationRuleEventType,
} = require('discord.js');
const db = require('../database');
const E = require('../utils/embeds');
const panels = require('../panels');
const stats = require('../services/stats');
const { EPH } = require('../utils/helpers');
const { ALL_ROLES, ROLES, CATEGORIES } = require('../structure');
const config = require('../config');

const P = PermissionFlagsBits;
// what /setup needs. Administrator covers everything, but a server co-admin can't grant that,
// so the bot works with a role that has these instead.
const NEEDED = [P.ManageRoles, P.ManageChannels, P.ManageGuild, P.ModerateMembers, P.KickMembers, P.BanMembers, P.ManageMessages];
/** Discord refuses to give out permissions the bot doesn't have itself, so drop those. */
const grantable = (guild, perms) => perms.filter((p) => guild.members.me.permissions.has(p));
const TYPES = { text: ChannelType.GuildText, voice: ChannelType.GuildVoice, announcement: ChannelType.GuildAnnouncement };
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Build or repair the whole server (safe to re-run; keeps existing channels).')
    .addStringOption((o) => o.setName('mode').setDescription('What to do').addChoices(
      { name: 'preview – show what would change, change nothing', value: 'preview' },
      { name: 'all – roles, channels, automod, panels', value: 'all' },
      { name: 'roles only', value: 'roles' },
      { name: 'channels only', value: 'channels' },
      { name: 'panels only', value: 'panels' },
    ))
    .setDefaultMemberPermissions(P.ManageGuild),

  async execute(interaction) {
    const mode = interaction.options.getString('mode') || 'preview';
    const guild = interaction.guild;
    await interaction.reply({ embeds: [E.info(mode === 'preview' ? '🔍 Checking the server…' : '⚙️ Building…', 'One moment.')], flags: EPH });

    const log = [];
    const dry = mode === 'preview';
    try {
      const me = guild.members.me;
      const missing = NEEDED.filter((p) => !me.permissions.has(p));
      if (!dry && missing.length) {
        return interaction.editReply({ embeds: [E.err('I need more permissions', `My role is missing: **${new PermissionsBitField(missing).toArray().join(', ')}**.
Give my role those (or Administrator) and put it as high as you can in the role list, then run this again.`)] });
      }
      if (dry || mode === 'all' || mode === 'roles') await buildRoles(guild, log, dry);
      if (dry || mode === 'all' || mode === 'channels') await buildChannels(guild, log, dry);
      if (!dry && mode === 'all') await buildAutomod(guild, log);
      if (!dry && (mode === 'all' || mode === 'panels' || mode === 'channels')) {
        for (const key of panels.keys) {
          const r = await panels.publish(guild, key).catch((e) => `failed (${e.message})`);
          if (r) log.push(`📨 ${key} panel ${r}`);
        }
      }
      if (!dry && mode === 'all') {
        await branding(guild, log);
        await stats.refresh(guild).catch(() => {});
        // the bot's own role + Bots role
        const botRole = db.roleId('bot');
        if (botRole && !me.roles.cache.has(botRole)) await me.roles.add(botRole).catch(() => {});
      }

      const created = log.filter((l) => l.startsWith('➕') || l.startsWith('#️⃣') || l.startsWith('📁')).length;
      const kept = log.filter((l) => l.startsWith('♻️')).length;
      const title = dry ? '🔍 Preview (nothing changed)' : '✅ Done';
      const head = dry
        ? `Running **/setup mode:all** would create **${created}** things and keep **${kept}** of your existing channels (moved/renamed, history kept). Nothing gets deleted.`
        : `Created **${created}**, kept **${kept}**. Re-run any time; it only fixes what's missing.`;
      const full = !!process.env.SETUP_FULL; // set by scripts/setup.js so the terminal gets the whole list
      const body = [head, '', ...log.slice(0, full ? 1e4 : 45)].join('\n').slice(0, full ? 1e6 : 4000);
      await interaction.editReply({ embeds: [E.ok(title, body).setFooter({ text: `${log.length} items${log.length > 45 ? ' (list trimmed)' : ''}` })] });
    } catch (err) {
      console.error('[setup]', err);
      await interaction.editReply({ embeds: [E.err('Setup hit a problem', `\`${err.message}\`\n\nUsually this means my role isn't at the top of the role list.`)] });
    }
  },
};

// ── roles ────────────────────────────────────────────────────────────────────
async function buildRoles(guild, log, dry) {
  await guild.roles.fetch();
  for (const def of ALL_ROLES) {
    let role = guild.roles.cache.find((r) => r.name.toLowerCase() === def.name.toLowerCase());
    if (!role) {
      log.push(`➕ Role **${def.name}**`);
      if (dry) continue;
      const me = guild.members.me.permissions;
      // Streamer = full control. Without Administrator ourselves, give it everything we have.
      const permissions = def.admin
        ? (me.has(P.Administrator) ? [P.Administrator] : me.bitfield)
        : grantable(guild, (def.perms || []).map((p) => P[p]).filter(Boolean));
      role = await guild.roles.create({
        name: def.name, colors: def.color ? { primaryColor: def.color } : undefined,
        hoist: !!def.hoist, mentionable: def.mentionable ?? false, permissions, reason: 'setup',
      });
    }
    if (!dry) db.setId('roles', def.key, role.id);
  }
  if (!dry) await orderRoles(guild);
}

// Put the main roles in a sensible order under the bot's own role (best effort).
async function orderRoles(guild) {
  const top = guild.members.me.roles.highest.position;
  const order = ROLES.map((r) => db.roleId(r.key)).filter(Boolean);
  const positions = order.map((id, i) => ({ role: id, position: Math.max(1, top - 1 - i) }));
  await guild.roles.setPositions(positions).catch(() => {});
}

// ── permissions ──────────────────────────────────────────────────────────────
const VIEW = [P.ViewChannel, P.ReadMessageHistory, P.Connect];
const SEND = [P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.AddReactions];

function overwrites(guild, def, catVis) {
  const vis = def.visibility || catVis;
  const everyone = guild.roles.everyone.id;
  const member = db.roleId('member');
  const staff = ['streamer', 'mod'].map((k) => db.roleId(k)).filter(Boolean);
  const bot = guild.members.me.id;
  const ow = [];

  if (def.locked) {
    ow.push({ id: everyone, allow: [P.ViewChannel], deny: [P.Connect] });
  } else if (vis === 'public') {
    ow.push({ id: everyone, allow: [P.ViewChannel], deny: def.readonly ? [P.SendMessages, P.CreatePublicThreads, P.SendMessagesInThreads] : [] });
  } else {
    ow.push({ id: everyone, deny: [P.ViewChannel] });
    const who = vis === 'member' ? [member] : vis === 'game' ? [db.roleId(def.gameKey)] : [];
    for (const id of who.filter(Boolean)) {
      ow.push({ id, allow: [...VIEW, ...(def.readonly ? [P.AddReactions] : [P.Speak, ...SEND])], deny: def.readonly ? [P.SendMessages, P.CreatePublicThreads] : [] });
    }
  }
  for (const id of staff) ow.push({ id, allow: [...VIEW, ...SEND, P.Speak, P.ManageMessages, P.ManageThreads] });
  ow.push({ id: bot, allow: [...VIEW, ...SEND, P.ManageChannels, P.ManageMessages, P.EmbedLinks, P.AttachFiles] });
  if (guild.members.me.permissions.has(P.Administrator)) return ow;
  return ow.map((o) => ({ ...o, allow: grantable(guild, o.allow || []), deny: grantable(guild, o.deny || []) }));
}

// ── channels ─────────────────────────────────────────────────────────────────
async function buildChannels(guild, log, dry) {
  await guild.channels.fetch();
  const taken = new Set();
  let catPos = 0;

  for (const cat of CATEGORIES) {
    let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && (c.id === db.categoryId(cat.key) || norm(c.name) === norm(cat.name)));
    if (!category) {
      log.push(`📁 Category **${cat.name}**`);
      if (!dry) {
        category = await guild.channels.create({ name: cat.name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites(guild, {}, cat.visibility), reason: 'setup' });
      }
    }
    if (category && !dry) {
      db.setId('categories', cat.key, category.id);
      await category.setPosition(catPos).catch(() => {});
    }
    catPos++;

    for (const ch of cat.channels) {
      const type = TYPES[ch.type || 'text'];
      const wantType = (c) => (ch.type === 'voice' ? c.type === ChannelType.GuildVoice : c.isTextBased() && c.type !== ChannelType.GuildVoice);
      let channel = guild.channels.cache.get(db.channelId(ch.key));
      if (!channel && category) channel = guild.channels.cache.find((c) => c.parentId === category.id && c.name === ch.name);
      // adopt an existing channel anywhere in the server (keeps its history)
      if (!channel) {
        const names = new Set([ch.name, ...(ch.aliases || [])].map(norm));
        channel = guild.channels.cache.find((c) => !taken.has(c.id) && wantType(c) && names.has(norm(c.name)) && !Object.values(db.d.ids.channels).includes(c.id));
        if (channel) {
          log.push(`♻️ Keep **#${channel.name}** → ${ch.name}`);
          if (!dry) {
            if (category && channel.parentId !== category.id) await channel.setParent(category.id, { lockPermissions: false }).catch(() => {});
            if (channel.name !== ch.name) await channel.setName(ch.name).catch(() => {});
            await channel.permissionOverwrites.set(overwrites(guild, ch, cat.visibility)).catch(() => {});
          }
        }
      }
      if (!channel) {
        log.push(`#️⃣ ${ch.name}`);
        if (dry) continue;
        channel = await guild.channels.create({
          name: ch.name, type, parent: category?.id, topic: ch.topic,
          permissionOverwrites: overwrites(guild, ch, cat.visibility), reason: 'setup',
        });
      } else if (!dry) {
        // keep permissions in line with the blueprint on every run
        await channel.permissionOverwrites.set(overwrites(guild, ch, cat.visibility)).catch(() => {});
        if (ch.topic && 'setTopic' in channel && channel.topic !== ch.topic) await channel.setTopic(ch.topic).catch(() => {});
      }
      taken.add(channel.id);
      if (!dry) db.setId('channels', ch.key, channel.id);
    }
  }

  if (!dry) {
    const afk = db.channelId('vc_afk');
    if (afk) await guild.setAFKChannel(afk).catch(() => {});
    const rules = db.channelId('rules');
    if (rules && guild.features.includes('COMMUNITY')) await guild.setRulesChannel(rules).catch(() => {});
  }
}

// ── Discord's own AutoMod (runs even if the bot is offline) ─────────────────
async function buildAutomod(guild, log) {
  const existing = await guild.autoModerationRules.fetch().catch(() => null);
  if (!existing) return log.push('⚠️ AutoMod: no permission, skipped');
  const exempt = ['streamer', 'mod'].map((k) => db.roleId(k)).filter(Boolean);
  const alert = db.channelId('modlog');
  const actions = (extra = []) => [
    { type: AutoModerationActionType.BlockMessage, metadata: { customMessage: 'That message was blocked by the server filter.' } },
    ...(alert ? [{ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: alert } }] : []),
    ...extra,
  ];
  const rules = [
    { name: 'Block slurs', triggerType: AutoModerationRuleTriggerType.KeywordPreset, triggerMetadata: { presets: [AutoModerationRuleKeywordPresetType.Slurs] }, actions: actions() },
    { name: 'Block mass mentions', triggerType: AutoModerationRuleTriggerType.MentionSpam, triggerMetadata: { mentionTotalLimit: 6, mentionRaidProtectionEnabled: true }, actions: actions([{ type: AutoModerationActionType.Timeout, metadata: { durationSeconds: 600 } }]) },
    { name: 'Block spam', triggerType: AutoModerationRuleTriggerType.Spam, actions: actions() },
    { name: 'Block invite links', triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { regexPatterns: ['(discord\\.gg|discord(app)?\\.com/invite)/[a-z0-9-]+'], allowList: [config.links.discord.split('/').pop()] }, actions: actions() },
  ];
  for (const r of rules) {
    if (existing.some((x) => x.name === r.name)) continue;
    try {
      await guild.autoModerationRules.create({ ...r, eventType: AutoModerationRuleEventType.MessageSend, enabled: true, exemptRoles: exempt, reason: 'setup' });
      log.push(`🛡️ AutoMod rule: ${r.name}`);
    } catch (e) {
      log.push(`⚠️ AutoMod "${r.name}" skipped (${e.message.split('\n')[0]})`);
    }
  }
}

// ── icon (assets/logo.*) ─────────────────────────────────────────────────────
async function branding(guild, log) {
  const file = ['logo.png', 'logo.jpg'].map((f) => path.join(__dirname, '..', '..', 'assets', f)).find((f) => fs.existsSync(f));
  if (!file || guild.icon) return;
  await guild.setIcon(file).then(() => log.push('🖼️ Server icon set')).catch(() => {});
}
