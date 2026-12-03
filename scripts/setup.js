'use strict';
/**
 * Run /setup from the terminal (same code as the slash command), printing the full log.
 *   npm run setup               preview, changes nothing
 *   npm run setup -- all        build everything
 * Stop the running bot first (pm2 stop ben-bot) so two copies don't answer at once.
 */
const { Client, GatewayIntentBits: I } = require('discord.js');
const config = require('../src/config');
const setup = require('../src/commands/setup');
const db = require('../src/database');

const mode = process.argv[2] || 'preview';
process.env.SETUP_FULL = '1';
const client = new Client({ intents: [I.Guilds, I.GuildMembers] });
const show = (p) => {
  for (const e of p.embeds || []) {
    const j = e.toJSON ? e.toJSON() : e;
    console.log(`\n== ${j.title || ''} ==\n${j.description || ''}`);
  }
};
client.once('ready', async () => {
  const guild = await client.guilds.fetch(config.guildId);
  await guild.members.fetch().catch(() => {});
  await guild.roles.fetch();
  await guild.channels.fetch();
  const fake = { guild, options: { getString: () => mode }, reply: async (p) => show(p), editReply: async (p) => show(p) };
  await setup.execute(fake);
  db.flush();
  client.destroy();
  process.exit(0);
});
client.login(config.token);
