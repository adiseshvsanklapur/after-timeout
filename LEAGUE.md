# Rimwake House League

## Player experience

Open the daily comeback and the two clubs belong to the same league as the court beneath them. The dark uniform marks your side. The light uniform marks your opponent. The same abbreviations follow the teams from the scoreboard through the standings and final scorecard.

On your first possession, pass to the wing. When the receiver catches the ball, your team's chemistry meter moves. Swing it to a third player for another gain. As chemistry builds, the ball travels faster between teammates and an open shooter gets a modest advantage immediately after a catch. The defender, shot distance and release still decide whether that look is worth taking.

## League and visual design

| Element | Design decision | Acceptance check |
| --- | --- | --- |
| Clubs | Backspin, Crosscut, Ripline, Slipstream, Highrail and Upshift are six fictional Rimwake clubs. Use full names in the club picker and short names in a matchup. Keep all 42 athletes, ratings, rotations and histories. | Start each club, open the office and inspect opponents, standings, bracket and log. Every visible identity belongs to Rimwake. |
| Kits | Use a deep-blue home kit with sky-blue details and a chalk away kit with ink details. Different trim and jersey abbreviations distinguish opponents at phone size. | All 30 ordered matchups use recognizable home and away uniforms. Their scoreboard chips and scorecard swatches match the kits. |
| Palette | Midnight `#101925`, chalk `#F3F5FA`, sky blue `#82D4FF` and club blue `#1B598C` define the interface, court graphics and exported art. Keep the basketball and rim orange, the wood natural and the athletes' skin tones intact. | Inspect the landing page, floor, scorebug, controls, front office, results, installed app and share preview together. |
| Mobile | Keep the behind-player court, portrait thumb zones and pull-back shot. Fit both chemistry meters under the score. Make the values readable in text and give each meter a team label. | At 320 and 390 CSS pixels wide the score, pause, shot clock and shot grip remain usable. Solo Shootaround keeps its existing practice HUD. |

## Chemistry rules

- Each team starts each match at 0. Its chemistry carries across quarters and overtime. An interrupted game resumes with chemistry at the correct point in the possession.
- A completed pass to a fresh receiver earns 8 points. Reward up to three receivers on one possession. Returning the ball to the original handler or repeatedly passing between the same pair cannot fill the meter. A pass in flight earns nothing.
- An assisted basket adds 4. A lost ball on a steal or a shot-clock violation costs 8. Keep both team totals between 0 and 100 and apply the same rules to the CPU.
- Scale pass speed up to 12%. For a human shooter, widen the release band on an open catch-and-shoot jumper by up to 3.5 percentage points on each side. The shot benefit expires two seconds after the catch. A bad pull or a block can still end the play.
- Show both values in live play, with a brief signed change on the affected side. Use the pause screen to explain the rules and the final box score to report the teams' closing values. Keep the meters out of solo practice.

## Implementation sequence

1. **Identity and save migration.** Give clubs canonical identifiers, translate saved rosters, upgrades, season records and preferred matchups, and preserve the roster slots and seeds behind dated challenges and interrupted fixtures.
2. **Game simulation.** Award chemistry on resolved basketball events. Apply the benefits to pass flight and shot evaluation within the fixed-step simulation. Extend the replay format so old input history plays under its original rules and new possessions use chemistry.
3. **HUD and game art.** Unify uniform and score colors, update league and office presentation, and build the two live meters. Record a real passing possession for the preview and use a frame from the game for the share cover.
4. **Verification and release.** Test first catches, return passes, multiple receivers, assists, turnovers, maximum chemistry, both teams, game resets and the scoring benefit. Resume an actual older franchise. Play a dated challenge and a fresh match in a portrait browser. Check a landscape layout and the desktop court. Refresh the offline bundle, publish to the existing game address, and repeat a pass on the public build.

## Original House League release verification

- All 61 automated tests passed. The simulation tests check actual pass-flight duration and compare shot results across the same seeds. Old career inputs replay with the original physics and begin earning chemistry when play resumes.
- A phone-sized Chrome session recorded Backspin passing from Lin to Moss, Reed and Ash. The three catches took chemistry from 0 to 24. Ash's assisted basket raised it to 28.
- All 30 home/away combinations rendered the two house kits. The 320 × 568 and 390 × 844 portrait layouts and 844 × 390 landscape layout kept the meters clear of the pause and screen controls. A four-quarter franchise game, dated challenge, PNG export, offline relaunch and older saved possession passed browser checks.
- The original and revised leagues produced the same lineup pairings and seeds for all 365 daily fixtures in 2026. A migration comparison covered 366 fixture boundaries across 54 simulated seasons, including standings, funds and titles.
- In 48 automated games per format, median final chemistry was 36 per team in the 45-second scenario and 100 in four-quarter games. Longer games give coordinated teams time to reach the cap. Watch how often human players reach it early and whether they still move the ball afterward.

## First playtest after release

Give a first-time player the fourth-quarter comeback. Observe whether they notice chemistry after the first completed pass, identify which meter is theirs, and create an open shot after moving the ball. Ask them to explain what raised the meter. If a player believes the meter guarantees a basket, revisit the feedback. Compare the observed passing choices with straight drives before tuning the bonus or adding more indicators.
