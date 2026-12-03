'use strict';
/** Every button / select menu. customId = "<area>:<action>[:<arg>]". */
const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const db = require('./database');
const E = require('./utils/embeds');
const { EPH, isStaff, log } = require('./utils/helpers');
const { PING_ROLES, GAME_ROLES, PLATFORM_ROLES } = require('./structure');
const tickets = require('./services/tickets');
const suggestions = require('./services/suggestions');
const giveaways = require('./services/giveaways');

const POOLS = { ping: PING_ROLES, game: GAME_ROLES, platform: PLATFORM_ROLES };

const handlers = {
  async verify(i) {
    const id = db.roleId('member');
    if (!id) return i.reply({ embeds: [E.err('Not set up yet', 'Ask a mod to run /setup.')], flags: EPH });
    if (i.member.roles.cache.has(id)) return i.reply({ embeds: [E.info('You\'re already in 👍', 'Grab roles in #🎭│get-roles.')], flags: EPH });
    await i.deferReply({ flags: EPH });
    await i.member.roles.add(id, 'accepted rules');
    log(i.guild, E.ok('✅ Accepted rules', `${i.user} (${i.user.tag})`));
    const roles = db.channelId('roles');
    return i.editReply({ embeds: [E.ok('You\'re in!', `Welcome to the server.${roles ? ` Next stop: <#${roles}> to pick your games and turn on **Live Alerts**.` : ''}`)] });
  },

  async roles(i) {
    const [, pool] = i.customId.split(':');
    const list = POOLS[pool];
    if (!list || !i.isStringSelectMenu()) return;
    await i.deferReply({ flags: EPH });
    const chosen = new Set(i.values);
    const added = [], removed = [];
    for (const r of list) {
      const id = db.roleId(r.key);
      if (!id) continue;
      const has = i.member.roles.cache.has(id);
      if (chosen.has(r.key) && !has) { await i.member.roles.add(id).catch(() => {}); added.push(r.name); }
      if (!chosen.has(r.key) && has) { await i.member.roles.remove(id).catch(() => {}); removed.push(r.name); }
    }
    const lines = [added.length && `**Added:** ${added.join(', ')}`, removed.length && `**Removed:** ${removed.join(', ')}`].filter(Boolean);
    return i.editReply({ embeds: [E.ok('Roles updated', lines.join('\n') || 'No changes.')] });
  },

  async ticket(i) {
    const [, action, type] = i.customId.split(':');
    if (action === 'open') return tickets.open(i, type);
    if (action === 'claim') return tickets.claim(i);
    if (action === 'close') return tickets.close(i);
  },

  async sugg(i) {
    const [, action, arg] = i.customId.split(':');
    if (action === 'up' || action === 'down') return suggestions.vote(i, action);
    if (action === 'manage') {
      if (!isStaff(i.member)) return i.reply({ embeds: [E.err('Mods only', 'Vote with 👍 / 👎 instead.')], flags: EPH });
      const menu = new StringSelectMenuBuilder().setCustomId(`sugg:set:${i.message.id}`).setPlaceholder('Set status')
        .addOptions(Object.entries(suggestions.STATUS).map(([v, s]) => ({ label: s.label, value: v, emoji: s.emoji })));
      return i.reply({ components: [new ActionRowBuilder().addComponents(menu)], flags: EPH });
    }
    if (action === 'set') {
      if (!isStaff(i.member)) return;
      const msg = await i.channel.messages.fetch(arg).catch(() => null);
      if (!msg) return i.update({ content: 'That suggestion is gone.', components: [] });
      const s = await suggestions.setStatus(msg, i.values[0]);
      return i.update({ content: s ? `Marked #${s.id} as **${suggestions.STATUS[s.status].label}**.` : 'Not found.', components: [] });
    }
  },

  async gw(i) {
    return giveaways.enter(i);
  },

  async lfg(i) {
    const [, action] = i.customId.split(':');
    const g = db.d.lfg?.[i.message.id];
    if (!g) return i.reply({ content: 'This group has expired.', flags: EPH });
    const { lfgEmbed, lfgRow } = require('./commands/lfg');
    if (action === 'close') {
      if (i.user.id !== g.host && !isStaff(i.member)) return i.reply({ content: 'Only the host can close this.', flags: EPH });
      delete db.d.lfg[i.message.id];
      db.save();
      return i.update({ embeds: [lfgEmbed({ ...g, size: g.players.length }).setTitle(`🤝 ${g.game} · closed`)], components: [] });
    }
    if (g.players.includes(i.user.id)) {
      if (i.user.id === g.host) return i.reply({ content: 'You\'re the host. Use Close to end it.', flags: EPH });
      g.players = g.players.filter((x) => x !== i.user.id);
    } else if (g.players.length >= g.size) {
      return i.reply({ content: 'That group is full.', flags: EPH });
    } else {
      g.players.push(i.user.id);
    }
    db.save();
    return i.update({ embeds: [lfgEmbed(g)], components: [lfgRow(g)] });
  },
};

async function route(interaction) {
  const [area] = interaction.customId.split(':');
  const h = handlers[area];
  if (h) return h(interaction);
}

module.exports = { route };
