'use strict';
/** One-off: give the bot Ben's logo as its avatar and his banner as its profile banner.  npm run avatar */
const path = require('path');
const { Client, GatewayIntentBits } = require('discord.js');
const config = require('./config');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  try {
    await client.user.setAvatar(path.join(__dirname, '..', 'assets', 'logo.jpg'));
    console.log('Avatar set.');
    await client.user.setBanner(path.join(__dirname, '..', 'assets', 'banner.jpg')).then(() => console.log('Banner set.')).catch((e) => console.log('Banner skipped:', e.message));
  } catch (e) {
    console.error('Failed (Discord limits avatar changes to a couple per hour):', e.message);
  }
  client.destroy();
});
client.login(config.token);
