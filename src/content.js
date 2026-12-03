'use strict';
/** Words. Edit freely, then run /panel to re-post. Kept in sync with the website's chat rules. */
const config = require('./config');

module.exports = {
  welcome: {
    title: `Welcome to ${config.serverName}`,
    body: [
      `This is the hangout for **${config.name}**'s stream: GTA VI chaos, Echoes of Aincrad grinds, soulslikes, sim games and whatever chat talks him into next.`,
      '',
      '**Getting in**',
      '1. Read **#📜│rules** and hit **Accept the rules** to unlock the server.',
      '2. Grab your games, platforms and pings in **#🎭│get-roles**.',
      '3. Say what\'s up in **#💬│general** or drop a clip in **#🎬│clips**.',
      '',
      '**When is Ben live?** No fixed schedule. Turn on **Live Alerts** in get-roles and you\'ll get pinged the second he goes live.',
    ].join('\n'),
  },

  rules: [
    ['Be cool to each other', 'Roast the gameplay all you want. Don\'t go after other people.'],
    ['No hate', 'Racism, homophobia, slurs and harassment get an instant ban. No warnings.'],
    ['No spoilers', 'Especially for story games. Spoiler-tag anything recent: ||like this||.'],
    ['Keep it in the right channel', 'Clips in #clips, memes in #memes, self-promo only in #creator-corner.'],
    ['No NSFW or gore', 'The stream is 18+, the pictures aren\'t. Keep media clean.'],
    ['No spam or DM advertising', 'No mass pings, no invite links, no "check out my server" DMs to members.'],
    ['No backseating unless Ben asks', 'Hints are welcome when he asks chat. Otherwise let him cook.'],
    ['Mods have the final say', 'If a mod asks you to drop something, drop it. Questions? Open a ticket.'],
  ],

  rulesFooter: 'By clicking Accept you agree to these rules and Discord\'s Terms of Service. Your display name, avatar and level may appear on the community leaderboard on the website; use /website privacy to hide yourself.',

  faq: [
    ['How do levels work?', 'You earn XP for chatting (once a minute) and hanging out in voice. Level 5, 15 and 30 unlock new roles. Check yours with /rank.'],
    ['How do I suggest a game?', 'Use /suggest here, or the form on the website. Everyone votes, and the top picks show up on the site.'],
    ['Can I play with Ben?', 'Game nights get posted in #announcements and as Discord events. Grab the Game Night role so you don\'t miss one.'],
  ],
};
