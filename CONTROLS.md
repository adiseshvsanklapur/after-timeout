# Rimwake · Shooting and portrait controls

## Playing on a phone or computer

On a phone, move with the round stick and push to its edge to sprint. The other thumb works the Shoot, Pass and Screen buttons. On defense, Contest, Switch and Steal appear. Stand in a passing lane for a chance to intercept the ball. Tap Steal as the pass approaches to reach farther. Choose a shooting hand in Pause → Settings to mirror the controls.

On a computer the court controls show their keyboard shortcuts. Hold Shoot, K or Space to gather. Release as the ball rises into the box just above the rim. The button gives one release window per gather. Holding past full extension loses the lift. You can also drag directly on the court with a mouse or pen.

## Backboard shooting

| Position | Touch or mouse drag | Keyboard |
| --- | --- | --- |
| Jumper | Pull straight down to raise the ball toward the box. The stroke starts facing the rim from either wing. Slide sideways to steer in the same direction. Ease back for a shorter shot. | Hold K or Space to raise the ball. After planting, press left/right to steer. Release inside the box. |
| Layup | Pull down near the rim. A short straight stroke lifts the ball into a generous box. | Hold K or Space for a layup. |
| Dunk | Swipe up near the rim. A full straight swipe can trigger a tomahawk. A diagonal can trigger a reverse. | Hold Shift as you start K or Space. Keep holding the shot key for more extension. |
| Cancel | Return to the starting point and lift. | Pause cancels a held shot. |
| Button-only | Activate Shoot once to gather. Activate it again to release. | The Shoot button also accepts standard Space or Enter activations. |

The ball on the backboard measures the actual release. Lift when its center is inside the corners and **Release** appears. Difficulty, range, ratings, and defensive pressure change the target. A live jumping defender can block a shot. An open, accurate release scores on every seed. A long hold in a match exposes the ball to a turnover.

The Daily Five grades how close a made jumper or layup was to the center of its box. Dunk precision rewards full extension. Previously saved Franchise games replay their recorded strokes with the original rules. [Practice layups and dunks](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround&spot=dunk).

<details>
<summary>Earlier controls and tuning, versions 0.6–0.8 and prior prototypes</summary>

## Earlier steerable shooting, version 0.8

Pull down to gather. Slide your thumb right to send the projected shot left. Slide left to send it right. The dotted arc ends in a crosshair at hoop height. Its position changes throughout the drag. Center the mint diamond over the orange rim and lift. Slide your thumb back to its starting point to cancel. Shot depth is assisted so you can concentrate on direction. On a keyboard, hold K or Space and use left/right to steer the crosshair directly.

At the rim, an upward swipe switches to a dunk. A full straight finish immediately after a catch can produce a spin. Catch at the rim, tap Drive, and fully extend a diagonal swipe to attempt a 360 Eastbay. Special finishes share ordinary dunk scoring and block rules. Check the signature book in Player career or during a timeout for more clues.

| Open jumper sample | Center | Rim edge | Wide |
| --- | ---: | ---: | ---: |
| Easy | 442 / 500 | 233 / 500 | 0 / 500 |
| Medium | 373 / 500 | 191 / 500 | 0 / 500 |
| Hard | 248 / 500 | 118 / 500 | 0 / 500 |

Each column uses the same seeds within its difficulty. The changed input is the release line. Defenders, ratings, range, overholds and fresh-catch chemistry can affect live attempts. Existing franchise tapes replay their original shooting rules through the last saved tick.

## Earlier one-motion shooting, version 0.7

| Area | Design and checks |
| --- | --- |
| Jumpers | Pull down and lift. Shot depth adjusts to court position. Test a release contained in one tick, a short flick, a full stroke, an ordinary hold, an off-axis pull, and a canceled shot. |
| Finishes | Swipe up at the rim. A straight stroke gives a two-hand dunk, full straight extension gives a tomahawk, and a diagonal gives a reverse. Exercise all three with a short gather and with a defender present. |
| Difficulty | Target 90% / 75% / 50% for a normal open play on Easy / Medium / Hard. Measure makes across independent seeds for jumpers and dunks, both input methods and multiple players. Keep contest, range, ratings and chemistry meaningful. |
| Dribble audio | The simulation timestamps floor contact. The local and remote renderers use that contact for the lowest visible frame and the enabled audio cue. Check different frame rates, movement speeds, gathers, pauses and repeated network snapshots. |
| Game menu and Franchise | Offer four playable modes and a difficulty picker. Lead the season with the next opponent, Play or Resume, then schedule, roster and league. Check narrow phones, keyboard, direct links, saved fixtures, score challenges and offline launch. |

