'use strict';
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const db = require('../database');

const EPH = MessageFlags.Ephemeral;

function isStaff(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.ManageMessages)) return true;
  return ['streamer', 'mod'].some((k) => db.roleId(k) && member.roles.cache.has(db.roleId(k)));
}

async function channel(guild, key) {
  const id = db.channelId(key);
  if (!id) return null;
  return guild.channels.cache.get(id) || guild.channels.fetch(id).catch(() => null);
}

async function log(guild, embed) {
  const ch = await channel(guild, 'modlog');
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => {});
}

const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** "30m", "2h", "1d", "1h30m" -> ms (null if invalid) */
function parseDuration(str = '') {
  const re = /(\d+)\s*(d|h|m|s)/gi;
  let ms = 0, hit = false, m;
  while ((m = re.exec(str))) {
    hit = true;
    ms += +m[1] * { d: 864e5, h: 36e5, m: 6e4, s: 1e3 }[m[2].toLowerCase()];
  }
  return hit && ms > 0 ? ms : null;
}

/** Wall-clock date+time in a time zone -> epoch ms. date "2026-12-05", time "20:00" */
function zonedToUtc(date, time, timeZone) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  if (![y, mo, d, h].every(Number.isFinite)) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi || 0);
  const off = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute) - ms;
  };
  let utc = wall - off(wall);
  utc = wall - off(utc);
  return utc;
}

const ts = (ms, style = 'F') => `<t:${Math.floor(ms / 1000)}:${style}>`;

module.exports = { EPH, isStaff, channel, log, rand, duration, parseDuration, zonedToUtc, ts };
