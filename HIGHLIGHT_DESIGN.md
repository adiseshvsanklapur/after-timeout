# Live highlights and deep shooting

## What broke down

The walkout had a dedicated camera. The live scoring path could animate a signature, put a phrase on screen and save it to the book, but it never cut to another angle. Someone could dunk repeatedly and reasonably conclude the game had no highlights. The shot sound mixed net noise with a short filtered noise burst. A rivalry had entrance flames, then sounded like any other game.

Jump shots shared a fixed-duration button meter. A touch player could stop moving their finger at a chosen pull depth. From the backcourt the timing target eventually stopped moving with distance. A repeatable input worked well beyond basketball range. The design goal is a difficult heave that a player can learn, with the same cue deciding both the preview and the basket.

## Design decisions and acceptance checks

| Player situation | Decision | How to challenge it |
| --- | --- | --- |
| An open layup or a normal shot at the arc | Preserve the familiar close finish and normal-range pull. Begin accelerating the jumper meter beyond normal shooting range. Use the shooter's attacking basket for both teams. | A close layup still responds to a downward swipe. Hold the same input at the arc, midfield and the far baseline. Measure both the time to the target and the time spent within it. |
| A jump shot from the backcourt | The clock drives the deep release on both touch and button. The drag still steers the shot. Timing and aim determine the outcome, and holding through the window produces a miss. | Try a parked finger, a quick tap, a full pull, an ordinary jumper's timing and a deliberately timed heave. The winning interval must be reachable at 60 simulation ticks per second. |
| The ball leaves the shooter's hand | Cut on a dunk, deep three, signature three or a late tying/go-ahead three. Use a low baseline lens on a dunk and a tracking sideline lens on long flight. Keep the release result unknown until the ball reaches the rim. | A missed deep three gets the flight camera too. An ordinary jumper leaves the possession readable. Both baskets and narrow portrait screens need the ball and rim in frame. |
| A rival makes a big play | Let the audience anticipate the attempt. Fire localized baseline jets and swell the crowd when the basket counts. Use the same real event for both effects. Keep rim contact and net sounds distinct. | A block or miss must never ignite the make effect. Compare a normal basket, an ordinary highlight and a rivalry highlight at the same master level. Test mute during a reaction. |
| The ball comes back into play | In solo play use a short slow-motion flight on the shooter's cut. Return on a miss, block, rebound, next possession or deliberate game input. Give a defending player a smaller view while keeping the live defense visible. | Try contesting during a highlight and collecting the immediate rebound. A final-horn dunk must still resolve exactly once and return to Results. |
| A friend is on the other side | The host owns every simulation tick. Both screens can show the play from their own perspective. The network clock, controls, possession and ranked scoring stay independent of the camera. | Play with two browsers. Check that the guest's basket is the correct one, both sides see one reaction and neither waits for the other's camera. |
| A player wants quiet or reduced motion | Give the highlight camera its own saved preference. Keep Sound and Player entrances independent. Reduced motion keeps normal play speed and a steady view. | Turn each setting off independently, reload and try a highlight. Pause or leave during a cut, then return to play without stale captions or sound. |

## Mode coverage

- **Quick Game and Play a Friend** use the same shot triggers. A meeting between a designated pair of Rimwake clubs gets the rivalry treatment in either home/away order.
- **Franchise and Player Career** use the actual fixture and scorer. Franchise respects its city rivalries. Player Career uses the club rivalry and supports a teammate or opponent making the play while the guard is off the ball.
- **The Run** uses the same live coverage. Crown Court gets the heightened atmosphere for the All-Court Five showdown.
- **Daily Comeback and Daily Five** carry their featured atmosphere onto the playing court. Daily Five grades the actual release and keeps its five-attempt structure.
- **Combine and Shootaround** give fixed-station threes and dunks camera coverage. Open Court uses the live-game triggers. The backcourt and rivalry dunk stations offer repeatable ways to practice timing and see the game presentation.

## Delivery sequence

