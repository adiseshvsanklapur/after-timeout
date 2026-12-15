# Rimwake

Down three. Forty-five seconds. You have the ball. Rimwake is a five-on-five basketball game where a friend can play the exact comeback you just finished.

**[Play Rimwake](https://adiseshvsanklapur.github.io/after-timeout/)** · [Today’s comeback](https://adiseshvsanklapur.github.io/after-timeout/?clutch=today) · [Product plan and design review](GAME_PLAN.md)

![The camera trails Nico Lin as he calls a high screen and finds Dean Vega for a finish](media/gameplay.webp)

## One possession

The camera sits behind the ball handler and looks toward the attacking hoop. Push up to drive, aim across the court to pass, and hold Shoot to gather. Release in the mint window. A guard shooting from the wing, a runner finishing at the rim, and a defender contesting the shot have distinct animations. The rim and your marked player stay in frame as possession changes. A higher tactical camera is available in the pause settings.

Call **Screen** once per quarter. Watch the marked teammate plant. If the defender follows you, release the stick and pass as the screener rolls to the basket. If the defender stays home, keep the ball and turn the corner.

## Three ways to play

| Mode | What carries over |
| --- | --- |
| **Daily comeback** | Start the fourth down 77–74 with 45 seconds left. Everyone playing that UTC date gets the same teams and starting seed. Your best margin is saved on this device. Choose **Challenge a friend** after the buzzer. Their link displays your score before tipoff, compares the two margins afterward, and lets them send back their own result. |
| **Quick game** | Play four quarters and overtime if needed. **Set matchup** selects the clubs and 45-, 60-, or 90-second quarters. The game remembers that choice. |
| **Franchise** | Pick a California club, choose five starters from seven players, spend development credits, and play a five-game season. The top four play for the title. Local saves keep your roster, honors and interrupted fixtures. |

The arcade rules include a 24-second shot clock, directional passing, drives, contests, blocks and rebounds. Inbounds are automatic. Fouls, free throws and midgame substitutions are outside this release. Friend scores travel in the URL and are intended for casual comparisons.

## Phone and keyboard

Portrait and landscape use a two-thumb layout. Drag the left stick to move and push it to the edge to sprint. Pass and Drive flank the main Shoot button. On defense they become Switch, Steal and Contest. **Pause → Game settings** can move shooting to the left thumb. Jersey-number indicators mark offscreen teammates in portrait.

| Desktop | Action |
| --- | --- |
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

- A seeded simulation advances ten players, the ball and the clocks at a fixed 60 Hz. Career checkpoints store changes to **world-space input**. Camera orientation and thumb preferences apply to fresh input before recording so older match tapes still replay. See [engine.js](src/engine.js) and [checkpoint.js](src/checkpoint.js).
- A perspective Canvas renderer trails the offense, eases passes, holds the shooter and basket through flight, and makes a single cut when the attacking end changes. The mark, court texture and environment are generated locally. Touch devices use a capped pixel density and render cadence. See [arena.js](src/arena.js) and [court.js](src/court.js).
- The league is a deterministic round robin followed by seeded playoffs. Club development changes ratings used on the court. See [franchise.js](src/franchise.js).
- The browser generates dated fixtures, result images and challenges. On supported devices the share button opens the native sheet, with clipboard and manual-link fallbacks. The service worker caches the scoped game shell and leaves other sites and projects alone. See [invite.js](src/invite.js) and [sw.js](sw.js).

Court art, uniforms, product marks and synthesized court sounds are original to the game. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).
