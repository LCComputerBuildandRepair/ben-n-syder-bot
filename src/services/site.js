'use strict';
/**
 * The bridge between Discord and the website (ben-n-syder.netlify.app).
 *
 *  Discord -> website: every couple of minutes (and right after something changes) the bot
 *    POSTs a snapshot to /api/community: server counts, upcoming events, leaderboard,
 *    community clips, top suggestions and the latest announcement. The site reads it.
 *
 *  Website -> Discord: the suggestion form on the site queues entries at /api/inbox.
 *    The bot collects them every minute, posts them in #suggestions, then acknowledges them.
 *
 * Both directions are authenticated with SITE_BRIDGE_SECRET (same value in .env and Netlify).
 */
const config = require('../config');
const db = require('../database');
const { LEVEL_ROLES } = require('../structure');

let client = null;
let soon = null;
let lastPush = 0;
let lastError = null;

const enabled = () => !!(config.siteSecret && config.siteUrl);
const headers = () => ({ 'content-type': 'application/json', authorization: `Bearer ${config.siteSecret}` });

async function snapshot(guild) {
  const counts = await client.guilds.fetch({ guild: guild.id, withCounts: true, force: true }).catch(() => guild);
  const tw = require('./twitch').getState();

  const top = db.topLevels(25).filter((r) => !db.isOptedOut(r.id));
  const leaderboard = [];
  for (const r of top) {
    const m = guild.members.cache.get(r.id) || (await guild.members.fetch(r.id).catch(() => null));
    if (!m) continue;
    const role = [...LEVEL_ROLES].reverse().find((x) => r.level >= x.level);
    leaderboard.push({ name: m.displayName, avatar: m.displayAvatarURL({ size: 64, extension: 'png' }), level: r.level, xp: r.xp, title: role?.name || null });
    if (leaderboard.length >= 10) break;
  }

  return {
    updated: Date.now(),
    server: {
      name: guild.name,
      icon: guild.iconURL({ size: 128, extension: 'png' }),
      members: counts.approximateMemberCount ?? guild.memberCount,
      online: counts.approximatePresenceCount ?? null,
      boosts: guild.premiumSubscriptionCount || 0,
      invite: config.links.discord,
    },
    live: tw.live ? { title: tw.title, game: tw.game, startedAt: tw.startedAt } : null,
    events: await require('./schedule').upcoming(guild),
    leaderboard,
    clips: db.d.clips.filter((c) => !db.isOptedOut(c.userId)).slice(0, 24).map(({ userId, messageId, ...c }) => c),
    suggestions: require('./suggestions').top(8),
    announcement: db.d.lastAnnouncement,
  };
}

async function push() {
  if (!enabled() || !client) return;
  const guild = client.guilds.cache.get(config.guildId);
  if (!guild) return;
  try {
    const body = JSON.stringify(await snapshot(guild));
    const r = await fetch(`${config.siteUrl}/api/community`, { method: 'POST', headers: headers(), body });
    if (!r.ok) throw new Error(`push ${r.status} ${await r.text().catch(() => '')}`.trim());
    lastPush = Date.now();
    lastError = null;
  } catch (e) {
    if (lastError !== e.message) console.warn('[site]', e.message);
    lastError = e.message;
  }
}

/** Coalesce bursts of changes (votes, new clips) into one push a few seconds later. */
function pushSoon() {
  if (!enabled()) return;
  clearTimeout(soon);
  soon = setTimeout(push, Date.now() - lastPush > 20e3 ? 3e3 : 20e3);
}

async function pullInbox() {
  if (!enabled() || !client) return;
  const guild = client.guilds.cache.get(config.guildId);
  if (!guild) return;
  try {
    const r = await fetch(`${config.siteUrl}/api/inbox`, { headers: headers() });
    if (!r.ok) throw new Error(`inbox ${r.status}`);
    const { items = [] } = await r.json();
    const done = [];
    for (const it of items) {
      if (db.d.inboxSeen.includes(it.id)) { done.push(it.id); continue; }
      try {
        await require('./suggestions').create(guild, { text: it.text, kind: it.kind, authorName: it.name || 'Website visitor', source: 'website' });
        db.d.inboxSeen.push(it.id);
        db.d.inboxSeen = db.d.inboxSeen.slice(-500);
        db.save();
        done.push(it.id);
      } catch (e) { console.warn('[site] inbox item', e.message); }
    }
    if (done.length) {
      await fetch(`${config.siteUrl}/api/inbox`, { method: 'DELETE', headers: headers(), body: JSON.stringify({ ids: done }) });
    }
  } catch (e) {
    if (lastError !== e.message) console.warn('[site]', e.message);
    lastError = e.message;
  }
}

function start(c) {
  client = c;
  if (!enabled()) return console.log('[site] SITE_BRIDGE_SECRET not set: website sync off');
  console.log(`[site] syncing with ${config.siteUrl}`);
  setTimeout(push, 10e3);
  setInterval(push, config.sitePushSeconds * 1000);
  setInterval(pullInbox, config.siteInboxSeconds * 1000);
  setTimeout(pullInbox, 20e3);
}

module.exports = { start, push, pushSoon, snapshot, status: () => ({ enabled: enabled(), lastPush, lastError }) };
