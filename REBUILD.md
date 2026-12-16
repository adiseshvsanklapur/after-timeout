# Rimwake rebuild plan

## Release goal

Put the player into a consequential fourth-quarter possession from the title screen. Replace the two competing shot instruments with a single visible release target. Make the people on the court identifiable and give both a short five-shot session and a longer career a natural next step. The companion [product study](PRODUCT_STRATEGY.md) contains the source research and growth hypotheses.

## 1. Make a possession readable

1. Keep the behind-the-player camera. Remove the collision of an aim stick, an independent meter and a projected trajectory. Put the release cue at the basket.
2. A downward pull sets a jumper. Sideways movement steers it. Opening alignment should work from either wing. Keep a generous center and a clearly narrower edge. At the rim, down finishes softly and up commits to a dunk.
3. Support the same judgement on keyboard. Hold K and release on target. Preserve the deliberate dunk modifier. A defender or a long gather can spoil a possession. Give feedback about the actual reason.
4. Retain the authoritative power and angle representation used by saved replays, peer games and the public Daily Five grader. A graphical change must never make the server disagree with the displayed daily result.
5. Keep pass and defensive actions responsive to the first press. Give held/tapped controls immediate visible feedback and pair each desktop action with its real current keyboard binding. Clear queued actions at the pause boundary.
6. Test straight pulls, wings, overpull, curvature, direction reversal, incidental finger motion, canceled gestures, a second finger on movement, defensive possession changes and late releases. Compare identical release inputs across seeds to separate player control from defensive pressure.

## 2. Give the game a recognizable physical setting

Build a coherent title, moving court, touch controls, game clock, result, franchise, career and leaderboard around tournament signage and a physical scorer’s table. Keep the live court large in portrait and give short or landscape windows a usable alternate layout. Use local type and game-native drawing. Check shots on a warm floor, contrasting kits, low-height viewports and high-density displays. Avoid long descriptions where a short basketball verb works.

Place primary play on the title, keep career shortcuts intelligible for existing saves, and house the rest in a small number of mode choices. Put general settings in a recognizable control on the title and court. Pause covers resume, player stats and leaving the current mode. Destructive career reset stays scoped to that save with confirmation. Changing preferences mid-game must leave clocks and controls in a consistent state.

## 3. Give each athlete a basketball identity

Derive the overall rating and archetype from the actual shooting, finishing, speed and defense attributes. Training and player development feed the same calculation. Give each role its own compact icon and tactical explanation. Use one source of truth for the sheet, court and roster. A player can learn what a mark means by opening their row.

On wide desktops reserve the right side for both lineups. Show rating, role, points, rebounds, assists and steals. Expanded rows show shooting, blocks, turnovers and the four underlying attributes. Collapse DNP reserves below each team. A mobile player opens the same sheet from Timeout. A drill shows its actual shooter. A friend sees their local team on the correct side. Avoid replacing table DOM or forcing layout every simulation tick. A cropped name, hidden opponent, stale stat or wrong icon breaks this feature.

## 4. Build The Run as a playable circuit

Play Backspin through six closing-time courts. Open tied with room for a rebound and recovery. Later stops introduce a deficit, a rim-protecting team, pace, perimeter scoring, and a championship against a selection drawn from the opponents. Each court gets a distinct clock, scouting cue and secondary objective. Win to travel. Reward a tactical achievement and a decisive margin with additional marks. An imperfect win still advances.

The court map shows the current stop, opponent, starting situation, objective and earned marks. A returning title shows the next playable court. The buzzer gives a result, objective breakdown and immediate next action. A loss can be replayed immediately. Hang a championship pennant after the sixth win. Earning all 18 marks upgrades the pennant to a perfect circuit. Then open another circuit with bounded difficulty and attainable objectives. Persist earned marks per court, handle multiple open tabs and unavailable storage, and preserve all previous mode saves. Circuit progress is separate from server-verified Daily Five XP.

## 5. Make Daily Five worth sending

Give everyone the same five stations for a UTC date. A finished score slip should include the five shot outcomes, makes, precision and a short link to the same course. Support native share, copying and selectable text. A canceled native share leaves the player in place. A recipient can attempt a shared score, including on an archived practice course. Keep usernames, device IDs and server tickets out of portable slips.

