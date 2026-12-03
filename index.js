'use strict';
/**
 * Ben N Syder's Discord bot.
 * Builds and runs the server, posts go-live alerts, syncs the Twitch schedule into Discord
 * events, and keeps the website and Discord talking to each other.
 */
const fs = require('fs');
const path = require('path');
const { Client, Collection, GatewayIntentBits: I, Partials } = require('discord.js');
const config = require('./src/config');

for (const k of ['token', 'clientId', 'guildId']) {
  if (!config[k]) {
    console.error(`Missing ${k === 'token' ? 'DISCORD_TOKEN' : k === 'clientId' ? 'CLIENT_ID' : 'GUILD_ID'} in .env (see .env.example / DEPLOY.md).`);
    process.exit(1);
  }
}

const client = new Client({
  intents: [I.Guilds, I.GuildMembers, I.GuildMessages, I.MessageContent, I.GuildVoiceStates, I.GuildModeration, I.GuildScheduledEvents],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
});

const asList = (x) => (Array.isArray(x) ? x : [x]);

client.commands = new Collection();
for (const cmd of require('./src/loadCommands')()) client.commands.set(cmd.data.name, cmd);
for (const file of fs.readdirSync(path.join(__dirname, 'src', 'events')).filter((f) => f.endsWith('.js'))) {
  for (const ev of asList(require(`./src/events/${file}`))) {
    client[ev.once ? 'once' : 'on'](ev.name, (...args) => ev.execute(...args, client));
  }
}
console.log(`[load] ${client.commands.size} commands`);

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

client.login(config.token);
