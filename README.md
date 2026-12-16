# Rimwake

Down three. Forty-five seconds. You have the ball. Play five-on-five in the Rimwake House League, then give a friend the same comeback and a score to beat.

**[Play the daily comeback](https://adiseshvsanklapur.github.io/after-timeout/?clutch=today)** · [Quick game](https://adiseshvsanklapur.github.io/after-timeout/?mode=quick) · [Try the dunk drill](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround&spot=dunk)

![Backspin completes three passes and an assisted basket against Slipstream, raising team chemistry from 0 to 28](media/gameplay.webp)

## Rimwake House League

Backspin, Crosscut, Ripline, Slipstream, Highrail and Upshift share one league. Your players wear deep green with mint trim. Opponents wear chalk with ink trim. The scoreboard and exported scorecard use the same kit colors.

Each team starts a match with **0 chemistry**. A pass to a fresh receiver adds **8** on the catch, up to three receivers per possession. A give-and-go is still a good basketball play. Its return pass to the original handler earns no extra points. An assisted basket adds **4**. Losing the ball on a steal or running out the shot clock costs **8**.

At **100 chemistry**, a pass can travel **12% faster**. An open shot released within two seconds of a catch can gain **8 percentage points** of make probability. The bonus scales with the meter and applies to both teams. See the two meters under the score during play and their closing values in the box score.

## One possession

Start with a wing three in **Shootaround**. Pull down to the distance notch, center the arc, and lift when the release marker enters the mint band. A leftward draw sends the shot right. Slide back to the starting point and lift to cancel. On a clean release, the shooter’s rating, distance, defender and any catch-and-shoot chemistry bonus still affect the outcome.

The release band passes once per gather. In a match the left stick still works, and defensive pressure gives you about **1.6–2.1 seconds** before a turnover. **Release now** appears in the last 0.65 seconds. In Shootaround you can stay on the ball after a late gather and reset for another try.

Within **2.15 metres** of the rim the grip changes to **Dunk ↑**. Swipe upward and lift in the finish band. A controlled straight swipe produces a two-hand dunk. Full straight extension earns a tomahawk, and a committed diagonal swipe earns a reverse when timed well. A defender can block the attempt. On a make, both courts see the finish callout and hear its rim impact if sound is enabled. Jumpers have their own release and net sounds, with **BANG!** for a made three and **CASH!** for a made two.

Tap Pass to find an available teammate, or flick from Pass toward a teammate while driving in a different direction. On defense use Contest for a jump and Steal for a reach. The camera trails the offense. Passing, shooting and defending all use the same court orientation.

Call **Screen** once per quarter. Watch the marked teammate plant. If the defender follows you, release the stick and pass as the screener rolls to the basket. If the defender stays home, keep the ball and turn the corner.

## Game modes

| Mode | What carries over |
| --- | --- |
| **Shootaround** | Choose a close jumper, elbow jumper, wing three or dunk drill. Every attempt uses the live shooting rules and the session keeps a make/attempt count. |
| **Daily comeback** | Start the fourth down 77–74 with 45 seconds left. Everyone playing that UTC date gets the same teams and starting seed. Your best margin is saved on this device. Choose **Challenge a friend** after the buzzer. Their link displays your score before tipoff, compares the two margins afterward, and lets them send back their own result. |
| **Quick game** | Play solo against the CPU or head-to-head against a friend on a second device. **Matchup settings** selects the two clubs and 45-, 60-, or 90-second quarters. Tied games go to overtime. |
| **Franchise** | In **Season**, play or resume the next fixture and see all five opponents. In **Roster**, swap starters and train individual players. **League** shows standings, the playoff bracket and past seasons. The top four play for the title. |

The arcade rules include a 24-second shot clock, directional passing, drives, contests, blocks and rebounds. Inbounds are automatic.

### Play a friend

1. Open **Quick game → Play a friend → Host a game** and share the invite privately. Keep the original tab open.
2. The other player opens the invite, taps **Create reply**, and sends the reply code back.
3. The host pastes the code and taps **Connect & play**. Each player sees their own club in green and controls it on offense and defense. Opening a timeout pauses the game for both players. Leaving ends the exhibition.

The invite expires after five minutes. Both browsers connect directly using a WebRTC data channel. A STUN server helps discover routes. Some school, work or carrier networks need a relay, which this release does not provide. If a connection fails, try the same Wi-Fi or another network and create a fresh invite. The host runs the simulation and sends the other player the court, clock, events and box score.

## Phone and keyboard

Play upright on a phone or use the centered portrait court on desktop. The movement stick belongs to one thumb. The ball grip and directional pass belong to the other. The release guide appears during the draw and the clock keeps running in matches. **Pause → Game settings** swaps thumb placement on phones. A compact landscape layout keeps full draw travel within reach. Jersey-number indicators mark offscreen teammates in portrait.

| Desktop | Action |
| --- | --- |
| Mouse / pen | Drag down for a jumper or up at the rim, then lift in the mint band. Start on the ball grip or court. |
| WASD / arrows | Move relative to the camera and aim passes |
| J | Pass or switch defender |
| K / Space | Hold and release in the mint band. At the rim, add Shift for a tomahawk or lateral movement for a reverse. Tap to contest on defense. |
| L / Shift | Drive or steal with L. Hold Shift to sprint. |
| Q | Call a high pick-and-roll |
| P / Esc | Pause |

Rimwake can be added to the home screen from a supporting browser. After the first online visit finishes caching the game, it can relaunch and play offline. A new release takes over after its old game tabs close. Existing seasons and saved possessions migrate on this device. Dated invitations keep their roster matchup and starting seed.

## Run and test

To play from a downloaded copy, keep the repository folder together and open `index.html` in a browser. **Play the comeback** starts today's fourth quarter from disk. Shared challenges link to the public game.

For development, serve the repository root with Python 3 and open [the local game](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

The hosted game loads the source modules directly. After editing the game, rebuild the local-file script and refresh the offline cache before publishing. Install the development dependencies once with `npm ci`.

```sh
npm run build:local
node scripts/offline-release.js --write
node --test
```

## Implementation

- A seeded match simulation advances ten players, the ball and the clocks at a fixed 60 Hz. Career checkpoints store changes to **world-space input**. Camera orientation and thumb preferences apply before recording. New records can include the analog draw, aim and explicit release. Old four-field samples still replay. See [engine.js](src/engine.js) and [checkpoint.js](src/checkpoint.js).
- A perspective Canvas renderer trails the offense, eases passes, holds the shooter and basket through flight, and makes a single cut when the attacking end changes. The mark, court texture and environment are generated locally. Touch devices use a capped pixel density and render cadence. See [arena.js](src/arena.js) and [court.js](src/court.js).
- The league is a deterministic round robin followed by seeded playoffs. Club development changes ratings used on the court. See [franchise.js](src/franchise.js).
- The browser generates dated fixtures, result images and challenges. On supported devices the share button opens the native sheet, with clipboard and manual-link fallbacks. The service worker caches the scoped game shell and leaves other sites and projects alone. See [invite.js](src/invite.js) and [sw.js](sw.js).

The [league plan](LEAGUE.md) covers the clubs, chemistry rules, save migration and release checks. The [controls plan](CONTROLS.md) covers the pull-back shot design. The [product plan](GAME_PLAN.md) records the camera, original artwork and friend challenges.

Court art, uniforms, product marks and synthesized court sounds are original to the game. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).
