'use strict';
/**
 * The locked voice channels at the top of the server: member count, Twitch followers, live status.
 * Discord only allows ~2 renames per channel per 10 minutes, so names only change when the
 * value actually changed, and calls are throttled.
 */
const db = require('../database');

let last = 0;
let pending = null;

async function rename(guild, key, name) {
  const id = db.channelId(key);
  if (!id) return;
  const ch = guild.channels.cache.get(id) || (await guild.channels.fetch(id).catch(() => null));
  if (ch && ch.name !== name) await ch.setName(name).catch(() => {});
}

async function run(guild) {
  last = Date.now();
  const tw = require('./twitch').getState();
  const humans = guild.members.cache.size ? guild.members.cache.filter((m) => !m.user.bot).size : guild.memberCount;
  await rename(guild, 'stat_members', `👥 Members: ${(humans || guild.memberCount).toLocaleString()}`);
  if (tw.followers != null) await rename(guild, 'stat_twitch', `💜 Twitch: ${tw.followers.toLocaleString()}`);
  await rename(guild, 'stat_live', tw.live ? '🔴 LIVE NOW' : '⚫ Offline');
}

/** Refresh now if we haven't in 5 minutes, otherwise once the 5 minutes are up. */
function refresh(guild) {
  const wait = 5 * 60e3 - (Date.now() - last);
  if (wait <= 0) return run(guild);
  if (!pending) pending = setTimeout(() => { pending = null; run(guild).catch(() => {}); }, wait);
  return Promise.resolve();
}

module.exports = { refresh };
