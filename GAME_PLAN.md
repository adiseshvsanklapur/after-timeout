# Rimwake · Earlier product and release plans

The [current rebuild plan](REBUILD.md) and [product study](PRODUCT_STRATEGY.md) cover the tournament edition.

## Mobile graphics and usability audit · v0.14

The review followed a new player from the title screen to a finished game, then returned with saved Franchise and Player Career progress. Separate reviewers played offense and defense, inspected touch rendering, and exercised the pause and exit paths in each mode.

| Surface | Finding | Released change |
| --- | --- | --- |
| Live court and home preview | A coarse pointer selected a 1× framebuffer, fewer floor strips and a 30 Hz draw target on every phone. Linework and name labels lost definition, even on a 3× screen. | Draw at the device’s pixel density up to 3× and three million pixels. Project the court lines at that resolution and share one higher-resolution wood texture between both ends. Active play targets 60 Hz. The home preview keeps its lower cadence. |
| Touch movement and actions | The small stick gave little directional feedback. Rectangular actions and a shot target that moved on defense made players look down when possession changed. | Use a round stick with visible thumb travel, a larger round shooting button, and fixed action positions. Shoot becomes Contest, Pass becomes Switch, and Drive becomes Steal. The opposite-handed layout mirrors the pad. Fixed drills show the shooting control they use. |
| Desktop and narrow windows | A second set of instructions occupied the side of the court alongside touch controls. Dragging down from the bottom of the window left little travel. | Place clickable, labeled shortcuts beneath the court. Hold and release Shoot in the dock, use K or Space, or drag directly on the court. Help follows the input layout. |
| On-court feedback | During testing, the opening hint covered Screen on a phone. Moving it up then obscured the backboard on a short phone. | Position the feedback around both the basket and the thumb controls. Check long instructions, live shot feedback, possession changes and both shooting hands. |
| Timeout and exits | Settings, the book and leaving competed in one row. Chemistry sat apart from the score. Save & Leave gave little indication of where the player would go. | Lead with score, clock and Resume. Match stats contains both teams’ numbers and chemistry. Settings is a separate row. Exits name their destination or the session at stake. A saved franchise returns to its office. A failed save offers the choice to keep playing. |
| Quick game and friend play | Saving a matchup gave no visible confirmation of which teams would take the floor. | Show the exact clubs and CPU difficulty on Play solo. Hosting and joining remain a distinct choice. A friend timeout pauses both courts, including while browsing settings. |
| Career and collections | Playing-style descriptions were squeezed into three columns on narrow phones. The book repeated “Undiscovered” six times with all hints open. | Give each playing style a full-width choice on phones. Put the named moves and their discovery states in Challenges and Player Career. Open one move to see its guide. |
| Daily Five and worldwide XP | The course map was a fixed-size bitmap. Personal progression could push global standings out of view. | Use a scalable court diagram with numbered spots before play and make/miss symbols on results. Rankings opens first. Progress has its own keyboard-navigable tab with milestones and the player name. |
| Final score | Two large scores were separated from their team names. Home, replay, sharing and saving competed for attention. | Pair each total with its club, label the player’s side and lead with the mode’s next action. Keep Home in navigation and show the detailed box score on demand. Both closing-quarter modes identify the period covered by their player stats. |

### Playtest evidence

- At 390 × 844 and device pixel ratio 3, the live canvas measured 1170 × 2532. The previous release drew 390 × 844. At 320 × 568 and ratio 2, the revised canvas measured 640 × 1136. The 390-pixel Chromium touch emulation measured a median interval of about 16.6 ms between draws.
- At 320 pixels wide the stick measured 98 pixels across, Shoot measured 68, and the other action targets measured 46–52. The review exercised simultaneous movement and actions, both swipe directions at the rim, mouse hold/release, keyboard defense, and mirrored controls. Portrait, short landscape, and desktop layouts were checked.
- Native macOS WebKit completed the menu-to-final-score walkthrough at 320 × 568, 390 × 844, and 1280 × 800. A separate local ranked round posted XP, showed the player in the standings, and saved a name change. The live head-to-head test verified both peers paused, resumed and exited together.
- All 178 automated tests passed. A fresh service-worker install reopened Open Court and paused and resumed gameplay while the test server refused every static asset request.
- The release checks included an existing franchise checkpoint, a simulated storage failure, a partly completed combine and a returning drafted guard. Real iPhone and Android sustained frame rate, touch latency and thermal behavior still need hands-on measurement.

## Worldwide XP and player progression

