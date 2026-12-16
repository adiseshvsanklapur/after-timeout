# Rimwake product study

## The bet

A stranger should be able to open a link, take over the last possession of a basketball game, and explain exactly why their shot went in or missed. A returning player should recognize a defender, choose a different shooter and have a reason to play tomorrow. Build around that sequence. A large audience or a viable business would require evidence from people outside the development team.

## Four games worth studying

| Game | What a player actually does | Design hypothesis for Rimwake |
| --- | --- | --- |
| Krillion | Everyone can try the daily prompt. An unusual correct answer can beat a familiar one. The creator describes curating discoveries partly for the satisfaction of finding them. | Give people different ways to solve a shared situation. A corner three and an assisted layup can each win a closing possession. An optional tactical objective can prompt a different approach on a replay. [Creator FAQ](https://krillion.io/faq) |
| Wordle | One puzzle a day gives players common ground. A compact grid communicates the shape of an attempt without spoiling the puzzle. The original required neither registration nor a download. | Let a friend open the exact five shooting spots from a result. A line of five makes and misses tells a story even in a plain group chat. Opening that link tomorrow should preserve yesterday’s course. [Interview with Josh Wardle](https://techcrunch.com/2022/01/12/josh-wardle-interview-wordle/) |
| Retro Bowl | The player controls decisive action, makes roster decisions and can carry a club all the way to a championship. Its presentation has a deliberate, recognizable point of view. | Connect a player seen on the court to the same person on the stat sheet and in the front office. Losing with a favorite should set up a decision about the rematch. [New Star Games’ game description](https://apps.apple.com/us/app/retro-bowl/id1478902583) |
| PolyFootball | Drag and release throws, contextual gestures, replays, development from school to the draft and franchise decisions operate at different depths of play. | Make one offensive action teachable in a single possession. Introduce tactics through the court, the matchup and the score. Leave longer commitments in dedicated modes. [Developer’s game description](https://apps.apple.com/us/app/polyfootball/id6740756687) |

The sources establish what these games offer. How much each feature contributed to growth remains unknown. The hypotheses above can be tested with new players even at a small scale.

## What needed to change in the existing game

| Moment | Friction | Consequence to test |
| --- | --- | --- |
| First visit | Quick game, saved careers, drills and challenges compete to define the game. The opening action can move as saves appear. | A newcomer has to understand the menu before finding the fun. Establish a stable, playable headline activity. |
| Starting a jumper | The player watches a bottom meter while trying to steer a separate aim cue near the hoop. | A miss feels arbitrary even when the solver is deterministic. Keep attention on the basket and show one actionable correction. |
| Turnover to defense | Pass and Drive change meaning. Button shape, type and keyboard mapping do little to prepare someone for that change. | A real-time game feels slow when players must read a help sheet mid-possession. Label action and binding together and display press feedback immediately. |
| Looking at ten athletes | A jersey and name say little about where to send the ball. | Show the same role symbol on the athlete and in a live roster. Let players inspect the underlying strengths. |
| Re-entering a mode | A career has history, but an exhibition has few stakes and total XP mostly rewards volume. | Give a short win a lasting place on a court map, alongside a separate equal-conditions daily event. |
| Browsing on a phone | Extra statistics compete with the court for a portrait viewport. Desktop has unused horizontal space. | Give desktop a scorer’s table. Put the same information one step inside Timeout on a phone. |

## Who should return, and why

* **A first-time link visitor** wants one recognizable action and a fair first shot. Put the player directly into a tied fourth quarter. Let a miss teach the next release. Observe whether a stranger can take their second shot without coaching.
* **A daily competitor** wants a fair challenge to exchange with someone who was absent. Use identical spots, defined precision scoring and a portable result. Keep a personal target attainable even after a poor day.
* **A sports-game regular** wants decisions that matter. Identify who can shoot, finish or defend. Put an assist or two different scorers on the court’s optional scorecard. Preserve the familiar franchise season, draft and career paths.
* **A returning owner of a save** wants to resume the same team. Keep Continue Franchise, club and record recognizable. Restart belongs with the relevant save’s settings.
* **A spectator of a shared result** needs a reason to click. Show the date, score and sequence in the message. A reply can be another five-shot result without signing up or matching schedules.

## Concepts considered

| Idea | Upside | Tradeoff | Decision |
| --- | --- | --- | --- |
| A circuit of pressure possessions | First action has stakes. Each stop has a different basketball problem. | Six labels on the same game would feel thin. Vary clock, deficit, opponent personnel and tactical objectives. | Build as the headline mode. |
| A daily five-shot score slip | Easy to communicate. Friends can play asynchronously in under a full match. | Unlimited retries favor volume on XP. Report makes and precision on the slip. | Build with archive links and honest personal records. |
| Role symbols and a live stat sheet | Makes a pass, mismatch or shooting decision legible. | Ten hovering names would obscure the court. Use small symbols, names on selection and an accessible sheet. | Build across gameplay and rosters. |
| A new currency or consumable powers | Can add more rewards quickly. | Adds explanation, balance and payment pressure before the core is proven. | Defer. Keep mastery visible through actual basketball. |
| Guaranteed instant online matchmaking | Could create rivalry with strangers. | Requires concurrency, moderation, relays, fairness and operational spend. | Preserve private exhibition. Validate asynchronous demand first. |
| A creator-designed weekly court | Could turn local rivalries into an acquisition channel. | Needs authoring tools, content quality control, rights, and players returning weekly. | Pilot a manually designed event after the daily format retains players. |
| Paid cosmetic tournament editions | Original jerseys, courts and score slips could have value for fans. | Small catalogs need consistent art and ownership recovery across devices. | Explore only after return behavior and willingness to pay are measured. |
| Reels of spectacular finishes | A moving clip can explain the game in seconds. | Automatic encoding competes for phone battery and frame time. | Keep live celebrations. Prototype a deterministic short replay before adding video export. |

## The return loops

Within a possession, read the defense, move or pass, put the ball on target, release, learn from the outcome. Within a session, win a close game or retry the same opening with a new tactic. Across a week, compare a few Daily Five slips, fill recent days of play, and improve on one weak spot. Across months, build consecutive circuits or develop players through franchise and career. A missed day preserves prior progress. A person should be able to finish a satisfying session after five shots.

## Art direction and product voice

Use the language of a scorer’s table and a public-court tournament. Warm maple, coal, chalk and marigold carry framing and focus. Use a second warm color to distinguish teams and urgent situations. Dark silhouettes, jerseys and numbers have to read at phone scale. The court, launcher icon, title, modal headers and score slip should look like parts of one game. Choose verbs a player understands, including Shoot, Pass, Switch, Contest, Timeout and Resume. Every decorative mark must survive at actual gameplay size.

## Distribution and economics

Start with a browser link that works without an installation, a shareable daily score, a short game and an offline-capable shell. The first distribution experiment is to invite pairs of basketball fans to exchange slips for a week. Observe whether the recipient actually plays and whether a reply comes back. A second pilot can compare a pickup group’s daily scores for one week with its own previous week. A public portfolio and a playable website are useful acquisition surfaces. Use repeat play to decide when native distribution is worthwhile.

Measure unique returning devices only with a documented, consent-appropriate evaluation design. Existing local progression is enough for observed sessions or voluntary diaries. Before collecting production events, define retention intervals, privacy, deletion and excluded test traffic. A clean first funnel is invite opened → first input → first release → result → second game. A second is Daily Five completed → voluntarily shared → recipient completed → original player returns. Keep local XP, worldwide XP and daily performance distinct.

For an initial moderated study, recruit 12 newcomers split between phone and desktop. A reasonable decision gate is 10 of 12 can shoot and describe a miss within two attempts, and at least eight choose a second possession. Set retention targets before a larger cohort. For example, measure D1, D7, voluntarily shared results per finisher and playthroughs per opened invitation across 200 new players, with cohort counts and uncertainty. Compare a change against the same acquisition source and device mix. Diagnose failures before buying traffic.

A future cosmetic purchase must work across devices, restore after reinstall and keep ranked play fair. As an illustration, 100,000 purchases at $20 produce $2 million in gross receipts before fees, refunds, taxes, art or support. That arithmetic is a scale check. Actual conversion and revenue remain unmeasured. Keep the core game free while testing whether anybody returns of their own accord.
