# Rimwake

Down three. Forty-five seconds. You have the ball. Rimwake is a five-on-five basketball game where a friend can play the exact comeback you just finished.

**[Try Shootaround](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround)** · [Play Rimwake](https://adiseshvsanklapur.github.io/after-timeout/) · [Controls revamp plan](CONTROLS.md)

![A portrait shootaround showing the draw, aim guide, release, and result](media/gameplay.webp)

## One possession

Start in **Shootaround**. Put your thumb on **Pull ↓**, drag down until the projected arc reaches the rim, then lift. Try the elbow and the wing. The longer shot takes a longer pull. A slight leftward draw sends your release right. Return to the starting point and lift to cancel. Keep your thumb still and the aim and power stay steady.

In a match the left stick still works while you gather. A defender can close the gap before you release. Tap Pass to find an available teammate, or flick from Pass toward a teammate while driving in a different direction. On defense use Contest for a jump and Steal for a reach. The camera trails the offense. Passing, shooting and defending all use the same court orientation.

Call **Screen** once per quarter. Watch the marked teammate plant. If the defender follows you, release the stick and pass as the screener rolls to the basket. If the defender stays home, keep the ball and turn the corner.

## Game modes

| Mode | What carries over |
| --- | --- |
| **Shootaround** | Repeat open looks at the rim, from the elbow or on the wing. See your makes, attempts and release feedback. Each session starts fresh. |
| **Daily comeback** | Start the fourth down 77–74 with 45 seconds left. Everyone playing that UTC date gets the same teams and starting seed. Your best margin is saved on this device. Choose **Challenge a friend** after the buzzer. Their link displays your score before tipoff, compares the two margins afterward, and lets them send back their own result. |
| **Quick game** | Play four quarters and overtime if needed. **Set matchup** selects the clubs and 45-, 60-, or 90-second quarters. The game remembers that choice. |
| **Franchise** | Pick a California club, choose five starters from seven players, spend development credits, and play a five-game season. The top four play for the title. Local saves keep your roster, honors and interrupted fixtures. |

The arcade rules include a 24-second shot clock, directional passing, drives, contests, blocks and rebounds. Inbounds are automatic. Fouls, free throws and midgame substitutions are outside this release. Friend scores travel in the URL and are intended for casual comparisons.

## Phone and keyboard

Play upright on a phone or use the centered portrait court on desktop. The movement stick belongs to one thumb. The ball grip and directional pass belong to the other. The release guide appears during the draw and the clock keeps running in matches. **Pause → Game settings** swaps thumb placement on phones. A compact landscape layout keeps full draw travel within reach. Jersey-number indicators mark offscreen teammates in portrait.

| Desktop | Action |
| --- | --- |
| Mouse / pen | Drag down from the ball grip or court, adjust sideways and release. |
| WASD / arrows | Move relative to the camera and aim passes |
| J | Pass or switch defender |
| K / Space | Hold and release to shoot, or contest on defense |
| L / Shift | Drive or steal with L. Hold Shift to sprint. |
| Q | Call a high pick-and-roll |
| P / Esc | Pause |

Rimwake can be added to the home screen from a supporting browser. After the first online visit finishes caching the game, it can relaunch and play offline. The current game stays on the same version until its open tabs close. The original web address and storage keys keep existing seasons, saved possessions and dated invitations usable.

## Run and test

Serve the repository root with Python 3 and open [the local game](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Use a current Node.js release for tests. After changing any installed game asset, refresh the content-derived cache version before publishing to Pages.

```sh
node scripts/offline-release.js --write
node --test
```

## Implementation

- A seeded match simulation advances ten players, the ball and the clocks at a fixed 60 Hz. Career checkpoints store changes to **world-space input**. Camera orientation and thumb preferences apply before recording. New records can include the analog draw, aim and explicit release. Old four-field samples still replay. See [engine.js](src/engine.js) and [checkpoint.js](src/checkpoint.js).
- A perspective Canvas renderer trails the offense, eases passes, holds the shooter and basket through flight, and makes a single cut when the attacking end changes. The mark, court texture and environment are generated locally. Touch devices use a capped pixel density and render cadence. See [arena.js](src/arena.js) and [court.js](src/court.js).
- The league is a deterministic round robin followed by seeded playoffs. Club development changes ratings used on the court. See [franchise.js](src/franchise.js).
- The browser generates dated fixtures, result images and challenges. On supported devices the share button opens the native sheet, with clipboard and manual-link fallbacks. The service worker caches the scoped game shell and leaves other sites and projects alone. See [invite.js](src/invite.js) and [sw.js](sw.js).

The [product plan](GAME_PLAN.md) covers the original camera and brand changes, friend challenges and physical-device playtests. The [controls plan](CONTROLS.md) covers the current interaction design and release checks.

Court art, uniforms, product marks and synthesized court sounds are original to the game. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).
