'use strict';
/**
 * Watches Ben's Twitch. Goes live -> posts in #live-now (pings Live Alerts), sets the bot's
 * status, flips the stat channel. Goes offline -> edits the post into a recap.
 * Uses the official Twitch API when TWITCH_CLIENT_ID/SECRET are set, otherwise decapi.me.
 */
const { ActionRowBuilder, ActivityType } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { channel, duration } = require('../utils/helpers');
const { link } = require('../panels');

let token = null;
let state = { live: false, title: null, game: null, viewers: null, startedAt: null, followers: null, checkedAt: 0 };
let client = null;
let offlineStrikes = 0; // Twitch occasionally blips offline for one poll; require 3 in a row

async function helix(path) {
  if (!token || token.exp < Date.now() + 60e3) {
    const r = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: config.twitchClientId, client_secret: config.twitchClientSecret, grant_type: 'client_credentials' }),
    });
    if (!r.ok) throw new Error(`twitch token ${r.status}`);
    const j = await r.json();
    token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  }
  const r = await fetch(`https://api.twitch.tv/helix/${path}`, { headers: { 'Client-Id': config.twitchClientId, Authorization: `Bearer ${token.value}` } });
  if (!r.ok) throw new Error(`helix ${path.split('?')[0]} ${r.status}`);
  return r.json();
}
const decapi = (p) => fetch(`https://decapi.me/twitch/${p}/${config.twitchLogin}`).then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then((t) => t.trim());

async function check() {
  if (config.twitchClientId && config.twitchClientSecret) {
    const [s, f] = await Promise.all([
      helix(`streams?user_id=${config.twitchId}`),
      helix(`channels/followers?broadcaster_id=${config.twitchId}`).catch(() => null),
    ]);
    const st = s.data[0];
    return {
      live: !!st, id: st?.id, title: st?.title, game: st?.game_name, viewers: st?.viewer_count,
      startedAt: st ? Date.parse(st.started_at) : null,
      followers: f?.total ?? (await decapi('followcount').then((t) => parseInt(t.replace(/,/g, ''), 10)).catch(() => null)),
    };
  }
  const [up, title, game, fc] = await Promise.all([decapi('uptime'), decapi('title').catch(() => ''), decapi('game').catch(() => ''), decapi('followcount').catch(() => '')]);
  const live = !!up && !/offline|error|not found/i.test(up);
  let secs = 0;
  for (const [, n, u] of up.matchAll(/(\d+)\s*(day|hour|minute|second)/g)) secs += +n * { day: 86400, hour: 3600, minute: 60, second: 1 }[u];
  const followers = parseInt(fc.replace(/,/g, ''), 10);
  return { live, id: live ? `decapi-${Math.floor((Date.now() - secs * 1000) / 600e3)}` : null, title, game, viewers: null, startedAt: live ? Date.now() - secs * 1000 : null, followers: Number.isFinite(followers) ? followers : null };
}

