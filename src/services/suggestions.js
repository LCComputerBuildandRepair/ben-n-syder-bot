'use strict';
/**
 * Suggestions from /suggest AND from the website form land in #suggestions with
 * 👍/👎 buttons (one vote per person, changeable) and a discussion thread.
 * Mods can mark them Planned / Done / Declined. The top ones get sent back to the website.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { channel } = require('../utils/helpers');

const STATUS = {
  open: { label: 'Open for votes', color: config.color, emoji: '🗳️' },
  planned: { label: 'Planned', color: 0x3ad1a5, emoji: '📌' },
  done: { label: 'Done', color: 0x22c55e, emoji: '✅' },
  declined: { label: 'Not this time', color: 0x64748b, emoji: '🚫' },
};
const KINDS = { game: '🎮 Game for Ben to play', stream: '📺 Stream idea', server: '🛠️ Server idea', other: '💬 Other' };

function render(s) {
  const st = STATUS[s.status] || STATUS.open;
  const score = s.up.length - s.down.length;
  const embed = E.base(st.color)
    .setAuthor({ name: `${s.authorName}${s.source === 'website' ? ' · via the website' : ''}`, iconURL: s.avatar || undefined })
    .setTitle(`${KINDS[s.kind] || KINDS.other} · #${s.id}`)
    .setDescription(s.text)
    .addFields(
      { name: 'Votes', value: `👍 ${s.up.length}   👎 ${s.down.length}   (score ${score >= 0 ? '+' : ''}${score})`, inline: true },
      { name: 'Status', value: `${st.emoji} ${st.label}`, inline: true },
      ...(s.note ? [{ name: 'Note from the team', value: s.note }] : []),
    );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('sugg:up').setEmoji('👍').setLabel(String(s.up.length)).setStyle(ButtonStyle.Success).setDisabled(s.status !== 'open' && s.status !== 'planned'),
    new ButtonBuilder().setCustomId('sugg:down').setEmoji('👎').setLabel(String(s.down.length)).setStyle(ButtonStyle.Danger).setDisabled(s.status !== 'open' && s.status !== 'planned'),
    new ButtonBuilder().setCustomId('sugg:manage').setEmoji('⚙️').setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
}

async function create(guild, { text, kind = 'other', authorId = null, authorName, avatar = null, source = 'discord' }) {
  const ch = await channel(guild, 'suggestions');
  if (!ch) throw new Error('suggestions channel missing (run /setup)');
  const s = { id: db.next('suggestion'), text: text.slice(0, 1000), kind, authorId, authorName: authorName.slice(0, 60), avatar, source, up: [], down: [], status: 'open', at: Date.now() };
  const msg = await ch.send(render(s));
  const thread = await msg.startThread({ name: `💬 ${s.text.slice(0, 80)}`, autoArchiveDuration: 10080 }).catch(() => null);
  s.threadId = thread?.id;
  db.d.suggestions[msg.id] = s;
  db.save();
  require('./site').pushSoon();
  return { s, msg };
}

async function vote(interaction, dir) {
  const s = db.d.suggestions[interaction.message.id];
  if (!s) return interaction.deferUpdate();
  const uid = interaction.user.id;
  const mine = dir === 'up' ? s.up : s.down;
  const other = dir === 'up' ? s.down : s.up;
  const had = mine.includes(uid);
  s.up = s.up.filter((x) => x !== uid);
  s.down = s.down.filter((x) => x !== uid);
  if (!had) mine.push(uid); // clicking the same button again removes your vote
  void other;
  db.save();
  require('./site').pushSoon();
  return interaction.update(render(s));
}

async function setStatus(message, status, note) {
  const s = db.d.suggestions[message.id];
  if (!s) return null;
  s.status = status;
  if (note !== undefined) s.note = note || null;
  db.save();
  await message.edit(render(s));
  if (s.authorId && status !== 'open') {
    const user = await message.client.users.fetch(s.authorId).catch(() => null);
    user?.send({ embeds: [E.brand(`Your suggestion #${s.id} was updated`, `**${STATUS[status].emoji} ${STATUS[status].label}**\n> ${s.text.slice(0, 300)}${note ? `\n\n${note}` : ''}`)] }).catch(() => {});
  }
  require('./site').pushSoon();
  return s;
}

/** For the website: the most-voted open/planned ideas plus recently completed ones. */
function top(n = 8) {
  return Object.values(db.d.suggestions)
    .filter((s) => s.status !== 'declined')
    .map((s) => ({ id: s.id, text: s.text, kind: s.kind, by: db.isOptedOut(s.authorId) ? 'Someone' : s.authorName, up: s.up.length, down: s.down.length, score: s.up.length - s.down.length, status: s.status, source: s.source, at: s.at }))
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || b.score - a.score || b.at - a.at)
    .slice(0, n);
}

module.exports = { create, vote, setStatus, render, top, STATUS, KINDS };
