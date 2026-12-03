'use strict';
/**
 * Keeps Discord in step with Ben's Twitch schedule:
 *  - every planned Twitch stream (next 14 days) becomes a Discord Scheduled Event, so people
 *    can hit "Interested" and Discord reminds them
 *  - #schedule shows one always-up-to-date message with streams + game nights
 * Reads Twitch's public calendar feed, so it works without any API keys.
 */
const { GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel, GuildScheduledEventStatus, ActionRowBuilder } = require('discord.js');
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { channel, ts } = require('../utils/helpers');
const { link } = require('../panels');

const ICAL = `https://api.twitch.tv/helix/schedule/icalendar?broadcaster_id=${config.twitchId}`;

function tzOffset(ms, zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms;
}
function icalTime(prop, value) {
  const m = value.match(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)/);
  if (!m) return null;
  const wall = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7]) return wall;
  const zone = (prop.match(/TZID=([^;:]+)/) || [])[1]?.replace(/^\//, '');
  if (!zone) return wall;
  try { const u = wall - tzOffset(wall, zone); return wall - tzOffset(u, zone); } catch { return wall; }
}

/** Parse Twitch's iCal into upcoming segments, expanding weekly repeats for `days`. */
function parseICal(text, days = 14, now = Date.now()) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT') { if (ev?.start) events.push(ev); ev = null; }
    else if (ev) {
      const i = line.indexOf(':');
      const prop = line.slice(0, i), val = line.slice(i + 1), key = prop.split(';')[0];
      if (key === 'DTSTART') ev.start = icalTime(prop, val);
      else if (key === 'DTEND') ev.end = icalTime(prop, val);
      else if (key === 'SUMMARY') ev.title = val.replace(/\\([,;])/g, '$1');
      else if (key === 'CATEGORIES') ev.game = val.replace(/\\,/g, ',');
      else if (key === 'UID') ev.uid = val;
      else if (key === 'RRULE') ev.rrule = val;
    }
  }
  const horizon = now + days * 864e5, out = [];
  for (const e of events) {
    const len = e.end ? e.end - e.start : 3 * 36e5;
    if (e.rrule && /FREQ=WEEKLY/.test(e.rrule)) {
      const stepMs = 7 * 864e5 * (+(e.rrule.match(/INTERVAL=(\d+)/) || [])[1] || 1);
      let t = e.start;
      if (t < now) t += Math.floor((now - t) / stepMs) * stepMs;
      for (; t < horizon; t += stepMs) if (t + len > now) out.push({ ...e, start: t, end: t + len, key: `${e.uid || e.title}@${t}` });
    } else if (e.start + len > now && e.start < horizon) out.push({ ...e, end: e.start + len, key: `${e.uid || e.title}@${e.start}` });
  }
  return out.sort((a, b) => a.start - b.start);
}

async function fetchSegments() {
  const r = await fetch(ICAL);
  if (!r.ok) throw new Error(`ical ${r.status}`);
  return parseICal(await r.text());
}

async function sync(guild) {
  let segs;
  try { segs = await fetchSegments(); } catch (e) { return console.warn('[schedule]', e.message); }
  const map = db.d.events;
  const existing = await guild.scheduledEvents.fetch().catch(() => null);
  if (!existing) return;

  // create missing
  for (const s of segs) {
    if (map[s.key] && existing.has(map[s.key])) continue;
    if (s.start < Date.now() + 60e3) continue; // Discord rejects events in the past
    try {
      const ev = await guild.scheduledEvents.create({
        name: `🔴 ${s.title || s.game || 'Stream'}`.slice(0, 100),
        scheduledStartTime: new Date(s.start),
        scheduledEndTime: new Date(s.end),
        privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
        entityType: GuildScheduledEventEntityType.External,
        entityMetadata: { location: config.links.twitch },
        description: `${s.game ? `Playing ${s.game}. ` : ''}Watch with chat: ${config.siteUrl}/live`,
        image: undefined,
        reason: 'Twitch schedule sync',
      });
      map[s.key] = ev.id;
    } catch (e) { console.warn('[schedule] create', e.message); }
  }
  // remove events whose Twitch segment was deleted/moved
  const keys = new Set(segs.map((s) => s.key));
  for (const [k, id] of Object.entries(map)) {
    if (keys.has(k)) continue;
    const ev = existing.get(id);
    if (ev && ev.status === GuildScheduledEventStatus.Scheduled) await ev.delete().catch(() => {});
    delete map[k];
  }
  db.save();
  await updatePanel(guild, segs).catch((e) => console.warn('[schedule] panel', e.message));
}

