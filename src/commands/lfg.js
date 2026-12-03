'use strict';
const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('../database');
const E = require('../utils/embeds');
const { EPH, channel, ts } = require('../utils/helpers');
const { GAME_ROLES, PLATFORM_ROLES } = require('../structure');

function lfgEmbed(g) {
  const full = g.players.length >= g.size;
  return E.base(full ? 0x64748b : 0x22c55e)
    .setTitle(`🤝 ${g.game}${full ? ' · FULL' : ''}`)
    .setDescription([
      g.note ? `> ${g.note}` : null,
      `**Host:** <@${g.host}>`,
      g.platform ? `**Platform:** ${g.platform}` : null,
      `**When:** ${g.when ? ts(g.when, 'R') : 'now'}`,
      '',
      `**Squad (${g.players.length}/${g.size}):** ${g.players.map((id) => `<@${id}>`).join(' ')}`,
    ].filter((x) => x !== null).join('\n'));
}
const lfgRow = (g) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('lfg:join').setLabel(g.players.length >= g.size ? 'Full' : 'Join / leave').setEmoji('🙋').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('lfg:close').setLabel('Close').setStyle(ButtonStyle.Secondary),
);

module.exports = {
  lfgEmbed,
  lfgRow,
  data: new SlashCommandBuilder()
    .setName('lfg')
    .setDescription('Find people to play with')
    .addStringOption((o) => o.setName('game').setDescription('What are you playing?').setRequired(true).setMaxLength(60).setAutocomplete(true))
    .addIntegerOption((o) => o.setName('players').setDescription('Total squad size, including you').setMinValue(2).setMaxValue(20))
    .addStringOption((o) => o.setName('platform').setDescription('Platform').addChoices(...PLATFORM_ROLES.map((p) => ({ name: p.name, value: p.name })), { name: 'Crossplay', value: 'Crossplay' }))
    .addIntegerOption((o) => o.setName('in_minutes').setDescription('Starting in how many minutes? (blank = now)').setMinValue(0).setMaxValue(1440))
    .addStringOption((o) => o.setName('note').setDescription('Anything else (mic required, chill, ranked…)').setMaxLength(200)),

  async autocomplete(i) {
    const q = i.options.getFocused().toLowerCase();
    const names = [...GAME_ROLES.map((g) => g.name), 'Minecraft', 'Call of Duty', 'Apex Legends', 'Rocket League', 'Valorant'];
    await i.respond(names.filter((n) => n.toLowerCase().includes(q)).slice(0, 25).map((n) => ({ name: n, value: n })));
  },

  async execute(i) {
    const ch = (await channel(i.guild, 'lfg')) || i.channel;
    const mins = i.options.getInteger('in_minutes');
    const g = {
      game: i.options.getString('game'),
      size: i.options.getInteger('players') || 4,
      platform: i.options.getString('platform'),
      note: i.options.getString('note'),
      when: mins ? Date.now() + mins * 60e3 : null,
      host: i.user.id,
      players: [i.user.id],
    };
    // ping the matching game role if there is one
    const role = GAME_ROLES.find((r) => r.name.toLowerCase() === g.game.toLowerCase());
    const roleId = role && db.roleId(role.key);
    const msg = await ch.send({ content: roleId ? `<@&${roleId}>` : undefined, embeds: [lfgEmbed(g)], components: [lfgRow(g)], allowedMentions: { roles: roleId ? [roleId] : [] } });
    (db.d.lfg ||= {})[msg.id] = g;
    // forget LFG posts after a day
    for (const [id, x] of Object.entries(db.d.lfg)) if (Date.now() - (x.when || Number(BigInt(id) >> 22n) + 1420070400000) > 864e5) delete db.d.lfg[id];
    db.save();
    return i.reply({ embeds: [E.ok('Posted', `Your group is up in ${ch}.`)], flags: EPH });
  },
};
