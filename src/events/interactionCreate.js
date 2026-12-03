'use strict';
const { Events } = require('discord.js');
const E = require('../utils/embeds');
const { EPH } = require('../utils/helpers');
const { route } = require('../components');

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    try {
      if (interaction.isChatInputCommand()) {
        const cmd = client.commands.get(interaction.commandName);
        if (cmd) await cmd.execute(interaction, client);
      } else if (interaction.isAutocomplete()) {
        const cmd = client.commands.get(interaction.commandName);
        if (cmd?.autocomplete) await cmd.autocomplete(interaction);
      } else if (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) {
        await route(interaction);
      }
    } catch (err) {
      console.error(`[interaction] ${interaction.commandName || interaction.customId}:`, err);
      const payload = { embeds: [E.err('Something went wrong', 'That didn\'t work. If it keeps happening, tell a mod.')], flags: EPH };
      if (interaction.isRepliable()) {
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    }
  },
};
