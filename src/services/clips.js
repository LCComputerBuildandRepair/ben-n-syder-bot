'use strict';
/**
 * Anything posted in #clips that's a Twitch clip / VOD, TikTok, YouTube or Medal link
 * gets a ✅ and is sent to the website's "Community clips" wall.
 * Deleting the message removes it from the site.
 */
const db = require('../database');

const PATTERNS = [
  { kind: 'twitch-clip', re: /(?:clips\.twitch\.tv\/|twitch\.tv\/\w+\/clip\/)([A-Za-z0-9_-]+)/ },
  { kind: 'twitch-vod', re: /twitch\.tv\/videos\/(\d+)/ },
  { kind: 'youtube', re: /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/ },
  { kind: 'tiktok', re: /tiktok\.com\/(?:@[\w.]+\/video\/(\d+)|t\/(\w+))/ },
  { kind: 'tiktok-short', re: /vm\.tiktok\.com\/(\w+)/ },
  { kind: 'medal', re: /medal\.tv\/(?:games\/[\w-]+\/clips|clips)\/([A-Za-z0-9_-]+)/ },
];

function detect(text) {
  const urls = text.match(/https?:\/\/\S+/g) || [];
  for (const raw of urls) {
    const url = raw.replace(/[>)\]]+$/, '');
    for (const p of PATTERNS) {
      const m = url.match(p.re);
      if (m) return { url, kind: p.kind.replace('-short', ''), clipId: m[1] || m[2] };
    }
  }
  return null;
}

async function onMessage(message) {
  if (message.channelId !== db.channelId('clips')) return;
  const hit = detect(message.content);
  if (!hit) return;
  db.d.clips = db.d.clips.filter((c) => c.messageId !== message.id);
  db.d.clips.unshift({
    messageId: message.id,
    ...hit,
    note: message.content.replace(hit.url, '').trim().slice(0, 140) || null,
    by: message.member?.displayName || message.author.username,
    userId: message.author.id,
    avatar: message.author.displayAvatarURL({ size: 64, extension: 'png' }),
    at: message.createdTimestamp,
  });
  db.d.clips = db.d.clips.slice(0, 60);
  db.save();
  await message.react('✅').catch(() => {});
  require('./site').pushSoon();
}

function onDelete(messageId) {
  const before = db.d.clips.length;
  db.d.clips = db.d.clips.filter((c) => c.messageId !== messageId);
  if (db.d.clips.length !== before) { db.save(); require('./site').pushSoon(); }
}

module.exports = { onMessage, onDelete, detect };
