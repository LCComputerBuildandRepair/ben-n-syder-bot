'use strict';
/** Private support channels: open -> claim -> close (transcript goes to #mod-logs). */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits: P, AttachmentBuilder } = require('discord.js');
const db = require('../database');
const E = require('../utils/embeds');
const { EPH, isStaff, log } = require('../utils/helpers');

const TYPES = {
  help: { label: 'Help', emoji: '🆘', intro: 'Tell us what\'s going on and a mod will be with you soon.' },
  report: { label: 'Report', emoji: '🚨', intro: 'Who are you reporting and what happened? Message links or screenshots help a lot.' },
  business: { label: 'Business', emoji: '🤝', intro: 'Tell us about the collab, sponsorship or partnership. Ben gets these directly.' },
};

async function open(interaction, type) {
  const t = TYPES[type];
  if (!t) return;
  const guild = interaction.guild;
  const already = Object.entries(db.d.tickets).find(([, v]) => v.owner === interaction.user.id && !v.closed);
  if (already && guild.channels.cache.has(already[0])) {
    return interaction.reply({ embeds: [E.warn('You already have a ticket open', `Head to <#${already[0]}>.`)], flags: EPH });
  }
  await interaction.deferReply({ flags: EPH });
  const n = db.next('ticket');
  const staff = ['streamer', 'mod'].map((k) => db.roleId(k)).filter(Boolean);
  const view = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const ch = await guild.channels.create({
    name: `${type}-${String(n).padStart(3, '0')}-${interaction.user.username}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: db.categoryId('tickets') || undefined,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
      { id: interaction.user.id, allow: view },
      { id: guild.members.me.id, allow: [...view, P.ManageChannels] },
      // business tickets go to Ben only, not every mod
      ...(type === 'business' ? [db.roleId('streamer')].filter(Boolean) : staff).map((id) => ({ id, allow: [...view, P.ManageMessages] })),
    ],
    reason: `ticket #${n}`,
  });
  db.d.tickets[ch.id] = { owner: interaction.user.id, type, number: n, openedAt: Date.now() };
  db.save();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket:claim').setLabel('Claim').setEmoji('🙋').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ticket:close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );
  const pingIds = type === 'business' ? [db.roleId('streamer')] : staff;
  await ch.send({
    content: `${interaction.user} ${pingIds.filter(Boolean).map((id) => `<@&${id}>`).join(' ')}`,
    embeds: [E.brand(`${t.emoji} ${t.label} ticket #${n}`, t.intro)],
    components: [row],
    allowedMentions: { users: [interaction.user.id], roles: pingIds.filter(Boolean) },
  });
  await interaction.editReply({ embeds: [E.ok('Ticket opened', `Your private channel: ${ch}`)] });
  log(guild, E.info('🎫 Ticket opened', `${interaction.user} opened ${ch} (${t.label})`));
}

async function claim(interaction) {
  const tk = db.d.tickets[interaction.channelId];
  if (!tk) return;
  if (!isStaff(interaction.member)) return interaction.reply({ embeds: [E.err('Staff only')], flags: EPH });
  tk.claimedBy = interaction.user.id;
  db.save();
  await interaction.reply({ embeds: [E.ok('Claimed', `${interaction.user} has got this one.`)] });
}

async function close(interaction) {
  const tk = db.d.tickets[interaction.channelId];
  if (!tk) return;
  if (!isStaff(interaction.member) && interaction.user.id !== tk.owner) return interaction.reply({ embeds: [E.err('Not your ticket')], flags: EPH });
  await interaction.reply({ embeds: [E.warn('Closing in 5 seconds…', 'Saving a transcript for the mods.')] });

  // transcript
  const ch = interaction.channel;
  const all = [];
  let before;
  for (let i = 0; i < 10; i++) {
    const batch = await ch.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    all.push(...batch.values());
    before = batch.last().id;
  }
  const text = all.reverse().map((m) => `[${new Date(m.createdTimestamp).toISOString().slice(0, 16).replace('T', ' ')}] ${m.author.tag}: ${m.content}${m.embeds.length ? ' [embed]' : ''}${m.attachments.size ? ' ' + m.attachments.map((a) => a.url).join(' ') : ''}`).join('\n');
  const file = new AttachmentBuilder(Buffer.from(text || '(empty)', 'utf8'), { name: `ticket-${tk.number}.txt` });
  const modlog = interaction.guild.channels.cache.get(db.channelId('modlog'));
  await modlog?.send({ embeds: [E.info(`🔒 Ticket #${tk.number} closed`, `Opened by <@${tk.owner}> · closed by ${interaction.user}${tk.claimedBy ? ` · handled by <@${tk.claimedBy}>` : ''}`)], files: [file] }).catch(() => {});

  delete db.d.tickets[ch.id];
  db.save();
  setTimeout(() => ch.delete('ticket closed').catch(() => {}), 5000);
}

module.exports = { open, claim, close, TYPES };
