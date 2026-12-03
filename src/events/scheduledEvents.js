'use strict';
/** Any Discord event created/changed/deleted (e.g. a game night) -> refresh #schedule and the website. */
const { Events } = require('discord.js');
const config = require('../config');

let t = null;
function refresh(guild) {
  if (guild.id !== config.guildId) return;
  clearTimeout(t);
  t = setTimeout(() => {
    require('../services/schedule').sync(guild).catch(() => {});
    require('../services/site').pushSoon();
  }, 5000);
}

module.exports = [
  { name: Events.GuildScheduledEventCreate, execute: (e) => refresh(e.guild) },
  { name: Events.GuildScheduledEventUpdate, execute: (_, e) => refresh(e.guild) },
  { name: Events.GuildScheduledEventDelete, execute: (e) => refresh(e.guild) },
  { name: Events.GuildScheduledEventUserAdd, execute: (e) => refresh(e.guild) },
];