Home leads with the Rimwake mark, the live court and one featured play action. Leaderboard and Settings sit above the court. A player can start immediately under an automatic name. Player Career’s Progress tab shows Shooting, Finishing, Speed and Defense as current ratings out of that guard’s attainable potential.

Today’s Daily Five earns 10 XP for finishing and 2 XP per make, including on repeat runs. The world leaderboard ranks server-graded rounds and shows ties and each player’s own place. Offline rounds and completed matches advance personal milestones on the device. Game Winner at 50 XP and Catch & Shoot at 150 XP widen the visible release band in specific Player Career situations. Rim Echo at 500 XP adds a dunk celebration, and Afterglow at 1,000 XP gives made threes an effect that changes color every further 1,000 XP.

In a two-browser playtest against one SQLite database, players tied at 10 XP, then a replay put one ahead at 20. Retrying after a lost response preserved the correct total. The GitHub Pages game uses the public Rimwake Worker for worldwide standings. [Deployment guide](backend/README.md)

## Earlier releases

The sections below record the designs and playtests from previous versions.

## Daily Five, friend standings and player cards

The design review considered three ways to compete. A public ladder gives strangers an opponent, but this deployment serves static files and has no shared identity or score service. Live head-to-head already offers a competitive match when both friends are available. A weekly table built from Daily Comeback margins rewards participation across many days and makes it hard for someone joining late to catch up. **Daily Five** gives a group a fresh common course in one short session. A result link carries all five release inputs, so the recipient can recompute the score.

| Work | Player experience | Release check |
| --- | --- | --- |
| Home menu | Show **Continue Franchise** for a saved club. The subtitle names the club and its regular-season record, using the same standings as the front office. Feature Daily Five and give the locker a direct entry. | Check a new club, a season with results, a restart and another tab’s save. |
| Course | Rotate a seeded course at midnight UTC. Give everyone the same guard, five stations and Medium release window. Use the game's existing gestures and one release per station. | Play all five with real controls, including a miss and a rim finish. Interrupt a run and resume it in the same tab. |
| Standings | Keep each profile’s strongest round by makes, then by precision out of 500. Joint scores share a rank. Compare the latest run with the best. | Replay a worse round. Check ties, exact fractional inputs and the grade reported by the playing court. |
| Friend exchange | Let players share an empty invite or up to eight scored cards. The link carries the date, rules version, public card details and the five releases. The receiver regrades each run. | Two independent browsers exchange and return a board. Test repeated links, stale results, malformed data and attempts to import the local profile’s score. |
| Profile and progression | Use one device profile across careers. Award 20 XP for today's Daily Five and 10 XP for the first played finish in each other match mode per UTC day. Let players preview and equip original card finishes at 0, 20, 60 and 120 XP. | Check first unlock, equip, callsign editing, interrupted games, imports, two tabs, device storage fallback and career restarts. |
| Distribution | Ship the same game on Pages, offline and in the downloaded folder. Keep share links playable across devices. | Run the automated suite, play two-browser and offline sessions, then check the live game and worker fingerprint. |

### Release evidence

- In separate Chrome profiles at phone widths of 320 and 390 pixels, one player scored 5/5 for 434 precision, earned Orbit and shared the card. Their friend returned 3/5 for 248. A 0/5 rematch showed the new round while preserving the original best. Reopening the old links kept both bests and granted no extra XP.
- A Franchise fixture played through the horn updated the same regular-season record in the office and the home menu. Abandoning a daily comeback awarded zero XP. A completed comeback earned 10 XP, and its same-day rematch awarded zero.
- An independent review found a partial round could be lost when switching dates and an award could fall on the wrong day during the final shot animation. Unfinished rounds now save by date, and the accepted fifth stroke records the result and its XP immediately. Chrome checks covered resuming after refreshing, a fifth release before midnight, and a completed archived course.
- The installed offline release and the downloaded folder both ran the full course, posted the result, unlocked Orbit and restored the equipped card after reloading.

The first retention question is whether a pair that exchanges a board comes back for another day's course. An opt-in playtest can count returned links and repeat days per pair.

## Skill shooting and career menus

