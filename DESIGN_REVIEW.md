# Rimwake game-menu design review

## What a player should be able to do

On a first visit, pick a game, understand the opening situation, and start playing. On the next visit, find the saved game or today's opponent. At the buzzer, see what counted and choose the next possession. Home supplies the visual reference: a basketball court, one bright play command, condensed scoreboard type, quiet utilities and sky blue for information that changes.

## Audit and decisions

| Surface | Friction found in the previous release | Design decision and acceptance check |
| --- | --- | --- |
| Home | The live court and compact campaign entry work. The preview and campaign describe different matchups. A returning player's campaign subtitle repeats the rules. | Keep the live court, profile, standings and saved-career shortcuts. Identify the court and, on a later circuit, the circuit being continued. Give the day's featured matchup a clear route to that challenge. Check a new profile and a Home with both saves. |
| Game modes | Daily Five and Daily Comeback appear twice across the picker and its More page. The court map and signature collection sit behind that extra page. | Put the daily competition near the top. Describe each choice with a basketball action. Give the map and collection their own secondary links. Opening a matchup, changing settings and backing out must restore the appropriate menu. |
| Daily Comeback | Several paragraphs describe a three-point deficit. Old challenge links describe current-day ranked XP. A personal best appears as a final score with no next target. | Show both clubs, the live opening score, possession, clock and difficulty together. Give a first-time player a win condition. Set a returning player's target from the best margin at that difficulty. Keep a friend's target on their invitation and identify archived practice. Make Play and Standings easy to reach at 320px. |
| Campaign | At 320×568, Play on Court 6 was at y=962. At 390×844 it began at y=842. Reset had top-level prominence. | Put the playable fixture first on every map. Show progress through the six courts and the actual unlock. When revisiting a circuit, surface a missing mark or a route back to the frontier. Keep confirmed restart in campaign options and Timeout. |
| Player Career | Profile creation put optional setup before the combine. The next promotion lived on a different tab from the game. | Make entering the combine or taking the floor the first clear action. Attach the guard's actual next progression target. Keep face editing, potential, Off court and worldwide Career XP reachable. Check an undrafted guard, a promoted guard and the highest rank. |
| Franchise | Its play ticket used different controls than Player Career. Finding the playoff cutoff required leaving the Season screen, and the season track disappeared for current-format phone saves. | Give the fixture the same visual priority as a career appearance. Show a season-specific objective drawn from standings or the actual playoff round. Check new clubs, legacy schedules, playoffs, offseason, resume and save management. |
| Daily Five | The personal target, a shared challenge, attendance and round recap all had similar weight. | One active target and one Play, Continue or Replay command. A friend's target takes precedence on their challenge. Distinguish today's ranked round from a dated practice course. Preserve the personal best, precision, attendance, sharing and leaderboard. |
| Competition | An ordered list tells a player where they stand but leaves the next opponent and point gap to arithmetic. Outside the top 50 the adjacent player is missing. | Pin the player's actual standing and identify the next real rival. Distinguish matching their score from passing it outright. Handle an empty board, first entry, leader, ties, a player outside the published table, midnight rollover and offline play. Allow a scored player to share a dated standing. |
| Results | Several XP messages, the deciding basket, marks, statistics and export links can separate the buzzer from the next game. | Keep the final, ranked status, next action and contextual leaderboard together. Use an optional scorebook for further detail. Make a comeback replay one action; preserve challenge sharing, stronger personal targets and access to the original result after visiting the board. |
| Timeout, settings and live court | Resume competes with secondary actions. Practice can show the same stats utility as a match. Adding another progression meter during live play would cover the rim on phones. | Keep basketball controls and the scoring window in place. Give the return command first priority in Timeout. Use the appropriate recap for a drill or match. Group preferences and destructive actions by purpose, with the existing scoped confirmations. |

## Review decisions

- The campaign reviewer measured the last court as well as the first. A design that only fits Court 1 fails the map check.
- The career reviewer challenged a common XP bar. The guard develops from local career XP, worldwide Career counts verified appearances, and profile milestones use personal XP. Each screen should name the quantity it shows.
- The competition reviewer challenged the assumption that the next rank is always in the top 50. Use the same full tiebreak order as the server when finding the next player. Avoid a synthetic rival on an empty board.
- Let the game raise the target through a better finish, the next real rival, a harder court, a promotion, or the next playoff round. A loss should still give the player a clear next attempt. No new currency or attendance penalty is needed.

## Execution and release checks

1. Capture the live baseline at phone and desktop sizes. Trace normal entry, Back, first visit, return visit and completed game flows.
2. Update the three parallel areas: campaign and Daily Five, career and franchise, and worldwide competition. Apply the same primary-action hierarchy to mode select, daily briefing, Timeout and Results.
3. Verify scoring, save compatibility, adjacent ranks, archive behavior and UTC rollover. Exercise controls with touch and keyboard, long names and small viewports. Secondary details may scroll. The play command should remain reachable at normal size before scrolling.
4. Play ranked games against a private backend. Verify the deployed public boards with read-only requests. Check the downloadable launcher, offline install and both public hosts against the built release.

## What changed in playtesting

| Check | Result |
| --- | --- |
| Reach the championship game from its map | At 320×568 the top of Play moved from y=962 to y=350. At 390×844 it moved from y=842 to y=329. At 1180×780 it moved from y=773 to y=406. All three can start Crown Court without scrolling. |
| Read the controls and play a daily | At 320×568 the old touch guide put Got it at y=705. Its new bottom edge is y=529, with the three basic actions visible. The daily tipoff button ends at y=400. |
| Find the next competitor | Private matches returned verified career XP, comeback XP and league points. Two players on 61 Comeback XP occupied distinct places; the second player saw the first by name and the exact one-XP target. The standings can be refreshed in place, including from an initially empty board. Only verified standings offer sharing. |
| Find the next single-player goal | Verified the championship, completed circuits and partial replays; an improving comeback record; a completed film session leading directly to an appearance; both playoff formats, offseason and post-cap guard progress. |
| Start a game with a friend | A 320px host and desktop guest connected in two browsers. The host shared first and connected after pasting the reply. Invalid-code correction, manual copy and synchronized timeout worked. |
| Use an old save or play offline | Both the downloaded launcher and installed game ran with networking disabled. Play, court art, scoped restart and the career activity flow worked. Desktop and phone-sized Chrome covered the menu changes, including enlarged text in both career rooms. |

These checks measure navigation and game behavior. Repeat play is a design goal; retention needs observation from returning players.
