# Rimwake

Create a guard, shoot your way into the draft, and play the last 45 seconds for your club. Rimwake also has live five-on-five against a friend, franchise seasons and a daily comeback.

**[Play Rimwake](https://adiseshvsanklapur.github.io/after-timeout/)** · [Play Daily Five](https://adiseshvsanklapur.github.io/after-timeout/?mode=rivals) · [Enter the player combine](https://adiseshvsanklapur.github.io/after-timeout/?mode=player) · [Quick game](https://adiseshvsanklapur.github.io/after-timeout/?mode=quick) · [Try both rim finishes](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround&spot=dunk)

![A player swipes down for a layup, then up for a dunk from the same spot in Rimwake Shootaround](media/gameplay.webp)

## Daily Five and worldwide XP

Everyone plays the same five shots on Medium for each UTC day. Finish a round to earn **10 XP plus 2 per make**. Every new round counts. Your best on that course is saved separately. Archived courses are available for practice.

When you start Daily Five online, the server issues the round, grades the five releases and adds the earned XP to the worldwide leaderboard. Equal XP totals share a rank. Play under an automatic player name, or edit the name under **Leaderboard → Progress**. A device keeps its identity across career restarts. Clearing the browser’s storage starts a new identity. [World leaderboard](https://adiseshvsanklapur.github.io/after-timeout/?mode=leaderboard)

The game also runs offline. Completed rounds and played matches grow personal milestones on that device. An online Daily Five round grows both personal progress and ranked XP. Other completed match modes earn 10 personal XP per played finish. Older saves keep their XP. Player Career has its own development record for the guard’s ratings.

| Personal XP | Player Career unlock |
| --- | --- |
| 50 | **Game Winner** widens the release band on a go-ahead jumper or layup in the final 10 seconds. A defender can still block it. |
| 150 | **Catch & Shoot** widens the band on an open jumper within two seconds of a teammate’s pass. |
| 500 | **Rim Echo** adds expanding rings to a dunk call. |
| 1,000 | **Afterglow** lights up a made three. Each additional 1,000 XP earns a new colorway. |

GitHub Pages and the Worker-hosted game share one worldwide leaderboard at `rimwake.adivsanklapur.workers.dev`. The Worker stores scores in SQLite. Each browser keeps its player identity on the site where that player started. [Deployment steps](backend/README.md)

## Rimwake clubs

Backspin, Crosscut, Ripline, Slipstream, Highrail and Upshift share one league. Your players wear deep blue with sky-blue trim. Opponents wear chalk with ink trim. The scoreboard and exported scorecard use the same kit colors.

Each team starts a match with **0 chemistry**. A pass to a fresh receiver adds **8** on the catch, up to three receivers per possession. A give-and-go is still a good basketball play. Its return pass to the original handler earns no extra points. An assisted basket adds **4**. Losing the ball on a steal or running out the shot clock costs **8**.

At **100 chemistry**, a pass can travel **12% faster**. An open jumper released within two seconds of a catch gets a wider scoring band, by up to **3.5 percentage points of draw travel on either side**. The bonus scales with the meter and applies to both teams. The live scoreboard shows both meters. Open **Timeout → Match stats** for the numbers and recent changes. The final box score includes the closing values.

## One possession

Start at the rim in **Shootaround**. From the same position, **swipe down for a layup** or **swipe up for a dunk**. Lift when the white marker is in the sky-blue band and the meter says **Release**. A layup needs only a short, straight pull. A dunk needs more extension. A full straight upward stroke can throw a tomahawk, and a diagonal can finish with a reverse. Slide back to the starting point and lift to cancel.

For a jumper, pull down and steer the crosshair over the orange rim. Pull right to aim left, or left to aim right. Watch the band for distance. You can ease a long pull back before lifting. An open shot with the right aim and strength goes in every time. A miss tells you what to change. A jumping defender within blocking range can stop a shot, and holding a gather too long in a match exposes the ball.

**Easy**, **Medium** and **Hard** change the width of the release window. The shooter’s rating, range and defensive spacing affect the meter you see. Shootaround has no gather clock. Made threes call **BANG!**, twos call **CASH!**, and each audible dribble follows the ball’s floor contact.

Tap Pass to find an available teammate, or flick from Pass toward a teammate while driving in a different direction. On defense use Contest for a jump and Steal for a reach. The camera trails the offense. Passing, shooting and defending all use the same court orientation.

Call **Screen** once per quarter. Watch the marked teammate plant. If the defender follows you, release the stick and pass as the screener rolls to the basket. If the defender stays home, keep the ball and turn the corner.

### Signature book

Land an Eastbay, a spin dunk, the combined **360 Eastbay**, a look-away three, a night-night three or a power stomp. Open **Challenges → Signature book** or the book in Player career. Choose a move to reveal its guide. The first make marks it as discovered. In the dunk drill, try a full 45° upward swipe for an Eastbay. A live catch at the rim opens more options. A centered catch-and-shoot three can trigger a look-away even if the shot misses.

## Game modes

Home opens with **Quick game** for a new player. A saved Franchise takes the lead with its club and record. A saved Player career takes the lead when it is the only career. **Careers** opens both starting paths, **Challenges** holds Daily Five, Daily comeback and the Signature book, and **Shootaround** opens directly onto the court. **Leaderboard** and **Settings** sit above the court preview.

| Mode | What carries over |
| --- | --- |
| **Player career** | Create a named guard, take nine combine attempts and sign with the club that drafts you. Play closing quarters as your guard. Play opens the next appearance. Progress shows Shooting, Finishing, Speed and Defense as current rating / potential, the exact ratings used on court, and your next upgrade. Each build can develop eight points in each rating. Career totals, ranks and the Signature book are available there. Your points, assists, rebounds and defensive plays earn XP. Each finished rep and appearance saves on this device. |
| **Shootaround** | In Open Court, dribble to a spot, pull up for a jumper or drive to the rim for a layup or dunk. The ball comes back to you after each attempt. Use the mode selector for close jumpers, elbows, wing threes or a rim-finishing station. Each session tracks makes and attempts. [Play Open Court](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround&spot=open) |
| **Daily comeback** | Start the fourth down 77–74 with 45 seconds left. Everyone playing that UTC date gets the same teams and starting seed. Your best margin is saved separately for each difficulty on this device. Choose **Challenge a friend** after the buzzer. Their link opens at the same difficulty, displays your score before tipoff, compares the two margins afterward, and lets them send back their own result. |
| **Quick game** | Play solo against the CPU or head-to-head against a friend on a second device. **Matchup settings** selects the clubs, quarter length and difficulty. Tied games go to overtime. |
| **Franchise** | In **Season**, play or resume the next fixture and see all five opponents. In **Roster**, swap starters and train individual players. **League** shows standings, the playoff bracket and past seasons. The top four play for the title. A fixture in progress keeps its original difficulty when resumed. |

Open **Settings → Restart franchise** or **Settings → Restart player career** inside the career you want to replace. Select a replacement club or create a new guard, then confirm the named save. Cancel or back out to keep your progress. Each mode has its own slot and the Signature book stays with the device.

The arcade rules include a 24-second shot clock, directional passing, drives, contests, blocks and rebounds. Inbounds are automatic.

### Play a friend

1. Open **Quick game → Play a friend → Host a game** and share the invite privately. Keep the original tab open.
2. The other player opens the invite, taps **Create reply**, and sends the reply code back.
3. The host pastes the code and taps **Connect & play**. The host sets the difficulty for both sides. Each player sees their own club in blue and controls it on offense and defense. Opening a timeout pauses the game for both players. Leaving ends the exhibition.

The invite expires after five minutes. Both browsers connect directly using a WebRTC data channel. A STUN server helps discover routes. Some school, work or carrier networks need a relay, which this release does not provide. If a connection fails, try the same Wi-Fi or another network and create a fresh invite. The host runs the simulation and sends the other player the court, clock, events and box score.

## Phone and keyboard

Play upright on a phone. On desktop the court expands to fill the available play area. On touchscreens the round movement stick shows your thumb’s direction. Shoot, Pass, Drive and Screen sit within reach of the other thumb. On defense the same positions become Contest, Switch and Steal. On desktop a clickable strip below the court shows each available action and its key. The release guide appears during the draw and the clock keeps running in matches. **Pause → Settings** changes the shooting hand on phones. In Shootaround it also changes difficulty during the session. A compact landscape layout keeps full draw travel within reach. Jersey-number indicators mark offscreen teammates in portrait.

| Desktop | Action |
| --- | --- |
| Mouse / pen | Drag on the court to aim. At the rim, drag down for a layup or up for a dunk. With a mouse, you can also hold and release Shoot in the dock. |
| WASD / arrows | Move relative to the camera and aim passes |
| J | Pass or switch defender |
| K / Space | Hold to raise the marker, steer with left/right, then release in the band. At the rim K / Space starts a layup. Hold Shift as you start the shot for a dunk. Tap to contest on defense. |
| L / Shift | Drive or steal with L. Hold Shift to sprint. |
| Q | Call a high pick-and-roll |
| P / Esc | Pause |

Rimwake can be added to the home screen from a supporting browser. After the first online visit finishes caching the game, it can relaunch and play offline. A new release takes over after its old game tabs close. Existing seasons and saved possessions migrate on this device. Dated invitations keep their roster matchup and starting seed.

## Run and test

To play from a downloaded copy, keep the repository folder together and open `index.html` in a browser. **Daily comeback** starts today's fourth quarter from disk. Shared challenges link to the public game.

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
- A perspective Canvas renderer trails the offense, eases passes, holds the shooter and basket through flight, and makes a single cut when the attacking end changes. The mark, court texture and environment are generated locally. The arena draws in CSS coordinates at up to three physical pixels per axis, capped at three million pixels. Court lines are projected at the displayed resolution. Active play targets 60 Hz and the home preview targets 30 Hz. See [arena.js](src/arena.js) and [court.js](src/court.js).
- The league is a deterministic round robin followed by seeded playoffs. Club development changes ratings used on the court. See [franchise.js](src/franchise.js).
- The browser generates dated fixtures, result images and challenges. On supported devices the share button opens the native sheet, with clipboard and manual-link fallbacks. The service worker caches the scoped game shell and leaves other sites and projects alone. See [invite.js](src/invite.js) and [sw.js](sw.js).

The [league plan](LEAGUE.md) covers the clubs, chemistry rules, save migration and release checks. The [controls plan](CONTROLS.md) covers the pull-back shot design. The [product plan](GAME_PLAN.md) documents the new career, signature-play triggers, release checks and next playtest.

Court art, uniforms, product marks and synthesized court sounds are original to the game. Barlow Condensed is distributed under the [SIL Open Font License](fonts/OFL.txt).