function liveEmbed(s) {
  const thumb = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${config.twitchLogin}-1280x720.jpg?t=${Date.now()}`;
  return E.base(config.liveColor)
    .setAuthor({ name: `${config.name} is live`, url: config.links.twitch })
    .setTitle(s.title || 'Live now')
    .setURL(`${config.siteUrl}/live`)
    .addFields(
      { name: 'Playing', value: s.game || 'Just chatting', inline: true },
      ...(s.viewers != null ? [{ name: 'Viewers', value: String(s.viewers), inline: true }] : []),
      { name: 'Started', value: `<t:${Math.floor(s.startedAt / 1000)}:R>`, inline: true },
    )
    .setImage(thumb);
}
const liveButtons = () => new ActionRowBuilder().addComponents(link('Watch with chat', `${config.siteUrl}/live`, '🌐'), link('Open Twitch', config.links.twitch, '💜'));

async function goLive(guild, s) {
  const ch = await channel(guild, 'live');
  if (!ch) return;
  const ping = db.roleId('ping_live');
  const msg = await ch.send({
    content: `${ping ? `<@&${ping}> ` : ''}**Ben is live!** ${s.game ? `Playing ${s.game}. ` : ''}Pull up 👇`,
    embeds: [liveEmbed(s)],
    components: [liveButtons()],
    allowedMentions: { roles: ping ? [ping] : [] },
  });
  if (ch.type === 5 /* announcement */) msg.crosspost().catch(() => {});
  db.d.live = { streamId: s.id, messageId: msg.id, channelId: ch.id, startedAt: s.startedAt, title: s.title, game: s.game, peak: s.viewers || 0, games: s.game ? [s.game] : [] };
  db.save();
}

async function updateLive(guild, s) {
  const L = db.d.live;
  L.peak = Math.max(L.peak || 0, s.viewers || 0);
  if (s.game && !L.games.includes(s.game)) L.games.push(s.game);
  L.title = s.title; L.game = s.game;
  db.save();
  // refresh the embed every ~10 minutes (new thumbnail, viewer count)
  if (Date.now() - (L.editedAt || 0) < 9.5 * 60e3) return;
  L.editedAt = Date.now();
  const ch = await guild.channels.fetch(L.channelId).catch(() => null);
  const msg = await ch?.messages.fetch(L.messageId).catch(() => null);
  await msg?.edit({ embeds: [liveEmbed(s)] }).catch(() => {});
}

async function goOffline(guild) {
  const L = db.d.live;
  db.d.live = null;
  db.save();
  if (!L) return;
  const ch = await guild.channels.fetch(L.channelId).catch(() => null);
  const msg = await ch?.messages.fetch(L.messageId).catch(() => null);
  if (!msg) return;
  const recap = E.base(0x4b5568)
    .setAuthor({ name: `${config.name} was live` })
    .setTitle(L.title || 'Stream ended')
    .setDescription(`Streamed for **${duration(Date.now() - L.startedAt)}**${L.games?.length ? ` · ${L.games.join(', ')}` : ''}${L.peak ? ` · peak ${L.peak} viewers` : ''}.\nMissed it? Catch the replay on the website.`)
    .setThumbnail(E.getIcon());
  await msg.edit({
    content: `Stream's over. Thanks for hanging out 💙`,
    embeds: [recap],
    components: [new ActionRowBuilder().addComponents(link('Watch the replay', `${config.siteUrl}/videos`, '🎞️'), link('Follow on Twitch', config.links.twitch, '💜'))],
  }).catch(() => {});
}

function presence(s) {
  client.user.setPresence(s.live
    ? { activities: [{ name: s.title || 'Live on Twitch', type: ActivityType.Streaming, url: config.links.twitch }], status: 'online' }
    : { activities: [{ name: 'for Ben to go live', type: ActivityType.Watching }], status: 'online' });
}

async function tick() {
  const guild = client.guilds.cache.get(config.guildId);
  if (!guild) return;
  let s;
  try { s = await check(); } catch (e) { return console.warn('[twitch]', e.message || e); }
  const wasLive = !!db.d.live;

  if (s.live) {
    offlineStrikes = 0;
    if (!wasLive) await goLive(guild, s).catch((e) => console.error('[twitch] post', e));
    else await updateLive(guild, s).catch(() => {});
  } else if (wasLive && ++offlineStrikes >= 3) {
    await goOffline(guild).catch((e) => console.error('[twitch] offline', e));
  }
  const changed = state.live !== s.live || state.followers !== s.followers;
  state = { ...s, live: s.live || (wasLive && offlineStrikes < 3), checkedAt: Date.now() };
  if (changed) {
    presence(state);
    require('./stats').refresh(guild).catch(() => {});
    require('./site').pushSoon();
  }
}

function start(c) {
  client = c;
  presence({ live: !!db.d.live });
  tick();
  setInterval(tick, config.twitchPollSeconds * 1000);
}

module.exports = { start, getState: () => state, tick };