Show a next target from actual personal performance. A personal best of five makes should still have a precision objective until a perfect round. Show the prior seven days of actual on-date participation. Completing an archived round or importing a friend’s result cannot invent a day of attendance. Distinguish personal progress from the public XP board and keep the next action visible on a small screen.

## 6. Preserve the rest of the game

Verify quick match, private head-to-head entry, open court, stations, franchise selection and resume, player prospect and stat ceilings, daily comeback, leaderboard, settings, Signature book and results. Keep left-handed controls, keyboard focus, reduced motion, sound preferences and legacy save migrations. Preserve replay semantics in an in-progress franchise game. Preserve installability on both hosts and update release assets atomically for returning players.

## 7. Ship and judge the result

| Layer | Acceptance before release |
| --- | --- |
| Simulation | Repeatable release grading, compatible archived receipts, bounded stage starts, plausible court goals, overtime, replay-safe progression and adversarial state validation. |
| Interface | Test actual browser rendering at desktop and phone widths. Verify visible shot cue, mobile sheet navigation, desktop lineups, pause/settings, deep links, daily slip fallback and no horizontal clipping. |
| Release | Rebuild the file launcher and integrity-tagged offline shell. Exercise the isolated local leaderboard for QA. Check both public deployments, the published bytes and a fresh gameplay route. |
| After release | Observe first-time fingers on physical iOS and Android screens. Record acquisition, repeat play and voluntary sharing only under an agreed measurement plan. Decide further investment from observed behaviors. |

## Scale after validation

Static game assets and local simulation keep additional practice games cheap. The global board currently centralizes authoritative XP. Measure round-start, finish, reads, duplicate tickets and hot-path latency before increasing traffic. If one ranking authority saturates, partition immutable round receipts by player or cohort and aggregate a versioned leaderboard snapshot for cached reads. Preserve idempotency and test ordering, ties, replay rejection and recoverable sync before routing live traffic. A public synchronized matchmaking service introduces separate latency, abuse and relay costs.

Sequence later experiments by cost. Pilot one hand-designed weekly tournament. Prototype replay sharing if score slips bring players. Add recoverable accounts only when multiple-device loss is a measured problem. Consider paid cosmetic editions and native packaging after engagement validates them. These experiments have separate acceptance tests and are outside the web rebuild release.

## Findings from release playtests

* Before the rebuild, the desktop callback for a shot asked the player to look at both the aiming line and a separate release band. In the rebuilt wing drill, the first phone camera placement put the basket near the outer tenth of the screen. Turning the camera slightly toward the shooting line brought the rim back toward the center while preserving the movement axes. Touch and keyboard tests exercised makes, wrong-direction misses and both rim finishes. On a 320-pixel phone layout the chemistry strip overlapped the top of the target at the new check spot. While the player gathers, secondary HUD lines give that space back to the target and the score and clocks remain visible.
* The first defensive review found a committed defender had nearly a second of recovery with little visible feedback. The controls now show commitment and accept a late press just before recovery ends. During a dead-ball inbound, the buttons communicate that gameplay is waiting for the check or inbound.
* Two returning-player checks exposed lost context. Refreshing a replay could start the newest opponent, and an old circuit’s result could open the newest map. The court and circuit addresses now carry the chosen, locally unlocked selection. A cleared row spells out which objective or winning margin is missing.
* A test player won all six early circuit fixtures by timing the same stationary shot, including from its own backcourt. That was a reason to change the possessions themselves. Both teams now check at the attacking arc after a change of possession. An offensive rebound stays live. After a player makes two unassisted threes, their actual defender crowds the perimeter release and contests from within reach. The same six fixtures were played again with a stationary shooter and a passer who changed scorers. The first routine lost all six, and the second won all six. Watch real players discover the pass, drive or screen after the defense adjusts.
* A desktop host and phone-size guest connected over WebRTC, completed a basket and opened matching stat sheets from opposite team perspectives. The final check included rotated starters, reserves, a drafted guard and a single-shooter drill.
* A 390-pixel and a 1190-pixel browser each completed a five-for-five Daily Five, banked 20 XP in a private test database, generated a score slip, and reopened the same course. Archive play and imported scores were checked separately from on-date attendance. Physical phone frame pacing and unaided first-session comprehension remain field tests.
