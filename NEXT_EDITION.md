# Rimwake • Courtside edition

## Design brief

The title screen should answer “what can I play?” in one glance. Give a new player one featured game, one way to browse modes, and two utilities for standings and settings. A returning career player gets a direct route back to their save. Put detail where a player makes the corresponding decision. The scoreboard belongs on court, roster ratings belong on the player sheet, and highlights belong beside the game that produced them.

Keep the short fourth quarters of The Run, the shared Daily Five course, the rival invitation, and the long careers. These serve different players. A first visit should reach the court in one action. A second visit should offer either the same daily challenge as everyone else or an identifiable next fixture with stakes.

## Implementation sequence

1. **Read the court.** Retain one release target for finger, mouse and keyboard. A drag sets the aim and strength directly, while the Shoot button moves through the target on a timed gather. Shorten the button's clean interval modestly and let an overheld gather fall away. Keep early, clean and late outcomes readable across difficulty levels. Remove the offensive Drive shortcut. Movement and sprint already let the player create separation. Keep defensive Steal and label the keyboard controls at their point of use.
2. **Make the passing lane matter.** During flight, compare the ball's actual path with nearby defenders. Give each reachable defender one seeded opportunity on that pass, accounting for position and reach. An interception transfers control, awards a steal and a turnover, clears the assist chain, and starts the new shot clock. An unobstructed pass should travel cleanly. Test both sides, the half-court check, and old checkpoints.
3. **Reduce the title and menu systems.** Use ink, porcelain, neutral wood and a single ice-blue accent across the live interface, court, scorecards and app artwork. Give the court room in portrait. Group secondary modes, expose Settings and Standings directly, and put restart inside the corresponding career settings. Use a consistent chevron with reserved space on both sides in selects. Keep native keyboard, touch and screen-reader selection behavior.
4. **Give each fixture an identity.** Build a selectable league of 30 city teams with fictional athletes. Use San Francisco, Brooklyn, New York, and Los Angeles A/B. Open each new ten-game season with a designated rivalry. Qualify eight teams for a compact knockout postseason. Keep past records, training, lineup changes and interrupted fixtures playable as an old six-club season transitions into the city league. Daily challenges and historic receipts retain their original matchups.
5. **Let the player recognize their guard.** Pick skin tone, hair and facial hair with an immediate portrait preview. Offer the same editor for an existing prospect. Carry those choices from the locker room onto the drafted guard in drills and games. Preserve career statistics and rating potential when updating appearance.
6. **Build a broadcast language.** Stage a short walk-on for solo fixtures and a separate entrance for rivals. Use a side angle and brief slow motion for selected big releases. Ordinary play stays behind the handler. In Open Court, a signature release can earn a cut during free practice. Reserve effects for meaningful moments, give players a skip, respect reduced motion, and keep ranked drills and network opponents on their competitive clocks.
7. **Give players the film.** Record a bounded window of ball and athlete positions locally during a match. From Timeout or results, scrub the last few scoring and defensive plays on a numbered overhead court. Let the player follow a passing lane, defender or shooter in their own possession. On an interception, overlay the intended route and identify the defender who took it. Keep this feature inside the match, with no account, upload or home-screen panel.
8. **Reconnect worldwide standings.** Recognize both official hosts immediately. Honor custom endpoints, retain existing device identities and the original database, and retry discovery after connection returns. A public board read should survive a temporarily failing score upload. Show loading, offline, empty and ranked states explicitly. Use private local SQLite to test awards, duplicate submissions and retries.
9. **Release together.** Ship source modules, local-file bundle, offline manifest and current artwork together. Check phone portrait, small landscape and desktop; fresh and returning saves; active play, pause, resume and finish; ranked play; peer play; and offline installation. Read the public leaderboard from both deployed entry points. Keep all production score validation read-only.

## Review criteria

| Experience | Observable acceptance |
| --- | --- |
| First possession | One primary play action, one visible release target, immediate steering, no offensive Drive command. |
| Passing and shooting | A clear lane is safe, a covered lane can turn over, a defender gets the steal, and identical releases under identical conditions reproduce. |
| Exhibition | The viewer can skip a walk-on, a normal possession resumes its familiar camera, and reduced motion suppresses automatic cuts. |
| Franchise and player | All cities are reachable, Los Angeles clubs are distinguishable, rivalries appear in the actual schedule, and a returning player keeps ratings and appearance. |
| Film Room | User can select a recorded moment, follow the real ball, read the event and scrub with a finger or keyboard while the game is paused. |
| Standings | A first visit can see public names and XP, an offline visit offers recovery, and reconnecting recovers the board without reloading. |
| Distribution | Both live hosts serve the same revision, the install cache contains every runtime module, and current saves load through the normal game entry points. |

## What the playtests changed

- A cold browser could miss a tap on Settings while the court modules loaded. Both Settings and Game modes now have real links that open the intended screen on startup.
- The previous native difficulty select reserved 9 pixels of right padding. The new control reserves 34 pixels for its label and arrow, with 12 pixels between the arrow and the outer edge. This was checked at 320, 390, 844 and 1280 pixels.
- In 100 seeded examples of the same pass, a defender waiting directly in the lane intercepted 47. Timing a reach raised that to 67. Moving two metres away produced zero interceptions. These figures describe that controlled setup. Geometry and the defender's rating change the result in a match.
- Both published hosts returned the original live board in a normal browser. Blocking the configuration response on a fresh visit reproduced the disconnected screen on each. The revised client knows the official service, can recover from a stale endpoint, and preserves each service's device identity and score queue.
- A scrubber covering the entire floor made half-court plays difficult to read on a phone. Film Room now chooses its framing once per clip, keeps jersey numbers legible while scrubbing, and distinguishes the actual ball path from the intended passing lane.
