# Rimwake · The last 45 seconds

## The bet

Someone who has never seen Rimwake should be able to open a link, understand the stakes, and play with one tap. The pitch is short enough to say courtside. You’re down three with 45 seconds left. Your ball. Can you steal the win?

## What earns another round

| Reference | The behavior worth designing for | Rimwake decision |
| --- | --- | --- |
| [Krillion](https://www.theguardian.com/puzzles/2026/dec/08/you-cant-help-but-play-along-social-medias-favourite-rare-answer-game) | A familiar prompt with a clock invites spectators to play along. The unusual answer is the story. | Offer a second way to win the day’s bragging rights. Win with a different basketball constraint each day, such as getting three teammates to score. |
| [Wordle](https://techcrunch.com/2022/01/12/josh-wardle-interview-wordle/) | A shared daily problem gives friends common ground. A compact trace of the attempt is worth sharing. | Give everyone the same daily matchup, show the lead changing over time, and put the date, difficulty and result in a challenge a friend can actually open. |
| [Retro Bowl](https://apps.apple.com/us/app/retro-bowl/id1478902583) | Making a play and keeping a roster give the same athlete short and long stakes. | Put the player’s name, role and meaningful shooting history beside the action. Bring saved seasons and careers back to the title screen. |
| [PolyFootball](https://apps.apple.com/us/app/polyfootball/id6740756687) | Touch controls, replays and a multi-stage career make a spectacular play part of a larger story. | Reward the existing release skill with a distance ladder and keep real cuts, Film Room, the combine and franchise all reachable. |

These are design hypotheses. Actual return play, comprehension and sharing need observation with players.

## Critique and build order

1. **Opening seconds.** The current camera lands on ten small, gray figures, often facing away. A small wordmark floats above a campaign label. The daily link disappears in portrait. The framed profile and pill navigation resemble account settings. Replace the idle scrimmage with an original illustrated rooftop dunk, the ball, hoop and player forming a strong silhouette even at 320 px. Give the title a custom cut, give the play action one unmistakable color, and make sound, settings, profile and standings usable with a thumb. Keep the title legible at rest, with subtle depth and movement for players who want it.
2. **One decision.** Put the daily situation in the play control. Give the briefing, bonus objective, difficulty and standings their own routes. Make quick games, practice, the campaign and career saves easy to find. Give each mode one concise explanation and a recognizable mark. Keep direct links, keyboard focus, safe areas, the file launcher and interrupted saves working.
3. **An arcade hook.** Heat Check starts within comfortable range. A make sends you back to a tougher spot. A miss costs one of three chances. Reach the other baseline for a final pressure test. Put range, chances and progress on the court. Count only settled shots. Carry the exact shot order and personal high mark into a compact result with a one-press retry and a reproducible friend challenge. Use one fixed shooter and ruleset for comparison. Keep the competitive boards on verified match results.
4. **Court identity.** The flat key, repeated crowd dots, empty ceiling and pale floor cost the old game depth. Give the arena a layered grandstand, illuminated rails, spotlights, boundary trim, richer hardwood, rim hardware and glass. Use contact shadows, dimensional kits and stronger silhouettes. Check close dunks, far shots and walkouts from both ends. Reserve warm orange for the ball, fire and moments of focus against ink and periwinkle.
5. **A readable possession.** Compress the competing labels into a broadcast scoreboard. Distinguish possession, time pressure and the active player. Quiet secondary instructions while aiming. Give misses a specific correction, and let makes breathe. Replace the disconnected stats table with a game-side panel and a real shot map, also available at timeout. Preserve the recently tuned release curve, gestures and late input handling.
6. **A story after the horn.** Let the score swing and decisive basket explain the outcome. Give the daily game one optional team task and track a rolling week of earned stars. Give a player who lost a close game a reachable next goal. Keep a larger margin worth pursuing after a win. Keep the scorebook, replays, leaderboard, invite and replay within reach. Count a daily star once per real day even with unlimited retries.
7. **Consistency.** Carry the illustration, type, palette and action hierarchy through mode selection, settings, career, franchise, rankings and results. Keep a public player logo distinct from a career athlete. Use the new art in the installed game and social preview. Respect reduced motion and the sound switch.

## Release gates

- Start from a clean visit, a returning save, an invitation and an offline shell. Check the new primary action, every secondary route and Back. A visit to the title must never enter a ranked match by itself.
- Test a phone-size portrait court, a short screen, a wide desktop and keyboard input. Look for cut-off art, overlapping controls, illegible opponents, dead ends, duplicate feedback and unstable scores. Check the old full-court hold still goes long.
- Verify shot records, the three-miss limit, first and best scores, challenge ties, malformed links, replay, live goals, day rollover, old saves, peer matches and ranked verification. Check the full suite and the generated release. Compare the files served by both hosts to the build.
- For a real player study, watch a first-time player identify the task before tapping, finish unaided, describe their miss, then choose whether to retry or send a challenge. Follow up the next day. Record voluntary second attempts and successful challenge opens before expanding progression.

## The hard choices

| Temptation | What goes wrong | What shipped |
| --- | --- | --- |
| Put every feature on Home | A first-time player has to understand a campaign, a league, a draft and two scores before taking a shot. | One big daily play button, a range challenge, quick play and a mode list. A saved season earns its own shortcut. The matchup opens the daily details. |
| Use a moving scrimmage to prove this is a game | The idle camera shows a sequence the visitor has no stake in. On a phone the lettering competes with tiny moving figures. | Give the opening dunk its own silhouette. Save the expensive simulation and court texture for the first game. Bring the same rooftop into live play. |
| Keep making the meter harder | A hard release without feedback feels arbitrary. Mobile fingers can cover the one cue that matters. | Keep the distance curve. Reveal the miss direction and, where measurable, the timing error. Move the small-screen overlay out of the aiming lane. |
| Rank every new activity | A fixed six-shot drill has a ceiling. A shared link alone cannot prove a result. | Make Heat Check a friendly challenge. Put the two sequences on the same timeline, compare makes after equal attempts and reward a perfect run with a gold flame. Keep ranked results on their existing verification path. |
| Reward consecutive calendar days above all else | A single missed day can erase the value of a good week. | The last seven days roll forward one at a time. Each earned star stays visible for its own week. Extra attempts can improve a margin or complete a missed objective. |
| Add stronger characters for repeat play | In a competition about timing, a friend may reasonably blame a boosted shooter. | Everyone gets the same shooter and difficulty in Heat Check. Keep development and ability boosts in the athlete’s career. |
| Add a separate social feed | Empty feeds make small communities look smaller and add an account hurdle. | Put the exact matchup, target or shot sequence in a link that works on another device. Players choose where they send it. |

## What would make this worth growing

**First minute.** Test a cold visit with someone who has never seen the game. Give them the link with no instructions. The first five seconds should tell them the score deficit, time left and which button starts the possession. Note time to first controlled shot, any accidental menu detour and whether the player can explain a miss. Watch the gesture on a narrow phone and on a high refresh rate phone.

**Second attempt.** Run the same session with a basketball player and a casual puzzle player. Record which result each wants to improve. If people quit after one miss, inspect the input and the explanation before adding prizes. If everyone picks the rooftop, compare a Heat Check first screen against the daily first screen while keeping all other choices stable.

**Two friends.** Start with someone’s actual finished run. Have a second person open the link in a different browser. Can they explain the target, who won, and why? Watch whether they voluntarily send back a new challenge. Track opens that lead to a completed run separately from share-button taps. A copied link is not proof anyone played.

**Following week.** Ask returning testers which score or objective brought them back. Count voluntary next-day returns, stars earned on distinct days and sessions that reach a second mode. Compare first-time and returning players separately. This release adds no third-party trackers. Those measurements require a player study or a future opt-in study. No retention or revenue outcome is assumed.

**Next investments.** If the rooftop leads to repeat competition, test a rotating weekend course while retaining the original six for old invites. If the daily game leads, test authored closing situations with varied possession and time. If the first shot is still confusing, prioritize a practice rep with a visible finger path. Keep only one major experiment active at a time. Before charging for anything, look for repeat play over several weeks. Cosmetic uniforms and venue art are candidates that preserve competitive fairness.
