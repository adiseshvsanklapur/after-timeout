# Publish the world leaderboard

Rimwake’s website and the leaderboard can share one Cloudflare Worker. The Worker serves the game files and sends ranking requests to one SQLite-backed Durable Object, so players in different regions see the same standings. GitHub Pages can use that same service.

The official Worker and Pages entry points can open the live board before the game downloads its configuration. Other deployments discover the service from their own `world-config.json`. The standings screen retries on reconnect and offers a manual retry. It reads current XP from the server and keeps pending score receipts on the originating device.

## Deploy

1. [Deploy Rimwake to your Cloudflare account](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fadiseshvsanklapur%2Fafter-timeout). Review the project and deploy it. The repository’s Wrangler configuration creates the `WORLD` binding and its SQLite migration. The asset build sets the Worker-hosted game to use its own API. [Cloudflare’s deployment guide](https://developers.cloudflare.com/workers/platform/deploy-buttons/)
2. Open the new Worker URL and play a completed Daily Five. Open the same URL in a separate browser profile. Both should see the first player’s XP on the world leaderboard.
3. To connect the existing GitHub Pages game, set the repository’s `world-config.json` to the Worker’s HTTPS origin and publish that change to Pages. Its format is `{"apiBase":"https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev"}`. The Pages origin `https://adiseshvsanklapur.github.io` is already allowed by `wrangler.jsonc`. For another Pages site, change `PAGES_ORIGIN` to its origin. A comma-separated list supports additional frontend origins.

From a checkout on a machine signed into Cloudflare, the equivalent deploy command is `npx wrangler@4 deploy`. Run `npx wrangler@4 deploy --dry-run` to check the bundle without uploading. After the next game version, redeploy the Worker alongside the site so both use the same course and release scoring. Review usage in Workers and Durable Objects on the account. [Durable Objects usage and pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Scoring and player identity

- A viewer can read the standings immediately. Starting a ranked round or choosing a public player name registers a random device credential. The API stores its hash. The player can keep the automatic name. Clearing browser storage loses access to that player, and each browser origin has its own saved identity.
- Ranked Daily Five accepts a server-issued ticket for today’s UTC course and five recorded releases. The server regrades every release using the game’s scoring code and awards **10 XP plus 2 per make** in one database transaction. Completing another round can earn XP again. Equal totals share a rank. The response includes the top 50 and the player’s own standing.
- A player can have one unfinished ticket on the current course at a time. Tickets are valid for one hour, including across midnight. The first valid submission completes the ticket. Identical or conflicting retries return its saved award. Completed receipts are retained for 48 hours from their start; lifetime totals persist.
- If a completed submission loses its connection, the client saves it before sending and retries when the board is opened or another round starts. Device-only games still earn local progression. The worldwide score only uses server-graded ranked play. This limits false score claims and duplicate awards; browser gestures are client-reported and this is a casual competition.

## Local verification

With Node 24 or newer, start a development API using `node backend/local.js`. It binds to `http://127.0.0.1:8787` and saves a real SQLite database. Set `PORT` or `WORLD_DB` to change the port or database path. Point the locally served game’s `world-config.json` at that URL. The default permitted frontend origins are localhost and 127.0.0.1 on port 8000. Use `PAGES_ORIGIN` for a different port. Keep the published config on HTTPS.

Run `node --test tests/world.test.js` for database, HTTP, ranking, device identity and network-retry checks. `npx wrangler@4 dev --local` runs the full game and Worker together on hosts supporting Cloudflare’s local runtime.
