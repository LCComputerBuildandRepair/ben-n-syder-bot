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
  if (mode === 'all') {
    // people already in the server shouldn't lose access: give them Member; the owner (Ben) gets Streamer
    const member = db.roleId('member'), streamer = db.roleId('streamer');
    let n = 0;
    for (const m of guild.members.cache.values()) {
      if (m.user.bot) continue;
      if (member && !m.roles.cache.has(member)) { await m.roles.add(member, 'existing member').catch((e) => console.warn('member role', m.user.tag, e.message)); n++; }
    }
    const owner = await guild.fetchOwner().catch(() => null);
    if (owner && streamer && !owner.roles.cache.has(streamer)) await owner.roles.add(streamer, 'server owner').catch((e) => console.warn('streamer role', e.message));
    console.log(`
Gave Member to ${n} existing member(s); Streamer to ${owner?.user.tag || '?'}`);
  }
  db.flush();
  client.destroy();
  process.exit(0);
});
client.login(config.token);
