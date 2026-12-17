# Publish the world leaderboards

Rimwake’s website and the leaderboard can share one Cloudflare Worker. The Worker serves the game files and sends ranking requests to one SQLite-backed Durable Object, so players in different regions see the same standings. GitHub Pages can use that same service.

The official Worker and Pages entry points can open the live board before the game downloads its configuration. The downloaded file launcher reads the same public boards anonymously and links to the corresponding hosted mode for ranked play. Local saves and identity remain on disk. Other web deployments discover the service from their own `world-config.json`. The standings screen retries on reconnect and offers a manual retry.

## Deploy

1. [Deploy Rimwake to your Cloudflare account](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fadiseshvsanklapur%2Fafter-timeout). Review the project and deploy it. The repository’s Wrangler configuration creates the `WORLD` binding and its SQLite migration. The asset build sets the Worker-hosted game to use its own API. [Cloudflare’s deployment guide](https://developers.cloudflare.com/workers/platform/deploy-buttons/)
2. Open the new Worker URL and check the standings from the title screen, Player Career, and Franchise. A new database has three empty boards. Run the local verification below to exercise scoring with private test players.
3. To connect the existing GitHub Pages game, set the repository’s `world-config.json` to the Worker’s HTTPS origin and publish that change to Pages. Its format is `{"apiBase":"https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev"}`. The Pages origin `https://adiseshvsanklapur.github.io` is already allowed by `wrangler.jsonc`. For another Pages site, change `PAGES_ORIGIN` to its origin. A comma-separated list supports additional frontend origins.

From a checkout on a machine signed into Cloudflare, the equivalent deploy command is `npx wrangler@4 deploy`. Run `npx wrangler@4 deploy --dry-run` to check the bundle without uploading. After the next game version, redeploy the Worker alongside the site so both use the same course and release scoring. Review usage in Workers and Durable Objects on the account. [Durable Objects usage and pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Scores and identity

The three match boards have separate totals for each profile. The home menu shows the current UTC day's **Comeback**. Every completed ranked attempt earns points. A win starts at 18 XP plus twice the winning margin, capped at a 14-point margin. A loss starts at 14 XP minus the losing margin, with a minimum of 3. Add 2 per assist for the first three assists and 1 per steal or block for the first three stops combined. Subtract 1 for each of the first three turnovers. Keep at least 1 XP before multiplying by 1 on Easy, 1.25 on Medium or 1.5 on Hard. Round the result to the nearest whole XP.

**Player Career** adds the guard's earned appearance XP using the same box-score rules as the locker room. **Franchise** awards three league points per win and one per played loss. These two boards accumulate over the profile's lifetime. They begin with games verified by this service. Earlier local careers retain their device progress.

For equal points the boards compare wins, total point margin, assists, defensive stops and fewer turnovers, in that order. Career uses the guard's individual line for assists, stops and turnovers. Remaining ties go to the profile that reached its current total first, with a stable profile identifier deciding a same-millisecond finish. The top 50 and the signed-in player's own rank are available on every board. When a scored player's immediate rival also falls outside the top 50, the three match boards return that rival's public ID, name, XP or league points, and rank in the optional `ahead` field.

Public reads work without a profile. The first ranked match or profile edit on a configured web host registers a random browser credential. The server stores its hash and uses a separate public ID. The player's chosen name and basketball logo follow that identity across all boards. Numeric logo IDs use the existing `avatar` field, including on Daily Five when the client requests `/v1/board?logos=1`. Each browser origin has its own device credential. Clearing the browser's storage loses access to its profile.

## Match API

| Request | Result |
| --- | --- |
| `GET /v1/boards/comeback` | Today's UTC standings. Pass `?day=YYYY-MM-DD` to read a prior day. |
| `GET /v1/boards/career` or `/v1/boards/franchise` | Lifetime standings for that mode. |
| `POST /v1/players` | Register or resume the bearer credential. |
| `PATCH /v1/me` | Apply a public name and/or an avatar index from 0 through 7. |
| `POST /v1/matches` | Issue a ticket for a mode and its fixture using `fixture.rules: 10`. The response echoes the accepted rules. A current comeback carries an attempt ID. Each career or franchise appearance uses its existing fixture ID. |
| `POST /v1/matches/<ticket>` | Submit the tick count and run-length encoded inputs. Returns the awarded points and updated personal standing. |

The service reconstructs the matchup from built-in clubs and fixture generation. It replays inputs at 60 Hz with the rules in the issued ticket, checks for actual play and a final buzzer, and computes the award from the resulting box score. Tickets issued before distance-based shooting retain their v9 rules through expiry. Career setup comes from the local save, so the service checks player ratings and lineups against club, build, training and appearance limits. The game accepts device-reported controls. Replay verification cannot distinguish a skilled human from automated inputs.

Match tickets last 24 hours and may finish across midnight. Results belong to the day a comeback started. A match submission supports 28,800 fixed steps (eight minutes of simulation) and up to 1,500,000 bytes. Other JSON writes accept up to 4,096 bytes. The server checks wall time before running the simulation, allows up to ten issued tickets per minute per profile, and permits six grading attempts per ticket. A finish must arrive at least 75% of its simulation duration after issue and the preceding verified match on that profile, with a two-second allowance and a one-second floor. Concurrent games therefore cannot multiply the scoring rate. Successful grades update the board and receipt together. Repeating an accepted submission returns its original award. Unfinished tickets and daily match receipts older than 48 hours from issue are cleaned up on subsequent starts. Career and franchise retain compact completion receipts for each fixture, even after a career restart. Input histories are used in memory and discarded. Finished offline games still award local progress, and an interrupted upload of a ticketed game can retry from the originating browser.

The original Daily Five routes (`/v1/board` and `/v1/rounds`) retain their existing scores, ranking and clients. Daily Five verifies five server-issued stations, awards 10 XP plus 2 per make and uses shared ranks for equal totals. Its tickets last one hour and its receipts last 48 hours. Daily Five totals stay on their own board.

## Local verification

With Node 24 or newer, start a development API using `node backend/local.js`. It binds to `http://127.0.0.1:8787` and saves a real SQLite database. Set `PORT` or `WORLD_DB` to change the port or database path. Point the locally served game’s `world-config.json` at that URL. The default permitted frontend origins are localhost and 127.0.0.1 on port 8000. Use `PAGES_ORIGIN` for a different port. Keep the published config on HTTPS.

Run `node --test tests/world.test.js tests/ranked-boards.test.js` for database, HTTP, ranking, device identity and network-retry checks. `npx wrangler@4 dev --local` runs the full game and Worker together on hosts supporting Cloudflare’s local runtime.
