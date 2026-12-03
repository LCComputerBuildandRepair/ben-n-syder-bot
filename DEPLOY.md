# Deploying Ben N Syder's bot

About 15 minutes. You need: Ben (or whoever owns the server) to add the bot, and the Oracle box.

## 1. Create the bot (Discord Developer Portal)

1. Go to https://discord.com/developers/applications → **New Application** → name it `Ben N Syder` (or "Syder Bot").
2. **General Information**: copy the **Application ID**. That's `CLIENT_ID`.
3. **Bot** tab:
   - **Reset Token** → copy it. That's `DISCORD_TOKEN`. Never share it or commit it.
   - Turn ON **Server Members Intent** and **Message Content Intent**. (Presence is not needed.)
   - Turn OFF **Public Bot** so nobody else can add it.
4. **Installation** tab (or OAuth2 → URL Generator): scopes `bot` + `applications.commands`, permission **Administrator**. Open the link and add it to Ben's server.
   - Administrator keeps `/setup` simple. It needs to create roles/channels, set permissions, AutoMod rules and events.
5. In Discord: **Server Settings → Roles** → drag the bot's role to the **very top**. It can only manage roles below its own.
6. Get the server ID: User Settings → Advanced → Developer Mode on, then right-click the server icon → **Copy Server ID**. That's `GUILD_ID`.

## 2. The website link (shared secret)

Make one random secret. It goes in two places.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- **Netlify** → ben-n-syder site → Site configuration → Environment variables → add `SITE_BRIDGE_SECRET` = that value → **Deploys → Trigger deploy** (env changes need a redeploy).
- The bot's `.env` (next step) gets the same value.

While you're in Netlify, add `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` there too, and use the same two in the bot's `.env`. Both are optional; without them everything still works through decapi.

## 3. Run it on the Oracle box (pm2)

```bash
ssh -i "<path to your ssh key>" ubuntu@<your server IP>   # same login as the other bots
cd ~ && git clone https://github.com/LCComputerBuildandRepair/ben-n-syder-bot.git && cd ben-n-syder-bot
npm install --omit=dev
cp .env.example .env
read -p "DISCORD_TOKEN: " V && sed -i "s|^DISCORD_TOKEN=.*|DISCORD_TOKEN=$V|" .env
read -p "CLIENT_ID: " V && sed -i "s|^CLIENT_ID=.*|CLIENT_ID=$V|" .env
read -p "GUILD_ID: " V && sed -i "s|^GUILD_ID=.*|GUILD_ID=$V|" .env
read -p "SITE_BRIDGE_SECRET: " V && sed -i "s|^SITE_BRIDGE_SECRET=.*|SITE_BRIDGE_SECRET=$V|" .env
npm run check
pm2 start index.js --name ben-bot && pm2 save
pm2 logs ben-bot --lines 30
```

You should see `[ready] ...`, `21 slash commands registered` and `[site] syncing with https://ben-n-syder.netlify.app`.

Optional, once: `npm run avatar` sets Ben's logo and banner on the bot's profile.

**Updating later:**

```bash
cd ~/ben-n-syder-bot && git fetch origin && git reset --hard origin/main && npm install --omit=dev && pm2 restart ben-bot
```

`data/db.json` (levels, warnings, tickets, giveaways) is not in git, so updates never wipe it. Back it up now and then.

## 4. Build the server

In Discord, as Ben or an admin:

1. `/setup` (preview is the default). It lists what it would create or adopt and changes nothing.
2. `/setup mode:all`. This creates roles, categories, channels, permissions, AutoMod, panels and stat counters.
   - Existing channels with matching names (`general`, `rules`, `clips`, etc.) are **adopted**: renamed and moved, with their history kept.
   - It's safe to run again any time. It fixes anything missing and duplicates nothing.
3. Give Ben the **Streamer** role and the mods **Moderator**.
4. Check **Server Settings → Onboarding / Community**. If Community is enabled, `#rules` and the announcement channel are set automatically.

## 5. After it's running

- Ben's Twitch panel still links the old Discord invite. Point it at https://discord.gg/kmAduAZzgJ.
- His Twitch panel also lists TikTok as `@nickopalka1`. Confirm which TikTok handle is right (the site and bot use `@ben_n_syder_b4u`).
- In `/live` you can see whether the website sync is working.
- Planned streams on Ben's Twitch schedule become Discord events automatically (every 30 min). Game nights come from `/gamenight`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Used disallowed intents` | Turn on Server Members + Message Content intents (step 1.3) |
| `Missing Permissions` during setup | Bot role isn't at the top (step 1.5) |
| Commands don't show | Restart Discord (Ctrl+R). Check `GUILD_ID` |
| Website Discord sections empty | `SITE_BRIDGE_SECRET` must match in Netlify and `.env`, and Netlify must be redeployed after adding it. `/live` shows the last sync error |
| Website suggestions not arriving | Same as above. The bot pulls them every 60s |
