'use strict';
/** Button-entry giveaways that survive restarts (end times are stored, checked every 15s). */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('../database');
const E = require('../utils/embeds');
const { ts } = require('../utils/helpers');

function render(g) {
  const embed = E.base(g.ended ? 0x64748b : 0xffc83d)
    .setTitle(`🎁 ${g.prize}`)
    .setDescription(g.ended
      ? (g.winnerIds?.length ? `**Winner${g.winnerIds.length > 1 ? 's' : ''}:** ${g.winnerIds.map((id) => `<@${id}>`).join(', ')}` : 'No one entered 😢')
      : `Click **Enter** to join.\n\nEnds ${ts(g.endsAt, 'R')} (${ts(g.endsAt, 'f')})\nWinners: **${g.winners}**${g.requirement ? `\nMust be level **${g.requirement}+**` : ''}`)
    .addFields({ name: 'Entries', value: String(g.entrants.length), inline: true }, { name: 'Hosted by', value: `<@${g.hostId}>`, inline: true });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('gw:enter').setLabel(g.ended ? 'Ended' : 'Enter').setEmoji('🎉').setStyle(ButtonStyle.Success).setDisabled(!!g.ended),
  );
  return { embeds: [embed], components: [row] };
}

async function start(channel, { prize, ms, winners, hostId, requirement }) {
  const g = { channelId: channel.id, prize, winners, hostId, requirement: requirement || 0, endsAt: Date.now() + ms, entrants: [], ended: false };
  const ping = db.roleId('ping_giveaway');
  const msg = await channel.send({ content: ping ? `<@&${ping}>` : undefined, ...render(g), allowedMentions: { roles: ping ? [ping] : [] } });
  db.d.giveaways[msg.id] = g;
  db.save();
  return msg;
}

async function enter(interaction) {
  const g = db.d.giveaways[interaction.message.id];
  if (!g || g.ended) return interaction.deferUpdate();
  const uid = interaction.user.id;
  if (g.requirement && db.level(uid).level < g.requirement) {
    return interaction.reply({ content: `You need to be level ${g.requirement}+ for this one (you're ${db.level(uid).level}). Keep hanging out!`, flags: 64 });
  }
  const i = g.entrants.indexOf(uid);
  if (i >= 0) g.entrants.splice(i, 1); else g.entrants.push(uid);
  db.save();
  await interaction.update(render(g));
  return interaction.followUp({ content: i >= 0 ? 'You left the giveaway.' : 'You\'re in! Good luck 🍀', flags: 64 });
}

function pick(list, n) {
  const pool = [...list], out = [];
  while (pool.length && out.length < n) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

async function end(client, messageId, { reroll = false } = {}) {
  const g = db.d.giveaways[messageId];
  if (!g) return null;
  const ch = await client.channels.fetch(g.channelId).catch(() => null);
  const msg = await ch?.messages.fetch(messageId).catch(() => null);
  const pool = reroll ? g.entrants.filter((id) => !(g.winnerIds || []).includes(id)) : g.entrants;
  g.winnerIds = pick(pool, g.winners); // a reroll draws a fresh set from everyone who didn't win last time
  g.ended = true;
  db.save();
  if (msg) {
    await msg.edit(render(g)).catch(() => {});
    await msg.reply({
      content: g.winnerIds.length ? `🎉 ${g.winnerIds.map((id) => `<@${id}>`).join(', ')} won **${g.prize}**! Open a ticket to claim it.` : `No entries for **${g.prize}**.`,
      allowedMentions: { users: g.winnerIds },
    }).catch(() => {});
  }
  return g;
}

function loop(client) {
  setInterval(() => {
    for (const [id, g] of Object.entries(db.d.giveaways)) {
      if (!g.ended && g.endsAt <= Date.now()) end(client, id).catch(() => {});
      // forget giveaways ended over 30 days ago
      if (g.ended && g.endsAt < Date.now() - 30 * 864e5) delete db.d.giveaways[id];
    }
  }, 15e3);
}

module.exports = { start, enter, end, loop, render };