| Priority | Game design | Acceptance test |
| --- | --- | --- |
| 1. Trust the release | The line on the court shows aim. A marker on a visible band shows release strength. Touch controls use the distance of the actual stroke, so a player can hold a good position and lift. Keyboard controls move the marker while the key is held. The same function drives the preview and the outcome. | Repeat an open centered layup, jumper and dunk across different match seeds. The same court state and release must give the same result. Move the thumb outside the band, aim wide, and challenge a release with a defender. Check the explanation for each outcome. |
| 2. Choose the finish | At the rim, down selects a layup and up selects a dunk. The first deliberate motion locks the finish. A layup gets the widest release window. Quick strokes, returning to cancel, shooting near a screen edge, and driving into the paint must work on phones. | Make both finishes from the same spot, alternate hands, change difficulty, retry after a miss, and produce a signature dunk with the same visible meter. Check mouse, keyboard, touch and guest controls. |
| 3. Make difficulty readable | Easy, Medium and Hard change the width of the scoring window. Longer shots and a defender closing in should have consequences the player can see before release. The feedback after a miss should identify the input to change. | Compare the same aim and strength on the three settings. Check very short taps, full extension, a last-frame correction and a contested release. Verify solo practice, career and competitive play use the same rules. |
| 4. Bring the arena into the menus | Keep the existing home layout. Use sky blue on midnight navy for the active selection, jersey trim, control ring and release band. Keep the ball and hoop orange. Club select leads into a matchup with a single play or resume action. Player Career has distinct play, progress and locker screens. | Inspect at 320 and 390 pixels wide and on desktop. Start and resume a fixture, train a starter, create a guard, finish a combine, see the draft pick and take the next appearance. |
| 5. Let players start over | Offer separate restarts for Franchise and Player Career. Stage the replacement before asking for confirmation. Name the existing save in that confirmation. Recheck the save before the replacement is committed. | Cancel at creation and confirmation, refresh, then confirm. The chosen mode starts fresh. The other career and the Signature book retain their progress. An older tab cannot overwrite the new save. |
| 6. Ship the same game everywhere | Migrate unfinished franchise games at their saved tick. Give the guest the same gesture and grade as the host. Update the downloadable and offline versions alongside the hosted game. | Replay a historical checkpoint, connect two browsers, complete actual touch finishes, reopen the installed game offline, and verify the public release. |

The design review identified three ways this could feel unfair even with deterministic scoring. The displayed band must use the final finger sample, a defender's block must be visible, and the release strength needed for each collectible dunk must be reachable. Those cases belong in the release checks alongside ordinary makes.

### Release playtests

- On Medium, a centered open layup, three and dunk each went in on 100 of 100 seeds. The same short release missed on all 100 seeds for each shot. A defender jumping into range blocked all 100 matched attempts of each type.
- An independent review checked 450 fractional pull strengths and angles near the scoring boundary. The live preview, Franchise simulation and saved replay agreed. A later defensive jump immediately named the blocker in the shooter's feedback.
- Chrome at 320 × 568 and 390 × 844 registered both finishes from the same spot, a short dunk, a sideways layup and a wing three corrected mid-drag. Desktop checks used keyboard, mouse and two button-only activations. Two connected browsers agreed on a guest layup and tomahawk.
- A partially completed combine survived a cancelled restart. Nine attempts reached the draft and the player's locker. A confirmed Franchise restart cleared its unfinished fixture and preserved the player save. A stale confirmation in a second tab could not replace the newer save.

## Version 0.8 · Aim, draft and signature plays

### Build order and acceptance criteria

| Step | Player experience | Release check |
| --- | --- | --- |
| 1. Aim the jumper | Pull the grip back. Slide sideways to move a crosshair over the fixed orange rim. Shots from a wing need an inward correction. Learn the direction from the dotted flight path and the result of the release. | Hold one stroke, move from wide to centered, and release. Test the last finger position, the other attacking end, a keyboard nudge, a touchscreen near its edge, and a peer with a delayed snapshot. Compare makes at the center, edge and outside the rim on matching seeds. |
| 2. Play the combine | Name a guard and choose a shooter, slasher or two-way build. Take three elbow jumpers, three wing threes and three rim finishes. The two wings alternate. Nine resolved attempts produce a draft pick and a club offer. | Reload between reps, miss every shot, and make every shot. Both extremes must reach draft night. Duplicate results cannot advance the next rep. |
| 3. Earn minutes | Sign the offer and play the final 45 seconds of a game as the same player on offense and defense. A teammate runs the offense when they receive the ball. Call for the pass or cut into space. | Play through a pass, a return catch, a defensive possession and the horn. Credit the prospect’s own box score, award a rotating objective, and carry the new rank and ratings into the next appearance. |
| 4. Discover signature plays | Make opportunities for a special finish. An immediate catch at the rim opens a 360. Chaining a catch, a Drive and a full diagonal swipe opens a 360 Eastbay. A clean catch-and-shoot three can turn into a look-away. The signature book reveals hints and records made plays. | Inspect the hand transfer and rotation on a small court. A signature attempt can miss or be blocked. No celebration gives away the result before the bucket. A clutch scoring pose survives the final horn. |
| 5. Keep each visit meaningful | Show the next opponent, the specific goal, progress toward promotion and four wearable nameplates. Completing a rank raises actual player ratings. A collected signature remains discoverable across modes, and a missed combine reward has an in-season route. | Reopen the game after a draft and after a promotion. Check a second tab and unavailable storage. Exercise live two-player, the downloadable build and the cached web app. |

