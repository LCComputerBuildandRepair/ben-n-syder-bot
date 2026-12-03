'use strict';
/** Every slash command object from src/commands (files may export one command or an array). */
const fs = require('fs');
const path = require('path');

module.exports = function loadCommands() {
  const dir = path.join(__dirname, 'commands');
  const out = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const mod = require(path.join(dir, file));
    for (const cmd of Array.isArray(mod) ? mod : [mod]) if (cmd?.data && cmd.execute) out.push(cmd);
  }
  return out;
};
