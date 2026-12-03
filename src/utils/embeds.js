'use strict';
const { EmbedBuilder } = require('discord.js');
const config = require('../config');

let icon = null;
const setIcon = (url) => (icon = url);

function base(color = config.color) {
  const e = new EmbedBuilder().setColor(color);
  if (icon) e.setFooter({ text: config.name, iconURL: icon });
  else e.setFooter({ text: config.name });
  return e;
}

module.exports = {
  setIcon,
  getIcon: () => icon,
  base,
  brand: (title, desc) => base().setTitle(title).setDescription(desc || null),
  info: (title, desc) => base().setTitle(title).setDescription(desc || null),
  ok: (title, desc) => base(0x22c55e).setTitle(title).setDescription(desc || null),
  warn: (title, desc) => base(0xf59e0b).setTitle(title).setDescription(desc || null),
  err: (title, desc) => base(0xef4444).setTitle(title).setDescription(desc || null),
};
