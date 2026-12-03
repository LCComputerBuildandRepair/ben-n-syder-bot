'use strict';
/**
 * The whole server, as data. /setup reconciles Discord to match this:
 * finds things by name (or alias) and only creates what's missing, so it's safe to re-run
 * and it keeps Ben's existing channels + history.
 *
 * visibility:  public  - everyone, even before accepting the rules
 *              member  - only after accepting the rules (Member role)
 *              game    - only people with that game's role (gameKey)
 *              staff   - Streamer + Moderators
 */

const ROLES = [
  { key: 'streamer', name: 'Streamer', color: 0x9146ff, hoist: true, admin: true },
  { key: 'mod', name: 'Moderator', color: 0x2b86ff, hoist: true,
    perms: ['ManageMessages', 'ModerateMembers', 'KickMembers', 'BanMembers', 'ManageNicknames', 'MoveMembers', 'MuteMembers', 'ManageThreads', 'ViewAuditLog', 'ManageEvents'] },
  { key: 'bot', name: 'Bots', color: 0x5d6b82, hoist: false },
  { key: 'vip', name: 'VIP', color: 0xffc83d, hoist: true },
  { key: 'supporter', name: 'Supporter', color: 0xff6fb5, hoist: true },
  { key: 'member', name: 'Member', color: 0x93a4bd },
];

// Earned by chatting / hanging out in voice
const LEVEL_ROLES = [
  { key: 'lvl_regular', name: 'Regular', color: 0x6fb1ff, level: 5 },
  { key: 'lvl_veteran', name: 'Veteran', color: 0x3ad1a5, level: 15 },
  { key: 'lvl_legend', name: 'Legend', color: 0xff8a3d, level: 30, hoist: true },
];

// Notification roles (self-assign)
const PING_ROLES = [
  { key: 'ping_live', name: 'Live Alerts', emoji: '🔴', desc: 'Pinged when Ben goes live', mentionable: false },
  { key: 'ping_gamenight', name: 'Game Night', emoji: '🎮', desc: 'Community game nights & viewer games' },
  { key: 'ping_giveaway', name: 'Giveaways', emoji: '🎁', desc: 'New giveaways' },
  { key: 'ping_news', name: 'Announcements', emoji: '📣', desc: 'Server and channel news' },
];

// Game roles unlock that game's channel (self-assign)
const GAME_ROLES = [
  { key: 'g_gta', name: 'GTA VI', emoji: '🚗', color: 0xff5fa2 },
  { key: 'g_fortnite', name: 'Fortnite', emoji: '🪂', color: 0x8b5cf6 },
  { key: 'g_aincrad', name: 'Echoes of Aincrad', emoji: '⚔️', color: 0x38bdf8 },
  { key: 'g_souls', name: 'Soulslikes', emoji: '🔥', color: 0xf97316 },
  { key: 'g_sims', name: 'Sim Games', emoji: '🏪', color: 0x22c55e },
];

const PLATFORM_ROLES = [
  { key: 'p_pc', name: 'PC', emoji: '🖥️' },
  { key: 'p_ps', name: 'PlayStation', emoji: '🎮' },
  { key: 'p_xbox', name: 'Xbox', emoji: '❎' },
  { key: 'p_switch', name: 'Switch', emoji: '🕹️' },
  { key: 'p_mobile', name: 'Mobile', emoji: '📱' },
];

