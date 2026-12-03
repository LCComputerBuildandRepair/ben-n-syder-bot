'use strict';
/**
 * Everything that isn't a secret lives here. Secrets come from .env.
 */
require('dotenv').config();

const env = (k, d = '') => (process.env[k] ?? d).trim();

module.exports = {
  // ── secrets / ids (.env) ──
  token: env('DISCORD_TOKEN'),
  clientId: env('CLIENT_ID'),
  guildId: env('GUILD_ID'),
  siteUrl: env('SITE_URL', 'https://ben-n-syder.netlify.app').replace(/\/$/, ''),
  siteSecret: env('SITE_BRIDGE_SECRET'),
  twitchClientId: env('TWITCH_CLIENT_ID'),
  twitchClientSecret: env('TWITCH_CLIENT_SECRET'),
  timezone: env('TIMEZONE', 'America/New_York'),

  // ── brand ──
  name: 'Ben N Syder',
  serverName: "Ben N Syder's Server",
  color: 0x2b86ff,      // site blue
  twitchColor: 0x9146ff,
  liveColor: 0xff3b3b,

  // ── channel / socials ──
  twitchLogin: 'ben_n_syder_b4u',
  twitchId: '1419106562',
  links: {
    twitch: 'https://www.twitch.tv/ben_n_syder_b4u',
    tiktok: 'https://www.tiktok.com/@ben_n_syder_b4u',
    youtube: 'https://youtube.com/@ben_n_syder',
    vods: 'https://www.youtube.com/@BenNSydersVODs',
    discord: 'https://discord.gg/kmAduAZzgJ',
  },

  // ── tuning ──
  twitchPollSeconds: 60,
  sitePushSeconds: 120,
  siteInboxSeconds: 60,
  scheduleSyncMinutes: 30,
  xp: { min: 15, max: 25, cooldownSeconds: 60, voicePerMinute: 5 },
  spam: { messages: 6, seconds: 8, timeoutMinutes: 5 },
};
