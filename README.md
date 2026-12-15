# After Timeout

Five-on-five basketball in the fictional Pacific Night League. Start with a single possession or run a California club through the playoffs.

**[Play in your browser](https://adiseshvsanklapur.github.io/after-timeout/)** · **[Try today’s Closing Time](https://adiseshvsanklapur.github.io/after-timeout/?clutch=today)**

![Davis runs a pick-and-roll for a dunk in Closing Time](media/gameplay.webp)

## Try this possession

Open Closing Time. You're down 77–74 with 45 seconds left, and your team attacks the basket on the right. Bring the ball up and press **Q** to call a high screen. Watch the marked teammate plant. If the defender stays with the screener, drive. If the defender follows you, let go of the movement keys and tap **J** as the big rolls. Hold **K** to start your shot and release when the indicator hits green. The defense can contest the finish, and a miss stays live for the rebound.

The daily challenge gives everyone who opens a date's link the same clubs, score and starting seed. At the buzzer you can download your scorecard and challenge a friend.

## Three ways to play

| Mode | What you can play |
| --- | --- |
| Exhibition | Pick any two clubs, choose 45-, 60-, or 90-second quarters, and play a full match. A tie sends the game to overtime. |
| Franchise | Choose one of six clubs, set your starting five from a seven-player roster, and use game earnings to train shooting, defense, speed or finishing. Play five league games, qualify for the four-team playoffs, and carry your roster and honors into another season. |
| Closing Time | Play the final 45 seconds of the fourth quarter. Retry the same scenario, compare scores with friends and keep your best margin on this browser. |

The game uses a 24-second shot clock, automatic inbounds and a once-per-quarter high screen. Contact is resolved through contests, blocks and steals. The launch rules omit foul calls, free throws and midgame substitutions. Franchise progress and mid-game checkpoints live in this browser's local storage.

## Controls

| Input | Offense | Defense |
| --- | --- | --- |
| WASD or arrows | Move and aim passes | Move |
| J | Pass | Switch defender |
| K or Space | Hold and release to shoot | Contest |
| L | Drive | Challenge the ball handler |
| Shift | Sprint | Sprint |
| Q | Call the high pick-and-roll | — |
| P or Escape | Pause | Pause |

On a phone, drag the left stick, use the three action buttons, and tap **Pick & roll** above the court to call the play. Landscape gives both thumbs room. The pale green ring and surname identify the athlete you control.

## Run locally

From the repository root, serve the static files with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local game](http://127.0.0.1:8000/). Run the simulation and persistence tests with a current Node.js release.

```sh
node --test
```

## How the game works

- `src/engine.js` advances ten players, the ball, the clocks and basketball events at 60 fixed ticks per second. Seeded randomness and tick-based inputs let tests reproduce the same possessions at different rendering rates.
- `src/arena.js` projects court coordinates, articulated athletes, ball flight, glass, nets and the crowd onto a 2D canvas. Stationary scenery is cached. The browser renders both wide and broadcast camera views from the live match state.
- `src/franchise.js` owns the schedule, simulated league results, player development, standings and seeded playoffs. `src/checkpoint.js` records changes in player input and replays them to reconstruct an interrupted game, including balls in flight.
- `src/challenge.js` generates date-based matchups and renders final scorecards locally. Keyboard, pointer and synthesized audio run in the browser. The game has no build step or runtime package dependencies.

The [game plan](GAME_PLAN.md) describes the next playbook, a two-prospect offseason, possession replays, original character animation, and the playtests that would justify a mobile release.

All court scenes, clubs, uniforms and game sounds are part of the game. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).