### What to learn from players next

The first-session question is whether someone who misses from the wing can correct the next shot without a spoken explanation. Watch a first-time player take three attempts and explain the miss in their own words. Then watch whether they finish the ninth combine rep, understand their draft pick, and voluntarily play the next appearance. A one-week opt-in follow-up can distinguish returning to improve a rank, chase a signature, or beat a friend. These are playtest questions. No retention lift or player count has been measured.

Three candidates for a later release depend on what people choose to replay:

- **Rematch a highlight.** Save the seed and controls from a signature possession, then let a friend try the same catch and finish. Prioritize this if testers already try to show someone their move.
- **Scout rematch.** Bring back the guard drafted immediately before your player as a recurring opponent with a readable tendency. Prioritize this if players remember their draft position but the next match feels interchangeable.
- **Call the glass.** Hide a bank-shot challenge at one marked practice angle. The ball would have to strike a chosen spot on the backboard before scoring. Build a physical bank trajectory and visible rebound before adding it to the collection.

## Earlier release plans

Version 0.4 introduced the Rimwake House League and team chemistry. Its design and verification are in the [league revamp plan](LEAGUE.md). Version 0.3 introduced the [portrait controls](CONTROLS.md). The plan below records the original brand and camera release.

## Product decision

Rimwake is a phone-first five-on-five basketball game. The name pairs the rim with the trace left by a ball going through the net. The first invitation is a game situation a basketball fan can read in one glance: down three, 45 seconds left, ball in hand. A deeper franchise is available to someone who wants to stay. Launch on the existing web address so a friend with an older link can still play and a returning player keeps their season.

## Review before implementation

Three independent design reviews graded the first release against the new brief. These are expert judgments from the source and interface, not measured player outcomes.

| Reviewer | Starting assessment | Design change to earn a higher grade | Acceptance check |
| --- | --- | --- | --- |
| Gameplay and camera | 2/5 for the requested point of view. The fixed sideline shot shows both teams, but moving up sends the player toward the far sideline. | Trail the offense from behind with the attacked hoop ahead. Ease through passes and hold composition during a shot. Make one directional cut on a turnover. Apply the same court orientation to the stick and pass aim. | At the tip, wing, corner and rim, see the carrier and target basket. Up advances the attack on both ends. A phone tester can tell a gather, release and landing apart. |
| Brand and hierarchy | 4/10. The center monogram, boards, paint and golden controls make the venue look like one club's property. | Use one neutral Rimwake floor, graphite, pale maple, mint interaction cues and an orange ball. Give the daily scenario the primary action, with full games and franchise one step away. | Different teams get the same venue. Court, app icon, landing screen, result and invitation read as one game. Score and ball stay visible at phone size. |
| Mobile and adoption | B for working multi-touch, D for portrait framing, C for first session and date-only invitations, D for install/offline support. | Use a full-height play surface, two thumb zones, an installable shell, and a result link that gives a friend the same scenario and a margin to beat. | Complete a touch shot in portrait and landscape, resume after interruption, relaunch offline after a first visit, and play a shared challenge through its comparison screen. |

## Release scope and build order

1. **Court and camera.** Replace the sideline default with a pursuit camera. Frame the dribbler in the lower part of the screen, look toward the attacked rim, limit lateral drift, and preserve the pass lane. Keep an aerial option for players who want more space. Draw a single venue for every fixture. Put team colors on the athletes and scoreboard.
2. **Shooting.** Keep the hold-and-release input. Show the knees load and the ball gather, then extend the shooting arm toward the basket and land. Give close finishes and blocks distinct silhouettes. Let timing, distance, defensive pressure and ratings continue to determine the result. Preserve existing recorded career inputs as world coordinates.
3. **Mobile shell.** Use one primary entry, the playable daily. Put quick play and franchise within one tap. Keep visible touch targets clear of the scoreboard and safe areas. Only show the release meter during a shot. Scale drawing to the viewport and cap pixel density on touch devices. Respect reduced motion for attract mode and camera movement.
4. **Friend challenge.** After the buzzer, offer “Challenge a friend.” Carry the UTC fixture date and the sender’s score in a link, show the target before tipoff, compare margins afterward, and let the recipient send back their own result. Date-only links continue to open. Personal scores are friendly challenges and can be edited in a URL, so they cannot establish ranked records.
5. **Install and return.** Package the static game with a scoped manifest, home-screen icons and an offline game shell. Keep the first visit free of install prompts. Keep existing saves on the same origin. Test airplane-mode relaunch after the cache is ready and test the update path while a game is active.
6. **Ship and verify.** Test camera geometry, control direction, replay determinism, result-link parsing, cache scope, phone layouts, scorecards, career save/resume and the public release. Refresh the repository’s gameplay recording and sharing artwork from the new build.

