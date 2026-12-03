'use strict';
/**
 * Registers slash commands for the server without starting the bot.
 * (The bot also does this on every start, so you only need this when testing.)
 *   npm run deploy           register guild commands
 *   npm run deploy -- clear  remove every guild + global command
 */
const { REST, Routes } = require('discord.js');
const config = require('./config');
const loadCommands = require('./loadCommands');

(async () => {
  if (!config.token || !config.clientId || !config.guildId) throw new Error('Set DISCORD_TOKEN, CLIENT_ID and GUILD_ID in .env');
  const rest = new REST({ version: '10' }).setToken(config.token);
  if (process.argv[2] === 'clear') {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: [] });
    await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
    return console.log('Cleared all commands.');
  }
  const body = loadCommands().map((c) => c.data.toJSON());
  await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body });
  console.log(`Registered ${body.length} commands: ${body.map((c) => c.name).join(', ')}`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
