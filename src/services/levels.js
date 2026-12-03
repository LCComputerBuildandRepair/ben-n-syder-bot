'use strict';
/**
 * XP for chatting (once per minute) and for being in voice with other people.
 * Curve: XP to go from level n to n+1 = 5n² + 50n + 100 (same feel as the popular level bots).
 */
const config = require('../config');
const db = require('../database');
const E = require('../utils/embeds');
const { LEVEL_ROLES } = require('../structure');
const { channel, rand } = require('../utils/helpers');

const cooldown = new Map();
const step = (n) => 5 * n * n + 50 * n + 100;

function levelFromXp(xp) {
  let lvl = 0, need = step(0);
  while (xp >= need) { xp -= need; lvl++; need = step(lvl); }
  return { level: lvl, into: xp, need };
}

async function grant(member, amount, source) {
  const rec = db.level(member.id);
  const before = rec.level;
  rec.xp += amount;
  if (source === 'message') rec.messages = (rec.messages || 0) + 1;
  rec.level = levelFromXp(rec.xp).level;
  db.save();
  if (rec.level > before) await levelUp(member, rec.level);
}

async function levelUp(member, level) {
  // level roles: keep only the highest earned
  const earned = LEVEL_ROLES.filter((r) => level >= r.level);
  const best = earned[earned.length - 1];
  for (const r of LEVEL_ROLES) {
    const id = db.roleId(r.key);
    if (!id) continue;
    if (best && r.key === best.key) await member.roles.add(id).catch(() => {});
    else if (member.roles.cache.has(id)) await member.roles.remove(id).catch(() => {});
  }
  const ch = await channel(member.guild, 'commands');
  if (!ch) return;
  const unlocked = LEVEL_ROLES.find((r) => r.level === level);
  await ch.send({
    content: `${member}`,
    embeds: [E.brand(`⬆️ Level ${level}!`, unlocked ? `You unlocked the **${unlocked.name}** role. Nice.` : `${member.displayName} just hit level **${level}**.`).setThumbnail(member.displayAvatarURL({ size: 128 }))],
    allowedMentions: { users: [member.id] },
  }).catch(() => {});
}

function onMessage(message) {
  const key = message.author.id;
  const now = Date.now();
  if (now - (cooldown.get(key) || 0) < config.xp.cooldownSeconds * 1000) return;
  cooldown.set(key, now);
  return grant(message.member, rand(config.xp.min, config.xp.max), 'message');
}

/** Every minute: XP for people in voice who aren't alone, muted-deafened or AFK. */
function startVoiceLoop(client) {
  setInterval(() => {
    const guild = client.guilds.cache.get(config.guildId);
    if (!guild) return;
    const afk = guild.afkChannelId;
    for (const ch of guild.channels.cache.filter((c) => c.isVoiceBased() && c.id !== afk).values()) {
      const people = ch.members.filter((m) => !m.user.bot && !m.voice.selfDeaf && !m.voice.serverDeaf);
      if (people.size < 2) continue;
      for (const m of people.values()) {
        const rec = db.level(m.id);
        rec.voiceMinutes = (rec.voiceMinutes || 0) + 1;
        grant(m, config.xp.voicePerMinute, 'voice').catch(() => {});
      }
    }
  }, 60e3);
}

module.exports = { onMessage, startVoiceLoop, levelFromXp, step };