In a seeded open-court check with actual club starters, 650 attempts per input, finish and difficulty produced the following results. Both attacking ends were represented. Keyboard and touch matched on paired seeds.

| Difficulty | Open jumper | Open dunk |
| --- | ---: | ---: |
| Easy | 89.4% | 89.8% |
| Medium | 75.1% | 75.7% |
| Hard | 51.5% | 51.7% |

A separate check followed the shortest accepted straight swipe through the scoring result for 1,500 independent seeds per cell. For a 7.05 m three and a 1.37 m dunk, respectively, makes were 91.0% and 90.9% on Easy, 76.7% and 76.6% on Medium, and 49.8% and 49.6% on Hard. These are open-shot samples. A defender in position, a heave or a hurried wide swipe can all lower the odds.

## Earlier shooting design, version 0.6

| Work | Design and release check |
| --- | --- |
| Jump shot | Keep pull length and aim. Show one rise and a brief release band. Roll every three on the seeded simulation. Compare identical fixtures while varying only distance, timing, pressure or the athlete’s rating. Run the same attempts in practice and matches. |
| Dunk | Lock the shot type when the gather starts. At the rim switch the grip to an upward swipe. Give the two-hand, tomahawk and reverse different inputs, body poses and ball paths. Test a late release, a well-timed contest and a simultaneous release/contest from both ends. |
| Feedback | Show the release cue during the gather and a short scoring call after the official basket. Synthesize separate release, rim, swish, block and dunk sounds. Test muted play, first-gesture audio activation and overlapping sounds. |
| Delivery | Use the same rules for live and practice play. Check catch ownership through a pause or turnover, the guest’s release under network stalls, and replay of already-saved possessions. Play through the public web, local file and cached offline entries. |

**Balance sample.** At 7.05 metres, Nico Lin (78 shooting) made 672 of 1,200 open, well-timed threes across independent seeds. Rushing the same shot yielded 345 makes, and a late release yielded 445. From 9.9 metres, clean attempts yielded 510. Those counts describe this player and setup. Other ratings and defenders change the odds.

**Practice the finish.** A moderate straight upward swipe selects two hands. Full upward extension and a timely lift earn a tomahawk. A diagonal swipe and timely lift earn a reverse. The HUD keeps the reach target separate from the timing marker. [Play the dunk drill](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround&spot=dunk).

The sections below record the earlier portrait control design and its original release checks.

## What a possession should feel like

The left thumb takes the guard into space. The right thumb starts on the ball grip, draws back to the range of the shot, and releases toward the basket. Holding a completed draw keeps its power steady. In a match, a gather lasts about 1.6 to 2.1 seconds depending on defensive spacing. A “Release now” cue precedes a strip or turnover. Shootaround stays untimed. On the next trip the same guard can sell the drive, flick a pass to the wing or hit the rolling big.

The original phone controls borrowed a keyboard timing meter and mapped it to three buttons. This release makes touch the primary way to create a shot. Keep the daily comeback, franchise, offline play and shared score targets as the places to use that skill.

## Control decisions

| Situation | Input | In-game consequence |
| --- | --- | --- |
| Create a shot | Start on the shot grip and drag down. Longer range needs a longer draw. Moving the thumb slightly left sends the release right, and vice versa. Lift to shoot. | The athlete gathers. A short trail and endpoint show the current shot line. Draw length, lateral error, range, closing defense and the athlete’s ratings inform the outcome. An obviously short, long or wide shot travels in that direction. |
| Change your mind | Slide back to the starting point before lifting. A tap or an upward gesture on the offensive grip also leaves the ball in hand. | No field-goal attempt. A pass, loss of possession, pause, browser interruption or canceled pointer clears the pending draw. |
| Get a teammate the ball | Tap Pass for the existing situational pass. Flick from Pass toward a teammate for a directional pass independent of the movement stick. | Keep driving with the left thumb while sending the ball to a wing with the right. A neutral pass during the roll still finds the screener. |
| Attack space | Move with the stick, push to its outer edge to sprint, or use Drive for a short burst. Screen calls the existing high pick-and-roll once per quarter. | Speed, stamina, defensive position and the open passing lane still matter. |
| Defend | Switch the controlled player, tap Steal for a reach, or tap the grip to contest a shot. A reach and a jump are separate commitments with a recovery period. | The offense and defense labels change with possession. A shot being drawn before a turnover cannot become a contest or a shot for the new handler. |
| Play from a computer | Draw on the court with a mouse or pen to aim. On the current desktop layout, hold the dock’s Shoot button with a mouse or use K for a timed release. | A visitor can try the main mechanic in a desktop browser. Saved keyboard matches retain their input meaning. |