const CATEGORIES = [
  {
    key: 'stats', name: '📊 SERVER STATS', visibility: 'public', stats: true,
    channels: [
      { key: 'stat_members', name: '👥 Members: …', type: 'voice', locked: true },
      { key: 'stat_twitch', name: '💜 Twitch: …', type: 'voice', locked: true },
      { key: 'stat_live', name: '⚫ Offline', type: 'voice', locked: true },
    ],
  },
  {
    key: 'start', name: '📌 START HERE', visibility: 'public',
    channels: [
      { key: 'welcome', name: '👋│welcome', readonly: true, aliases: ['welcome', 'welcomes', 'arrivals', 'welcome-rules'] },
      { key: 'rules', name: '📜│rules', readonly: true, aliases: ['rules', 'rules-and-info', 'server-rules'] },
      { key: 'announcements', name: '📣│announcements', type: 'announcement', readonly: true, aliases: ['announcements', 'announcement', 'news'] },
      { key: 'live', name: '🔴│live-now', readonly: true, aliases: ['live', 'live-now', 'stream-alerts', 'going-live', 'twitch'] },
      { key: 'schedule', name: '📅│schedule', readonly: true, aliases: ['schedule', 'stream-schedule'] },
      { key: 'roles', name: '🎭│get-roles', readonly: true, visibility: 'member', aliases: ['roles', 'get-roles', 'self-roles', 'role-select'] },
    ],
  },
  {
    key: 'community', name: '💬 COMMUNITY', visibility: 'member',
    channels: [
      { key: 'general', name: '💬│general', aliases: ['general', 'chat', 'general-chat', 'main-chat', 'game-discussion'] },
      { key: 'intros', name: '🙋│introductions', aliases: ['introductions', 'intros', 'introduce-yourself'] },
      { key: 'clips', name: '🎬│clips', aliases: ['clips', 'highlights', 'clips-and-highlights'], topic: 'Post Twitch clips, TikToks or YouTube links. They show up on the website too.' },
      { key: 'memes', name: '😂│memes', aliases: ['memes', 'meme'] },
      { key: 'media', name: '📸│media', aliases: ['media', 'pics', 'pictures', 'setups'], topic: 'Setups, pets, screenshots, whatever.' },
      { key: 'suggestions', name: '💡│suggestions', readonly: true, aliases: ['suggestions', 'ideas', 'game-suggestions'], topic: 'Use /suggest or the form on the website. Vote with the buttons.' },
      { key: 'lfg', name: '🤝│looking-for-group', aliases: ['lfg', 'looking-for-group', 'lfg-chat'], topic: 'Use /lfg to find people to play with.' },
      { key: 'commands', name: '🤖│bot-commands', aliases: ['bot-commands', 'commands', 'bots', 'bot-spam'] },
    ],
  },
  {
    key: 'stream', name: '📺 STREAM', visibility: 'member',
    channels: [
      { key: 'streamchat', name: '📺│stream-chat', aliases: ['stream-chat', 'stream'], topic: 'Talk about the stream while it\'s on.' },
      { key: 'giveaways', name: '🎁│giveaways', readonly: true, aliases: ['giveaways', 'giveaway'] },
      { key: 'creators', name: '🎥│creator-corner', aliases: ['self-promo', 'promo', 'creator-corner', 'content-creators', 'share-your-stream'], topic: 'The one place you can share your own channel or content.' },
    ],
  },
  {
    key: 'games', name: '🎮 GAMES', visibility: 'member',
    channels: [
      { key: 'gta', name: '🚗│gta-vi', visibility: 'game', gameKey: 'g_gta', aliases: ['gta', 'gta-vi', 'gta-6', 'gta6'] },
      { key: 'fortnite', name: '🪂│fortnite', visibility: 'game', gameKey: 'g_fortnite', aliases: ['fortnite'] },
      { key: 'aincrad', name: '⚔️│echoes-of-aincrad', visibility: 'game', gameKey: 'g_aincrad', aliases: ['echoes-of-aincrad', 'aincrad', 'sao'] },
      { key: 'souls', name: '🔥│soulslikes', visibility: 'game', gameKey: 'g_souls', aliases: ['soulslikes', 'souls', 'wuchang'] },
      { key: 'sims', name: '🏪│sim-games', visibility: 'game', gameKey: 'g_sims', aliases: ['sim-games', 'sims', 'simulators'] },
    ],
  },
  {
    key: 'voice', name: '🔊 VOICE', visibility: 'member',
    channels: [
      { key: 'vc_hangout', name: '🛋️ Hangout', type: 'voice', aliases: ['general', 'hangout', 'lounge', 'General', 'lobby'] },
      { key: 'vc_gaming1', name: '🎮 Gaming 1', type: 'voice' },
      { key: 'vc_gaming2', name: '🎮 Gaming 2', type: 'voice' },
      { key: 'vc_watch', name: '📺 Watch Party', type: 'voice' },
      { key: 'vc_create', name: '➕ Create a Room', type: 'voice' },
      { key: 'vc_afk', name: '💤 AFK', type: 'voice' },
    ],
  },
  {
    key: 'support', name: '🎫 SUPPORT', visibility: 'member',
    channels: [
      { key: 'support', name: '🎫│open-a-ticket', readonly: true, aliases: ['support', 'tickets', 'help', 'open-a-ticket'] },
    ],
  },
  { key: 'tickets', name: '🎟️ TICKETS', visibility: 'staff', channels: [] },
  {
    key: 'staff', name: '🛡️ STAFF', visibility: 'staff',
    channels: [
      { key: 'modchat', name: '🛡️│mod-chat', aliases: ['mod-chat', 'staff-chat', 'mods'] },
      { key: 'modlog', name: '📋│mod-logs', aliases: ['mod-logs', 'logs', 'mod-log', 'audit-log'] },
      { key: 'vc_staff', name: '🛡️ Staff Voice', type: 'voice' },
    ],
  },
];

const ALL_ROLES = [...ROLES, ...LEVEL_ROLES, ...PING_ROLES, ...GAME_ROLES, ...PLATFORM_ROLES];

module.exports = { ROLES, LEVEL_ROLES, PING_ROLES, GAME_ROLES, PLATFORM_ROLES, CATEGORIES, ALL_ROLES };
