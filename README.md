# Ben N Syder bot

All-in-one Discord bot for Ben N Syder's community ([twitch.tv/ben_n_syder_b4u](https://www.twitch.tv/ben_n_syder_b4u)). It builds the whole server, runs it, and keeps it in sync with Twitch and the website ([ben-n-syder.netlify.app](https://ben-n-syder.netlify.app)).

Setup: see **[DEPLOY.md](DEPLOY.md)**.

## What it does

**Builds the server** with `/setup`: roles (Streamer, Moderator, VIP, Supporter, Member, level roles, ping/game/platform roles), categories and channels with proper permissions, native AutoMod (slurs, spam, mention spam, outside invites), stat counters, and all panels. It adopts existing channels instead of duplicating them and is safe to re-run.

**Twitch**
- Go-live alert in #live-now pinging **Live Alerts**, with a live-updating embed (title, game, viewers, peak). Recaps the stream when it ends.
- Bot status shows "Streaming" while Ben is live.
- Ben's Twitch schedule becomes Discord events automatically, and the #schedule panel stays current.

**Community**
- Rules gate (accept button → Member role), self-roles (pings, games, platforms) via dropdowns.
- XP and levels from chat and voice, with Regular / Veteran / Legend roles. `/rank`, `/leaderboard`.
- Suggestions with voting, threads and staff statuses (planned / done / declined). The author gets a DM when status changes.
- `/lfg` squad finder with join buttons, `/gamenight` events, button giveaways with level requirements, native `/poll`.
- Join-to-create voice rooms, tickets (help / report / business) with transcripts, clips channel tracking.

**Moderation**: `/warn` `/warnings` `/timeout` `/kick` `/ban` `/purge`, spam auto-timeout, and join/leave/edit/delete logs in #mod-logs.

## Website bridge

```
Discord bot ── POST snapshot every 2 min ──▶ /api/community ──▶ website /community, home, /schedule
            ◀── GET + DELETE /api/inbox ──── /api/suggest ◀── suggestion form on the website
```

The website shows the server's live stats, latest announcement, upcoming events (streams + game nights), the XP leaderboard, clips posted in #clips, and the top suggestions. Visitors can submit suggestions on the site and they land in #suggestions for voting. Members can hide themselves from the site with `/website privacy`.

Both directions use one shared secret, `SITE_BRIDGE_SECRET`. The bot needs no open ports.

## Layout

```
index.js               client, loads commands + events
src/config.js          brand, links, tuning (secrets come from .env)
src/structure.js       every role / category / channel /setup builds
src/content.js         welcome text, rules, FAQ
src/panels.js          welcome / rules / roles / support / live / suggestions panels
src/commands/          slash commands (a file can export several)
src/events/            gateway events
src/services/          twitch, schedule, levels, suggestions, giveaways, tickets, clips, stats, site
data/db.json           all saved state (git-ignored)
```

`npm run check` validates every module and command offline.