1. Trace both controls through the preview, engine, replay recorder, multiplayer host and ranked verifier. Record the previous behavior before changing the grading contract.
2. Review balance, cinematography and sound separately. Integrate the three around the accepted release and outcome events. Use the existing court, clock and scorebook.
3. Wire every playing mode through the same presentation path. Keep the Home preview, Film Room navigation and looking at leaderboards outside that path.
4. Verify timings and deterministic makes/misses, repeat scoring events, blocked shots, final horn, old saves and ranked receipts. Inspect the actual camera composition on phones and desktops and check that audio is present in a rendered mix.
5. Rebuild the downloadable game and offline shell, then exercise the release on Cloudflare and GitHub Pages. Supply direct practice links so someone can test the result in one possession.

## 0.21.0 playtest results

| Question | Observation |
| --- | --- |
| Can someone reuse a wing shot from the opposite baseline? | On Medium, the wing station accepted 14 consecutive 60 Hz button frames. At the 78 ft heave station it accepted frames 14–16 after the gather. Using actual keyboard and touchscreen input, a 240 ms centered release scored and the same aim at 544 ms missed. |
| Does difficulty follow the basketball court? | A normal jumper has a 780 ms sweep, the center stripe has a 380 ms sweep, and a far-baseline jumper has a roughly 300 ms sweep. Ratings, pressure and difficulty affect the release window. A normal-range drag still follows the finger. The timed part starts as a deep drag crosses its arming threshold. |
| Can players recognize the cut during play? | On 320 px and 390 px portrait courts and a wide desktop court, the lens changed on release. Checking the narrow-phone frames led to turning the rim camera toward the dunker’s face, bringing both flame jets into frame and moving the scoring call above the backboard. The sideline lens keeps the ball and basket in frame on both ends. |
| Is the difference audible? | In a Chromium Web Audio render, ordinary baskets averaged −24.6 dBFS, highlight makes −21.4 dBFS and featured highlights −17.5 dBFS over the measured reactions. Rim and horn remained audible. Mute and pause interrupted lingering crowd sound. These are mix measurements. Perceived loudness depends on the device and its volume. |
| Can the other player keep defending? | Two connected browsers took shots in both directions. A 46 ft host shot and an 85 ft guest shot each produced a full sideline view for the shooter and a live inset for the defender. Switching defenders still worked, and both clocks matched through a timeout and resume. |
| Do standings survive the rules change? | Daily Comeback, Player Career and Franchise each produced exactly one verified result against the private server. New games record v10 rules. Previously issued v9 tickets and existing saves keep their original rules through the recorded portion of the match. |

The automated suite covers all nine game types, ordinary attempts, qualifying makes and misses, mirrored baskets, player lock, defensive input, audio interruption, old saves and ranked replays. The separate live-game checks exercise the actual input controls and rendered court. The direct Shootaround links in the README give players the same two stations.

A returning browser still displayed the previous “Rim finishes” station after both hosts deployed the new files. The online play link now loads a matching screen and game script outside that earlier offline cache. It can also request the update for the next installed launch. An updated worker opens the same link from its saved game shell when offline.

## 0.22.0 shooting playtest

In 0.21.0 the same 251 ms release could score from 62, 78, 81 and 88 ft. A thumb parked at a useful depth for 1.5 seconds could also score from 33 ft. The revised meter blends from thumb travel to timing between 8 and 9 metres, then accelerates all the way to the far corner. A deep drag starts the clock when the downward motion crosses its arming threshold. The player can steer throughout the gather.

These scoring intervals come from releasing the actual controls with centered aim on Medium. The shooter had a 78 shooting rating and an open look. Times start when the key goes down or the touch draw arms.

| Distance from the basket | 0.22.0 release interval |
| --- | --- |
| 26 ft wing | 406–646 ms on the button. Touch controls the ball’s height directly. |
| 33 ft | 302–363 ms |
| 41 ft, center stripe | 189–227 ms |
| 62 ft | 137–166 ms |
| 78 ft, heave station | 102–126 ms |
| 88 ft, far corner | 82–102 ms |

Touch and keyboard produced the same results at every listed station from 33 ft out. The 78 ft shot missed at the previous 240 ms timing. Holding a drag for 1.5 seconds missed at all 89 tested thumb depths at each sampled distance beyond 8 metres. Across difficulty, ratings, defensive pressure and the Game Winner perk, all 360 checks at and around the release boundaries agreed with the visible cue. The shortest valid interval measured 18 ms. A 60 Hz display can show it for one frame. A slower display can pass over it between frames.
