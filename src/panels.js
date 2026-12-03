'use strict';
/**
 * The interactive messages /setup posts. Each one is tracked (db.panels) so re-running
 * /setup or /panel edits the existing message instead of posting duplicates.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const config = require('./config');
const content = require('./content');
const db = require('./database');
const E = require('./utils/embeds');
const { PING_ROLES, GAME_ROLES, PLATFORM_ROLES, LEVEL_ROLES } = require('./structure');
const { channel } = require('./utils/helpers');

const link = (label, url, emoji) => {
  const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
  if (emoji) b.setEmoji(emoji);
  return b;
};
const socialsRow = () => new ActionRowBuilder().addComponents(
  link('Website', config.siteUrl, '🌐'),
  link('Twitch', config.links.twitch, '💜'),
  link('TikTok', config.links.tiktok, '🎵'),
  link('YouTube', config.links.youtube, '▶️'),
);

const builders = {
  welcome: () => ({
    embeds: [
      E.brand(content.welcome.title, content.welcome.body)
        .setImage('attachment://banner.jpg')
        .addFields(content.faq.map(([q, a]) => ({ name: q, value: a }))),
    ],
    files: [{ attachment: require('path').join(__dirname, '..', 'assets', 'banner.jpg'), name: 'banner.jpg' }],
    components: [socialsRow()],
  }),

  rules: () => ({
    embeds: [
      E.brand('📜 Server rules', content.rules.map(([t, d], i) => `**${i + 1}. ${t}**\n${d}`).join('\n\n'))
        .addFields({ name: '​', value: `*${content.rulesFooter}*` }),
    ],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('verify:accept').setLabel('Accept the rules').setEmoji('✅').setStyle(ButtonStyle.Success),
    )],
  }),

  roles: () => {
    const menu = (id, placeholder, list) => new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setMinValues(0).setMaxValues(list.length)
        .addOptions(list.map((r) => ({ label: r.name, value: r.key, emoji: r.emoji, description: r.desc || undefined }))),
    );
    return {
      embeds: [E.brand('🎭 Pick your roles', [
        '**Pings:** choose what you want to be notified about. **Live Alerts** pings you when Ben goes live.',
        '**Games:** each one unlocks that game\'s channel.',
        '**Platform:** helps people find you in /lfg.',
        '',
        'Pick again any time to add or remove. Level roles (' + LEVEL_ROLES.map((r) => `${r.name} at ${r.level}`).join(', ') + ') are earned by hanging out.',
      ].join('\n'))],
      components: [
        menu('roles:ping', '🔔 Notifications', PING_ROLES),
        menu('roles:game', '🎮 Games', GAME_ROLES),
        menu('roles:platform', '🖥️ Platforms', PLATFORM_ROLES),
      ],
    };
  },

  support: () => ({
    embeds: [E.brand('🎫 Need a hand?', 'Open a ticket and a private channel gets made for just you and the mods.\n\n🆘 **Help** – questions or problems\n🚨 **Report** – someone breaking the rules\n🤝 **Business** – collabs, sponsors, partnerships')],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket:open:help').setLabel('Help').setEmoji('🆘').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ticket:open:report').setLabel('Report').setEmoji('🚨').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('ticket:open:business').setLabel('Business').setEmoji('🤝').setStyle(ButtonStyle.Secondary),
    )],
  }),

  live: () => ({
    embeds: [E.base(config.twitchColor).setTitle('🔴 Live alerts')
      .setDescription(`Every time Ben goes live it gets posted here.\n\nWant a ping? Grab **Live Alerts** in #🎭│get-roles.\nWatch with chat on the website: ${config.siteUrl}/live`)],
    components: [new ActionRowBuilder().addComponents(link('Watch on the website', `${config.siteUrl}/live`, '🌐'), link('Follow on Twitch', config.links.twitch, '💜'))],
  }),

  suggestions: () => ({
    embeds: [E.brand('💡 Suggestions', `Got a game Ben should play, a stream idea or a server idea?\n\n• Use **/suggest** right here\n• Or use the form on the website: ${config.siteUrl}/community\n\nVote with 👍 / 👎. The top picks show up on the website.`)],
  }),
};

// which channel each panel lives in
const HOME = { welcome: 'welcome', rules: 'rules', roles: 'roles', support: 'support', live: 'live', suggestions: 'suggestions' };

/** Post or update a panel. force=true re-posts even if one exists (old one deleted). */
async function publish(guild, key, { force = false } = {}) {
  const ch = await channel(guild, HOME[key]);
  if (!ch?.isTextBased()) return null;
  const payload = builders[key]();
  const saved = db.d.panels[key];

  if (saved && saved.channelId === ch.id) {
    const msg = await ch.messages.fetch(saved.messageId).catch(() => null);
    if (msg && !force) {
      const { files, ...edit } = payload;
      await msg.edit({ ...edit, attachments: files ? undefined : [] }).catch(() => {});
      return 'updated';
    }
    if (msg && force) await msg.delete().catch(() => {});
  }
  const msg = await ch.send(payload);
  db.d.panels[key] = { channelId: ch.id, messageId: msg.id };
  db.save();
  return 'posted';
}

module.exports = { builders, publish, keys: Object.keys(builders), socialsRow, link };
