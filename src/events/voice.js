'use strict';
/** "➕ Create a Room": join it and you get your own voice channel, deleted when it empties. */
const { Events, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const config = require('../config');
const db = require('../database');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(before, after) {
    const guild = after.guild || before.guild;
    if (guild.id !== config.guildId) return;

    // joined the creator channel -> make a room
    if (after.channelId && after.channelId === db.channelId('vc_create') && after.member && !after.member.user.bot) {
      const creator = after.channel;
      const room = await guild.channels.create({
        name: `🎧 ${after.member.displayName}'s room`.slice(0, 90),
        type: ChannelType.GuildVoice,
        parent: creator.parentId,
        permissionOverwrites: [
          ...creator.parent.permissionOverwrites.cache.map((o) => ({ id: o.id, allow: o.allow, deny: o.deny, type: o.type })),
          { id: after.member.id, allow: [P.ManageChannels, P.MoveMembers, P.MuteMembers, P.Connect, P.ViewChannel] },
        ],
        reason: 'temp voice room',
      }).catch(() => null);
      if (room) {
        db.d.tempVcs[room.id] = after.member.id;
        db.save();
        await after.member.voice.setChannel(room).catch(() => {});
      }
    }

    // left a temp room -> delete if empty
    if (before.channelId && db.d.tempVcs[before.channelId] && before.channel && before.channel.members.size === 0) {
      delete db.d.tempVcs[before.channelId];
      db.save();
      await before.channel.delete('temp room empty').catch(() => {});
    }
  },
};
