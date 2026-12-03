'use strict';
/**
 * Zero-dependency JSON store (no native modules -> installs anywhere, incl. Oracle ARM).
 * Writes are debounced and atomic (write tmp file, then rename) so a crash mid-write
 * can't corrupt the database.
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'db.json');

const DEFAULTS = () => ({
  ids: { roles: {}, channels: {}, categories: {} },
  panels: {},          // key -> { channelId, messageId }
  levels: {},          // userId -> { xp, level, messages, voiceMinutes }
  warnings: {},        // userId -> [{ by, reason, at }]
  tickets: {},         // channelId -> { owner, type, number, claimedBy, openedAt }
  giveaways: {},       // messageId -> { channelId, prize, winners, endsAt, entrants:[], ended, hostId }
  suggestions: {},     // messageId -> { id, text, authorId, authorName, source, up:[], down:[], status, at, threadId }
  clips: [],           // [{ messageId, url, kind, clipId, by, avatar, at }]
  events: {},          // twitch segment key -> discord scheduled event id
  tempVcs: {},         // channelId -> ownerId
  optOut: [],          // userIds hidden from the website
  live: null,          // { streamId, messageId, channelId, startedAt, title, game, peak }
  lastAnnouncement: null,
  inboxSeen: [],       // website suggestion ids already posted
  lfg: {},            // messageId -> { game, size, players:[], host, ... }
  counters: { ticket: 0, suggestion: 0 },
});

let data = null;
let timer = null;

function load() {
  if (data) return data;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const d = DEFAULTS();
    data = { ...d, ...raw, ids: { ...d.ids, ...(raw.ids || {}) }, counters: { ...d.counters, ...(raw.counters || {}) } };
  } catch {
    data = DEFAULTS();
  }
  return data;
}

function flush() {
  clearTimeout(timer);
  timer = null;
  if (!data) return;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, FILE);
}
function save() {
  if (!timer) timer = setTimeout(flush, 400);
}
process.on('exit', flush);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

module.exports = {
  get d() { return load(); },
  save,
  flush,

  setId(kind, key, id) { load().ids[kind][key] = id; save(); },
  roleId: (key) => load().ids.roles[key],
  channelId: (key) => load().ids.channels[key],
  categoryId: (key) => load().ids.categories[key],

  next(counter) {
    const d = load();
    d.counters[counter] = (d.counters[counter] || 0) + 1;
    save();
    return d.counters[counter];
  },

  level(userId) {
    const d = load();
    return (d.levels[userId] ||= { xp: 0, level: 0, messages: 0, voiceMinutes: 0 });
  },
  topLevels(n = 10) {
    return Object.entries(load().levels)
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.xp - a.xp)
      .slice(0, n);
  },

  isOptedOut: (userId) => load().optOut.includes(userId),
  setOptOut(userId, out) {
    const d = load();
    d.optOut = d.optOut.filter((x) => x !== userId);
    if (out) d.optOut.push(userId);
    save();
  },
};
