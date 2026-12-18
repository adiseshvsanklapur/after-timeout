# Rimwake 0.25 • Last Look

## The bet

Give someone a phone and a decision. Seven seconds left. Down two. Shoot through a closing guard, step out to the wing, or give up the ball and find a better three. The clock waits until the first input. Afterward, the path the player took becomes a little piece of basketball film that someone else can challenge.

The test of this release is whether two players voluntarily compare **how** they beat the same defense. A beautiful title is worth building if it gets the first one to take the shot. A second visit has to be earned by a fresh basketball problem. No audience size or return rate is assumed.

## What to borrow from play habits

| Reference | What seems worth studying | A concrete Rimwake decision |
| --- | --- | --- |
| [Krillion](https://krillion.io/) and [TechRadar's interviews](https://www.techradar.com/phones/krillion-has-taken-the-internet-by-storm-i-spoke-to-gamers-and-publishers-about-what-the-browser-based-trivia-phenomenon-could-mean-for-the-future-of-mobile-gaming-i-play-it-every-day-when-i-wake-up) | A common, timed prompt can reward an answer someone else missed. That leaves room to surprise a friend. | Keep several viable routes. Save evidence of the pass, drive, timing or deep pull-up. Avoid made-up “top 1%” claims. |
| [Josh Wardle at GDC](https://www.gamedeveloper.com/marketing/josh-wardle-reflects-on-the-the-unconventional-road-to-wordle-s-success) and [The New Yorker](https://www.newyorker.com/tech/annals-of-technology/does-wordle-prove-that-we-can-have-nice-things-on-the-internet) | One shared daily puzzle makes other players' compact, spoiler-safe results meaningful. | One UTC fixture. Send the situation. Reveal the other person's route after playing. Keep the attempt on which you first won, even after a dozen retries. |
| [Retro Bowl](https://apps.apple.com/us/app/retro-bowl/id1478902583) | An immediately legible action can carry a much deeper management game. | Put a single shot within one tap of launch. Preserve the named club, record, player career, draft and season for a different length of session. |
| [PolyFootball](https://apps.apple.com/us/app/polyfootball/id6740756687) | Direct touch, spectacular plays and an athlete's career create different kinds of attachment. | Reuse the real five-on-five controls. Give the court a place, light and movement. Use the real release and route in the recap. |

These are product hypotheses. The references do not establish that any one feature causes retention. The basketball playbook, artwork, interface and handling are original to Rimwake.

## Critique of the shipped build

1. **The menu sells the catalog.** Counting profile and utilities, a new player sees roughly a dozen potential decisions. Two lead into the same daily comeback in different ways. Heat Check, bonus text, records and a matchup fight with the best illustration. Reserve one high-contrast action for the play of the day. Give full games and saved seasons obvious, quiet paths. Put extra modes in a library grouped by intent.
2. **The first instruction sets people up to fail.** The 74–77 comeback starts near midcourt, around 14 m from the basket. A timing window measured in tens of milliseconds is a poor introduction. “Hold K” makes the long heave sound like the intended first move. Keep distance and difficulty meaningful. Put the first player in shooting range and teach the full-game player to advance.
3. **Time is a learning cost.** A clock that runs while someone is searching for the controls makes reading the UI a mistake. A short possession should be frozen during inspection. No modal tutorial, intro movie or forced audio before this shot.
4. **The illustration promises more personality than the live court delivers.** Flat lights, repeated bodies, static spectators, competing floor markings and equal emphasis on every indicator make it feel like a prototype. Establish a dusk glass roof, visible city, warm court, reactive crowd and clear controlled-player silhouette. Keep the rim, arc, ball, timing target and defending hands readable in portrait. Limit expensive effects on small devices.
5. **Too many currencies dilute a win.** A star, margin target, streak, XP, difficulty and rank answer different questions. For one possession, show the outcome first, one useful correction second, the actual line through the defense third. Keep rank in the existing verified modes. A share link is a friendly comparison and earns no public points.
6. **A missed shot currently ends the conversation.** An attempt should reveal why a decision succeeded or failed. Distinguish blocked, intercepted, late, off-target and a made two that merely ties. Retry in one action with the same spacing and timing. Show different ways to win instead of selling more power.
7. **Repetition needs variation with purpose.** Random uniforms alone won't bring someone back. Vary who is open, whether the ball starts inside or outside the line, time, approach angle, matchup and what wins. Keep the previous week within reach. Missing a day costs nothing. No messages to strangers, paid boosts, loss penalties, nagging notifications or identity requirement.
8. **Protect the longer game.** Daily Comeback is still a separate ranked 45-second game. Quick Game still supports a friend. Keep court progression, heat drills, career saves, timeout sheets, highlights, blocks, final countdown and postgame scenes. Avoid turning every mode into the new challenge.

## Build order and gates

1. **Prove the play on the existing engine.** Seed seven offensive and defensive formations and mirrored versions. Run a date sweep. Verify a reachable win on each, a genuine inside-the-line tie, legal buzzer flights, blocks, turnovers, and no accidental second possessions. Fixed Medium keeps links comparable. No profile perks or XP in this mode.
2. **Compose a playable cover.** Use the rooftop illustration and custom wordmark like a sports poster. Show the clock and point requirement with a single primary action. Let saved careers reappear with their actual progress. Surface the seven days through a separate playbook and retain deep links to other modes.
3. **Put the promise on the floor.** Draw a custom Skyline setting and improve the regular courts. Show only the first useful action by input device. Leave a live view of the floor while deciding. Reuse the input, sound, clock, accessibility and pause systems. Honor reduced motion.
4. **Finish the possession deliberately.** Hold the decisive pose briefly, transition to an annotated shot diagram, record one result, and offer one-touch retries or a challenge. Show earned styles and the next reachable goal. Route comparisons must be bounded, anonymous, validated and spoiler-safe in the ordinary UI. Keep the game playable with storage blocked, no network or no sharing API.
5. **Connect the rest of the game.** Short sessions lead to a different daily problem, the ranked comeback, or learning a move in Shootaround. Longer sessions go through Quick Game, The Run, Player Career and Franchise. Keep the homepage calm when two saves exist.
6. **Ship as one version.** Run the full test suite, verify the offline shell and launcher, inspect phone and desktop layouts and play real possessions. Check direct links, replay, pause, archived challenges, failed shots and wins. Publish only through the project's normal permitted release path. Compare the served assets against the build.

## Decisions after playtests

- Observe consenting testers using an isolated build. Can a first-timer explain the score needed, find the ball, make a deliberate first attempt and describe the miss without coaching? Record the first point of confusion. If most fire early, revise the cue and animation before widening a timing window.
- Give pairs the same challenge. Ask them to send a route, play the other person's situation, and find a second way to win. If everyone wins with an immediate stationary shot, change coverage on that set. If a pass is always intercepted, change spacing before touching global defense.
- Compare voluntary next-day returns and completed different plays across a week with the previous version. Separate first-time and experienced players. Track frustration, abandoned attempts and device heat alongside returns. Use small opt-in sessions and aggregate notes. There is no background behavior tracking in this release.
- Test on real low-end Android and iPhone hardware before promising store readiness. Look for input latency, battery drain, safe areas, text scaling, audio unlock, service-worker updates and touch drift. Browser viewport checks cover layout only.
- Extend the library with hand-authored defensive puzzles only once players recognize today's different read. A later verified route league would need server simulation, replay limits and moderation. Never rank a client-supplied path. Avoid an extra economy, chat or a second login while testing this loop.


## What changed during implementation

- The first simulation let a centered half-second hold beat 260 of 365 dates. An automatic pass and the same hold won 313. That made the formation less important than intended. A raised hand now forces a read at the elbow. An inside receiver on Step Back rewards an aimed pass. After week one, three sets can bring a seeded closeout. Identical scripts now win 163 and 260 dates respectively. These are repeatable input probes, not human conversion rates. The first date remains open.
- The weekly playbook includes six warmups at launch and today's numbered challenge. Typed links preserve older published sets. A future or malformed day falls back to today. Archive recaps show the live seven-day shelf while keeping goals specific to the selected play.
- The opening cue initially collided with Screen on a phone. It now sits under the clock on touchscreens. Small phones use a compact instruction. A held pass can display the aim line without starting the clock.
- **Rewind & play** turns the replay into a second decision. Scrub through the actual 60 Hz input sequence. Return to the last controlled dribble, with the defense, time and prior passes preserved, then branch into another finish. It records another completed try. The input tape is in memory for the current possession only. Friend links carry a small diagram and result, never an input tape or identity.
- Progress counts resolved possessions, including ties and timeouts. Leaving an unfinished one is free. A retry or shared challenge has no bearing on verified leaderboards. A friend can try the same day long after it rotates off the menu.
