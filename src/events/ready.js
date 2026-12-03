'use strict';
const { Events, REST, Routes } = require('discord.js');
const config = require('../config');
const E = require('../utils/embeds');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`[ready] ${client.user.tag}`);
    E.setIcon(client.user.displayAvatarURL({ extension: 'png', size: 128 }));

    const guild = client.guilds.cache.get(config.guildId);
    if (!guild) {
      console.error(`[ready] I'm not in guild ${config.guildId}. Invite me with the link in DEPLOY.md and check GUILD_ID.`);
    } else {
      await guild.members.fetch().catch(() => {}); // needed for member counts + leaderboard names
    }

    const body = client.commands.map((c) => c.data.toJSON());
    try {
      await new REST({ version: '10' }).setToken(config.token).put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body });
      console.log(`[ready] ${body.length} slash commands registered`);
    } catch (e) {
      console.error('[ready] command registration failed:', e.message);
    }

    require('../services/twitch').start(client);
    require('../services/schedule').start(client);
    require('../services/levels').startVoiceLoop(client);
    require('../services/giveaways').loop(client);
    require('../services/site').start(client);
  },
};