## How to find the first players

| Stage | Player behavior to look for | Small test and decision |
| --- | --- | --- |
| First possession | Understand the direction, pass once and release a shot without asking how. | Give the live link to six basketball fans and six occasional mobile players. Observe their first minute. If fewer than nine of twelve can pass and shoot unaided, change framing and controls before adding modes. |
| First rivalry | A friend opens the link, recognizes the score to beat, finishes and sends a result back. | Pair six friends, let one member of each pair discover sharing in the result screen, and count opens, starts, finishes and replies separately. Three self-sustaining exchanges would justify a second cohort. |
| Second visit | A player voluntarily comes back on a new day or starts a franchise after trying the daily. | Run a one-week trial with a campus basketball group or intramural team that opts in. A captain can share one link in an existing group chat. Record returners over eligible players and ask why they returned. Test a weekly rivalry only if people already trade results. |
| Wider discovery | People who see a real play follow through to a match. | Pair a short, actual mobile possession with its playable link. Compare completed challenges from an opt-in clip pilot against a plain link. Keep the better entry. An install prompt can wait until a player has chosen to come back. |

These are proposed experiments. The release adds no account wall or background analytics. Start with participant-reported counts and consented observation. A future opt-in study can record coarse funnel counts. The number of copied URLs alone does not measure adoption.

## Priorities after this release

- **First playtest and device pass, 2–4 focused days.** Test one older Android handset and one iPhone in portrait and landscape. Measure frame intervals, touch-to-shot latency, safe areas, cold load, interruption and temperature over multiple matches. Target at least 30 FPS on the older phone and 60 on a recent device. Publish the devices and observations before making a performance claim.
- **Basketball depth, 1–2 weeks.** Add two inbound choices to complement the live high screen, a back cut and a flare. Use one existing input, show the passing window in the court action, and write fixtures for a good read and a defended pass. Add one practice possession if first-session observations show where players get stuck.
- **Franchise identity, 1–2 weeks.** Offer two contrasting offseason prospects for one roster spot. A stretch big and a rim protector should change which five the player starts. Check a two-season save migration and whether a player can explain their choice after a game.
- **Replay sharing, 1–2 weeks.** Package a bounded starting state, engine version and short input tape. Let a friend watch a possession before taking it over. Verify the same final clock and score across browsers. Explore a small private rivalry table only after groups already exchange scores frequently.
- **Native beta, conditional.** Use web playtest results to choose the first mobile platform. Profile real devices, audit save migration, native sharing, lifecycle, battery and assets. Budget for original animation or GPU rendering when it improves the measured on-court experience. A closed beta is the next distribution milestone after repeated play and reliable device performance.

Effort estimates assume one experienced developer on the existing game and exclude external review. Static hosting remains sufficient for the current loops. A verified public ladder or live multiplayer would require server-side validation and ongoing operations.

## Review of the implemented build

| Review | Grade after implementation | Evidence and remaining question |
| --- | --- | --- |
| Gameplay and camera | 4.5/5 | Geometry tests exercise 192 compositions across viewport size, camera height, court position and direction. Chrome playthroughs showed the hoop, ball and shoes together in 390×844 portrait, 844×390 landscape and 1280×800 desktop. A release near a defender is the next interaction to watch on hardware. |
| Brand and hierarchy | 8/10 | One comeback button, one venue across all matchups, a shared court and app mark, and a live-game recording carry the identity into play. The reviewer flagged overlapping athletes around a contested gather. |
| Mobile and adoption | Portrait B+, invitations A−, offline A | At 390×844 the thumb controls clear the ball handler. A dated 83–81 invitation was played to a 74–79 final and returned with the new target. A phone-sized Chrome session relaunched offline, and a two-release test kept an active client on its original shell until it closed. Weak-side teammate numbers help in portrait. A physical-device playtest is still needed to judge thumb feel, discoverability and sustained performance. |

These grades cover the implemented experience and the observed browser tests. Organic sharing, repeat play and retention still need the player cohorts described above.