/** Upcoming events for the website + panel: Twitch streams and staff-made game nights. */
async function upcoming(guild) {
  const evs = await guild.scheduledEvents.fetch().catch(() => null);
  if (!evs) return [];
  const twitchIds = new Set(Object.values(db.d.events));
  return [...evs.values()]
    .filter((e) => [GuildScheduledEventStatus.Scheduled, GuildScheduledEventStatus.Active].includes(e.status))
    .sort((a, b) => a.scheduledStartTimestamp - b.scheduledStartTimestamp)
    .slice(0, 12)
    .map((e) => ({
      id: e.id,
      name: e.name.replace(/^🔴\s*/, ''),
      kind: twitchIds.has(e.id) ? 'stream' : 'community',
      start: e.scheduledStartTimestamp,
      end: e.scheduledEndTimestamp,
      description: (e.description || '').slice(0, 300),
      location: e.entityMetadata?.location || (e.channel ? e.channel.name : null),
      interested: e.userCount ?? null,
      active: e.status === GuildScheduledEventStatus.Active,
      image: e.coverImageURL({ size: 512 }) || null,
      url: e.url,
    }));
}

async function updatePanel(guild, segs) {
  const ch = await channel(guild, 'schedule');
  if (!ch) return;
  const evs = (await upcoming(guild)).filter((e) => e.kind === 'community');
  const lines = [];
  for (const s of segs.slice(0, 10)) lines.push(`🔴 ${ts(s.start, 'F')} · **${s.title || 'Stream'}**${s.game ? ` · ${s.game}` : ''}`);
  for (const e of evs) lines.push(`🎮 ${ts(e.start, 'F')} · **${e.name}** (community)`);
  lines.sort((a, b) => +a.match(/<t:(\d+)/)[1] - +b.match(/<t:(\d+)/)[1]);

  const embed = E.brand('📅 Coming up', lines.length
    ? `${lines.join('\n')}\n\nTimes show in **your** time zone. Hit "Interested" on the events above the channel list and Discord will remind you.`
    : `Nothing on the calendar right now. Ben streams when he can, so turn on **Live Alerts** in #🎭│get-roles.\n\nPlanned streams from his Twitch schedule show up here (and as Discord events) automatically.`)
    .addFields({ name: 'Usual pattern', value: `See when he usually goes live: ${config.siteUrl}/schedule` });
  const payload = { embeds: [embed], components: [new ActionRowBuilder().addComponents(link('Full schedule', `${config.siteUrl}/schedule`, '📅'), link('Twitch schedule', `${config.links.twitch}/schedule`, '💜'))] };

  const saved = db.d.panels.schedule;
  const msg = saved && saved.channelId === ch.id ? await ch.messages.fetch(saved.messageId).catch(() => null) : null;
  if (msg) await msg.edit(payload);
  else {
    const m = await ch.send(payload);
    db.d.panels.schedule = { channelId: ch.id, messageId: m.id };
    db.save();
  }
}

function start(client) {
  const run = () => { const g = client.guilds.cache.get(config.guildId); if (g) sync(g); };
  setTimeout(run, 15e3);
  setInterval(run, config.scheduleSyncMinutes * 60e3);
}

module.exports = { start, sync, upcoming, parseICal, updatePanel };