## Screen, feedback and reach

1. Give desktop play a centered, upright court. Use the phone's full height in portrait. Keep a compact layout for landscape and short windows, with a visible hoop and reachable gesture controls.
2. Set the grip far enough above the safe-area edge for a full draw. Scale travel in CSS pixels using the available space. Place the nearby Pass and Drive actions outside the downward drag path. Mirror thumb placement in the existing handedness setting, preserving the meaning of left/right aim.
3. Keep the defender, shooting hand and rim visible while drawing. Put a target notch on the grip, and draw one trajectory guide on the court. Reveal it only during a gather. Use shape and text alongside color, including concise feedback on a miss.
4. Use pointer capture for each thumb independently. Resolve the up event using its actual final position. Own each draw with the original ball handler and process its release once at the simulation tick boundary. Keep the frame cadence cap and stop rendering when paused.
5. Offer Shootaround from the home screen. Reuse the live shot code at three recognizable distances. Repeat the attempt quickly, see makes and attempts, and move between spots by choice. Keep practice separate from league records and friend results.

## Build sequence

- **Input and shot model.** Implement the draw, cancel, aim and release states; calibrated close, midrange and deep draws; pressure and ratings; directional flight on misses. The simulation consumes numbers independent of screen resolution, frame rate or dwell time.
- **Court and controls.** Connect the shared shot prediction to player pose, visual guide and thumb grip. Move desktop into the portrait composition, add flick passing, and test screen-relative input on both ends.
- **Practice and first possession.** Put a real ball in the user's hands as soon as they enter practice. Teach the draw on the first possession, then use short feedback from the actual attempt. Keep practice optional.
- **Persistence and release.** Extend checkpoint input history to carry analog draw and release. Continue decoding earlier world-space input tapes. Refresh the offline cache, real gameplay preview, README and public website together.

## Release checks

| Question | Check |
| --- | --- |
| Does it feel like pulling a shot? | A longer draw changes its flight, a left/right pull changes the line, and holding the same vector longer gives the same shooting quality. A dead-zone release produces no attempt. Check a layup, jumper and three. |
| Can two thumbs act independently? | Use native browser touch input to move and draw at once, release the shooting thumb first, and keep moving. Flick a pass across the movement direction. Test pause, canceled pointer, swapped thumb layout, rotation and change of possession. |
| Does the portrait layout survive real play? | Inspect the hoop, dribbler, trajectory, shot grip and release space in a narrow phone, landscape phone and normal desktop window. Aim toward each edge. Check that practice can be left without committing a result. |
| Can a returning player trust a save? | Resume an actual old career tape and an interrupted new analog-shot tape. Compare score, clock, ball state and next events; run full game and friend challenge regression checks. |
| Does the published game work? | Check GitHub Pages, load the live page in a fresh browser, take an actual drag shot, and reopen the installed shell offline. |

## Implementation and verification

Version 0.3 uses the same shot model in Shootaround, Quick game, Daily comeback and Franchise. Shootaround opens directly from the [practice link](https://adiseshvsanklapur.github.io/after-timeout/?mode=shootaround).

- At a 390 × 844 viewport in Chrome, a centered 32 px pull made the close shot, 45 px made the elbow jumper and 60 px made the wing three. A deliberately short wing attempt missed. Returning to the grip before lifting kept the session at three makes in four attempts. Those distances describe this viewport and grip size.
- Two simultaneous browser touch contacts moved the ball handler and drew a shot. A directional pass across the movement direction changed the receiver. Mirrored controls worked with the shooting grip on the left. Rotating to 844 × 390 mid-draw canceled the attempt and the next landscape shot registered once. A desktop visitor could shoot by dragging directly on the upright court.
- An older franchise resumed at its saved score, quarter and clock. A four-quarter game advanced the season. A completed daily challenge exported its dated scorecard and produced a reply link with the new score.
- The 56 automated checks for version 0.3 passed, including directional misses, shot ownership after a pass, releases between simulation ticks, distinct defensive actions, replay compatibility and offline shell integrity. The [league revamp](LEAGUE.md) documents the subsequent five-on-five changes.

## First physical-phone playtest

Physical-device comfort and first-time discovery still need a playtest. Give six first-time players the phone without explaining the gesture. Watch their first three attempts. Record whether they discover the downward draw, whether the hand hits a screen edge, whether they understand short versus wide, and whether they can hit the intended passing lane while moving. Try both hands and at least one smaller iPhone and one midrange Android. If fewer than five can shoot unaided, tune the grip position and onboarding before adding another gesture. Count how many voluntarily retry the comeback or send a score to a friend.

</details>
