## 2026-04-14

- **Stuck ball auto-reset**: two safety nets that trigger `resetKickoff` automatically. (1) If the ball is outside the playable area (pitch x 60–1340, y 20–700) AND not inside a goal rect, reset immediately — catches the ball escaping into dead zones between walls (e.g. the gap between the sideline and the outer shell where no wall rects exist but the ball is clearly out of play). The earlier approach of checking `pointInRect` against walls missed these gaps. (2) If the ball is near-stationary (speed < 0.1) and no player is within `ON_BALL_RADIUS + 30` for 3.5 seconds, reset — catches unreachable dead zones. Timer (`stuckTimer`) resets on kickoff and whenever the ball is moving or a player is nearby. (`game.mjs`, `integrate`, `stuckTimer`)

- **Ball escaping pitch near walls**: when a player pressed the ball against a wall, `resolveBallPlayerCollisions` separated the ball outward by `touchR` (23px), potentially pushing it through the wall. The old single-pass wall loop couldn't handle corners (resolving one wall pushed the ball into another). Fixed with three changes: (1) replaced the inline wall loop with the proper multi-iteration `resolveDiscWalls` solver; (2) added sandwich detection — when the ball is still inside a wall after resolution, the player is pushed outward using `resolveDiscWalls(p, touchR, 0, WALLS)` so the ball has room; (3) added a second `resolveBallPlayerCollisions()` pass after `resolveRefereeCollisions` to catch overlaps created by player-player or referee separation. Same fix applied to `resolveRefereeCollisions` for the referee-ball interaction. (`game.mjs`, `resolveBallPlayerCollisions`, `resolveRefereeCollisions`, integration loop)

- **Manager technical areas with dynamic active zone**: each manager has a fixed technical area (permanent pitch marking) anchored to their own half — blue: x 260–640, red: x 760–1140, both in the dugout strip y 710–746. Managers never cross the halfway line. Within the fixed area, a dynamic active sub-zone expands or contracts based on match state: losing widens it to the full technical area (nervous end-to-end pacing), winning comfortably shrinks it to ~35% (calm), and ball position biases the center toward the action. Managers pick random targets within the active zone and walk to them at a pace speed that scales with score differential. The fixed technical area is always visible as a subtle white outline; the active sub-zone shows as a colored fill + dashed border in debug mode. Replaces the old sine-wave oscillation. (`game.mjs`, `MGR_TECH_AREA`, `computeActiveZone`, `updateManagerMovement`, `managerPaceSpeed`)

- **Haxball-style kick action**: bots with a `botIntent` (shoot or pass) now apply an extra directional impulse (`KICK_IMPULSE = 5`) toward their target when they contact the ball, on top of the passive elastic bounce. The kick only fires when the bot is moving (speed > 0.5) and its velocity is aligned with the kick direction (dot product > 0.3) — no sideways or backing-into kicks. This separates intentional shots and passes from incidental pushes. (`game.mjs`, `resolveBallPlayerCollisions`, `KICK_IMPULSE`)

- **In-match learning system**: three learning mechanisms that adapt bot behavior as the match progresses, all event-driven or amortized to avoid per-frame cost:

  - **Team stats → strategy selection**: managers track goal zones (left/center/right), goals conceded, and possession percentage. `pickStrategy` uses these stats alongside the score differential — a team dominating possession (>65%) shifts to `possession` strategy, a team being outplayed (<35%) shifts to `counter_attack`, and heavy concessions override score-based aggression with defensive play. (`game.mjs`, `createStats`, `pickStrategy`)

  - **Per-bot reward/punish modifiers**: each bot carries individual modifiers (shotRange, passThreshold, pressureDistance, sweepIdleBlend, carrierCaution, coverTightness) clamped to 0.7–1.3. Modifiers persist across kickoffs. (`game.mjs`, `nudgeMod`, `createMods`, `tryScore`, possession tracking in `integrate`)

    - **Shot/pass modifiers**: goals reward the shooter (+shotRange); completed passes reward the passer (-passThreshold, pass more often); intercepted passes punish (+passThreshold, more selective). Own goals double-punish.

    - **Role-specific modifiers driven by possession changes**: a `prevPossessorId`/`prevPossessorTeam` tracker detects when possession switches teams and dispatches feedback to the bot whose role caused or prevented the turnover:
      - *Carrier dispossession*: carrier that loses ball → +carrierCaution (lowers redirect block threshold, making them pass sooner under pressure). Carrier that keeps possession gets a slow -carrierCaution reward. Carrier whose team scores → -carrierCaution (stay bold). (`carrierLaneTarget`, `effRedirect`)
      - *Cover beaten*: when an opponent receives the ball on a turnover, the cover bot on the losing team → +coverTightness (increases target weight in lane-cut blend, pulling cover closer to the mark). Cover bot also punished on goals conceded. (`markReceiverTarget`, `tightness`)
      - *Pressure turnover reward*: pressure bot that wins the ball → +pressureDistance (loosen slightly — current approach is working). Previously only punished on goals conceded.
      - *Sweeper save reward*: sweeper that intercepts a ball heading toward own goal → -sweepIdleBlend (play a bit more aggressively). Previously only punished on goals conceded.

  - **Opponent heat map**: a 14×7 grid per team tracks where opponents tend to position, with exponential decay (`HEAT_DECAY = 0.997`). Updated with 3 cell increments per frame (one per opponent). Lazy decay on read avoids per-frame full-grid cost. (`game.mjs`, `createHeatMap`, `heatMapRecord`, `heatMapRead`)

- **HTML debug side panels with hover highlight (D key)**: per-bot debug data moved out of the canvas into HTML panels — blue team on the left, red team on the right. Each row shows player ID, role, current intent (shoot/pass), modifier values (only when drifted from 1.0), and field coordinates. Updated via `setInterval` at 10Hz (no per-frame DOM cost). Hovering a row highlights the corresponding bot on the field with a glow ring via the `hoveredId` setter. Heat map overlay, intent lines, and manager stats remain in world space on the canvas. (`main.mjs`, `index.html`, `style.css`, `game.mjs`)

- **Hard kicks instead of dribble-nudges**: `approachBallToward` now targets 100px past the ball (was 50px) when aligned, and triggers at a wider alignment threshold (0.35 vs 0.5) and distance window (55px vs 45px). The bot hits the ball at full sprint speed instead of decelerating near it, producing real kicks via the collision impulse. (`game.mjs`, `approachBallToward`)

- **Chaser sprints through the ball**: `looseBallChaseTarget` completely reworked. When the chaser is within 60px and has any reasonable alignment (> 0.3), it targets 100px past the ball toward the best goal slot — a full sprint-through that kicks the ball hard. When uncontested (no enemy within 30px closer than the chaser) and within 80px, it runs straight through without circling. Circling behind the ball is now reserved for contested situations at distance. (`game.mjs`, `looseBallChaseTarget`)

- **Shoot through partial coverage**: the shot reflex no longer requires 120px clearance for long-range shots. Within `strat.shotRange`, any slot with line-of-sight triggers a shot. Beyond shot range, a slot with 55px clearance (defender nearby but not blocking) is enough — the ball travels fast enough at full-kick speed to beat a defender who isn't directly on the line. (`game.mjs`, `checkShotPassReflex`)

- **Wider reflex trigger**: the shot/pass reflex distance gate widened from 55px to 60px, and `approachBallToward` commits to the push-through at a wider alignment and distance window, so the reflex produces actual kicks instead of positioning behind the ball. (`game.mjs`, `checkShotPassReflex`, `approachBallToward`)

- **Carrier push-through window widened**: carrier commits to pushing through toward goal at 60px/0.4 alignment (was 50px/0.55), so it transitions from circling to driving sooner. (`game.mjs`, `carrierLaneTarget`)

- **Open-net shooting from any distance**: bots now evaluate the goal mouth for open slots (sampling y 270–450 every 15px) and shoot regardless of distance when no defender is within 120px of the best slot and a clear lane exists. Previously capped by `strat.shotRange`. Extracted `findBestGoalSlot` helper used by reflex, carrier, chaser, support, cover, and transition attack. (`game.mjs`, `findBestGoalSlot`, `checkShotPassReflex`)

- **Smarter goal-mouth targeting**: the carrier and shot reflex both use `findBestGoalSlot` to aim at the most open part of the goal instead of center. The reflex picks the slot with the fewest nearby defenders and clear line of sight. (`game.mjs`, `carrierLaneTarget`, `checkShotPassReflex`)

- **Pass-to-shooter evaluation**: pass targets are now scored by what the teammate can do after receiving — `scorePassTarget` considers forward gain, openness from enemies, and whether the mate has a clear shot (`findBestGoalSlot` from their position). Pass threshold halved when the receiving teammate has a direct shooting opportunity. (`game.mjs`, `scorePassTarget`, `checkShotPassReflex`)

- **Support runners seek shooting positions**: support candidate scoring now includes a `shotBonus` — positions where the support runner would have a clear shot at the goal are strongly preferred. This makes the support runner proactively seek positions where a pass can be immediately converted into a shot. (`game.mjs`, `supportRunTarget`)

- **Setup attack seeks shooting positions**: `transitionAttackTarget` now evaluates multiple candidate positions (spread both sides + central lead) and scores each by enemy distance, pass lane from ball, and shot availability at that position. Previously used a fixed offset from the ball. (`game.mjs`, `transitionAttackTarget`)

- **Aggressive pressure within 80px**: when the pressure defender gets within 80px of the ball, it goes directly at the ball to dispossess rather than shadowing from a distance. Outside 80px, it still positions on the goal-side angle. (`game.mjs`, `pressureCarrierTarget`)

- **Chaser aims at best goal slot**: the chaser now uses `findBestGoalSlot` to steer toward the most open part of the goal instead of goal center. Also goes straight to the ball when within 30px (below the circling threshold) to win it decisively. Alignment threshold lowered from 0.5 to 0.45 for faster commit to push-through. (`game.mjs`, `looseBallChaseTarget`)

- **Cover cuts passing lanes intelligently**: cover defender now positions between the most dangerous receiver and the ball (not the carrier), cutting the actual passing lane. Also factors in whether the receiver has a clear shot — receivers who can shoot from their position are treated as higher-priority threats. (`game.mjs`, `markReceiverTarget`)

- **Team managers with strategy switching**: each team now has a manager figure that paces the sideline below the pitch (dugout strip at y≈726). Managers evaluate the score differential and ball position every frame to pick one of five strategies — `balanced`, `aggressive`, `defensive`, `counter_attack`, `possession`. Each strategy is a bundle of ~24 parameters that feed into all role functions: support positioning (lead/spread/wide), anchor depth, pressure distance, cover weighting, sweeper idle blend, transition attack/defend offsets, shot range, pass threshold, carrier redirect sensitivity, and per-role urgency values. Debug mode (`D`) shows the active strategy label above each manager. World height expanded from 720→756 to make room for the dugout strip. (`game.mjs`, `stationMap.mjs`, `STRATEGIES`, `pickStrategy`, `updateManagerStrategies`, `getTeamStrategy`)

- **Per-frame shot/pass reflex**: extracted the opportunistic shooting and passing logic from the cached `decideBotMoveTarget` into a standalone `checkShotPassReflex` function that runs every frame in `updateBotIntent`. Previously, the reflex was evaluated only on tactical refresh frames (every 3+ frames) and its approach point was frozen between refreshes, causing the bot to target a stale ball position and never commit to the push. Now the approach point tracks the ball live, and the circle-to-push-through transition fires immediately when alignment is right. Shared `approachBallToward` helper handles the two-phase approach (circle behind ball when misaligned, push through when lined up) for both shots and passes. (`game.mjs`, `checkShotPassReflex`, `approachBallToward`, `updateBotIntent`)

- **Opportunistic passing**: when a bot is near the ball (< 55px) but far from goal (> 220px), it checks for a teammate who is closer to the goal, has a clear lane from the ball, and is open (far from enemies). If the best option scores above a threshold (gain + openness > 80), the bot pushes the ball toward that teammate instead of defaulting to role logic. Complements the shooting reflex — near the goal, shoot; far from goal, look for the better-positioned teammate. (`game.mjs`, `decideBotMoveTarget`)

- **Opportunistic shooting**: all roles now check for scoring chances before falling through to role-specific logic. When a bot is within 55px of the ball, the ball is within 220px of the enemy goal, and the line of sight to the goal is clear, the bot sprints straight at the goal regardless of its assigned role. Prevents situations where a chaser or defender ignores an open-goal opportunity because its role logic doesn't include shooting. (`game.mjs`, `decideBotMoveTarget`)

- **Speed modulation**: replaced the boolean `sprint` flag with a continuous `urgency` factor (0.0–1.0) that interpolates between jog and sprint acceleration. Each role returns a context-aware urgency — carrier/chase/pressure always sprint (1.0); support sprints when making a run but jogs when in position (0.85/0.5); anchor is lazy unless an enemy threatens the goal (0.3/0.75); sweeper idles when the ball is far but reacts at full speed when it approaches (0.3/1.0); cover urgency scales with receiver threat level; transition roles use moderate values (0.65–0.75). (`game.mjs`, all role target functions, `updateBotIntent`)

- **Arrival deceleration**: bots with urgency below 0.9 now reduce their acceleration within 30px of their target position, letting damping bring them to a near-stop instead of overshooting and oscillating. High-urgency roles (carrier, chase, pressure) are excluded so they still slam into the ball at full speed. (`game.mjs`, `updateBotIntent`)

- **Carrier redirect**: when the carrier is pushing toward goal and heavily blocked (blockWeight > 0.7), it checks for a teammate with a clear lane from the ball who is closer to the goal. If found, the carrier steers the ball toward that teammate instead of forcing through the defense. Works within the physics-only ball model — the carrier just changes push direction. (`game.mjs`, `carrierLaneTarget`)

- **Reaction delay on turnovers**: when the tactical phase changes (carrier switches, ball speed crosses threshold), bots no longer all snap to their new roles simultaneously. Each bot delays its refresh by 2–8 frames based on distance from the ball plus a small random offset. Bots near the action react in 2–3 frames (~33–50ms); bots across the field take 5–8 frames (~83–133ms). Creates a natural wave of reactions instead of a synchronized snap. Cleared on kickoff. (`game.mjs`, `shouldRefreshBotTactical`, `resetKickoff`)

- **Approach-angle awareness**: carrier and chaser bots now circle to the far side of the ball (opposite the goal) before pushing through, so the ball goes goalward on contact instead of in a random direction. When already behind the ball and lined up (alignment > 0.55), they sprint through toward goal. (`game.mjs`, `carrierLaneTarget`, `looseBallChaseTarget`)

- **Ball trajectory prediction**: added `predictBallPosition` helper that simulates ball movement with per-tick damping. Chasers intercept the ball's predicted position (scaled by distance), pressure defenders intercept ahead of the ball, and the sweeper tracks the projected threat line when the ball heads toward own goal. (`game.mjs`, `looseBallChaseTarget`, `pressureCarrierTarget`, `goalSweepTarget`)

- **Shot targeting**: when the carrier is within 300px of the goal, it samples y-positions across the goal mouth (280–440) and picks the spot with the fewest nearby defenders and a clear line of sight from the ball. Produces intentional shots at the open post instead of always aiming at center where the sweeper sits. (`game.mjs`, `carrierLaneTarget`)

- **Goal-line shot blocking**: sweeper now projects the ball's trajectory when it's heading toward own goal (dot > 0.25 with own-goal direction) and positions on the intercept line clamped to the goal area (y 270–450). Falls back to a ball-goal blend when the ball isn't threatening. (`game.mjs`, `goalSweepTarget`)

- **Contested ball approach angle**: chaser approach from the own-goal side so 50/50 ball contacts deflect the ball toward the enemy goal. Uses a distance-scaled offset (up to 28px) behind the ball's predicted position. (`game.mjs`, `looseBallChaseTarget`)

- **Dynamic role assignment**: `assignRole` contested sorting now factors in approach quality — a player already behind the ball (good alignment with ball→goal vector) gets up to 25% effective distance reduction, making it more likely to be assigned the chase role over a closer but poorly-positioned teammate. (`game.mjs`, `assignRole`)

- **Ball teleport fix**: removed the collision normal flip in `resolveBallPlayerCollisions`. The flip (meant to prevent pulling) snapped the ball to `player + flippedNormal * 26px` — the opposite side of the player — causing ~52px instant teleports, especially in contested situations with multiple players overlapping the ball. Now uses the geometric normal only; the ball separates along the actual collision direction. (`game.mjs`, `resolveBallPlayerCollisions`)

- **Corner ball handling**: bots no longer stare at the ball when it's near walls or in corners. Added `ballNearEdge` check — when the ball is within 45px of the pitch boundary, all roles converge toward the ball instead of holding distant positions. Carrier and chaser go directly at the ball; support and setup_attack approach from the perpendicular side (40–50px offset) to help dislodge it; setup_defend shifts from 45/55 to 70/30 ball/goal blend to stay closer. Relaxed the target clamp in `decideBotMoveTarget` from `(80, 40)` to `(50, 25)` so bots can actually reach the corners of the playing field. (`game.mjs`, `carrierLaneTarget`, `looseBallChaseTarget`, `supportRunTarget`, `transitionAttackTarget`, `transitionDefendTarget`, `decideBotMoveTarget`)

- **Stall breaker removed**: removed the unreachable-ball teleport (`STALL_NO_REACH_SEC`, `stallNoReach`). On the open soccer field there are no dead zones, and the teleport was a visible disruption. (`game.mjs`)

- **Soccer field map**: replaced the Station-2 map with an open soccer pitch. Continuous 10px outer shell at world edges prevents anything from escaping (Haxball-style containment). 20px-thick sideline walls with 200px goal openings, 30px-deep goal pockets backed by the outer shell with 10px crossbars. Field rendered with green grass, mow stripes, white markings (touchlines, center circle, penalty areas, goal areas, corner arcs, penalty arcs/spots), crosshatch goal nets, and circular goalposts. Removed all station-specific pathfinding — `STATION_CORE_PATH`, `crosswalkDetour`, `flankDetourTargetIfBlocked`. (`stationMap.mjs`, `game.mjs`)

- **Ball out-of-bounds fix**: the initial soccer field used 6px walls with no outer containment — ball could tunnel through thin walls at high speed and escape into the void. Redesigned with a continuous outer shell (10px walls at world edges, no gaps) plus 20px sideline/touchline walls. The outer shell serves as the goal back wall, so goal nets are fully enclosed. Same approach as the original station map's 22px arena shell. (`stationMap.mjs`)

- **Haxball physics model**: rewrote the physics engine to match Haxball's simulation model. Fixed 60Hz timestep with accumulator (was variable dt tied to requestAnimationFrame). Player movement uses acceleration + per-frame multiplicative damping (0.96) instead of velocity lerp toward target. Ball uses per-frame damping (0.99) instead of continuous exponential decay — rolls ~2x farther. Wall bounces use proper normal reflection with 0.5 restitution (was axis-flip at 0.38). Player-player collisions are impulse-based with momentum exchange (was position-only separation). Removed ball speed cap (620) and dead-zone snap-to-zero. All velocity thresholds converted from px/s to px/tick. (`game.mjs`)

- **Pass system removed**: the entire pass system (constants, functions, ball/player state, bot pass AI) was removed. Ball movement is now purely physics-based — bots push the ball by running into it, like Haxball. `passLaneWallsOnly` replaced with `lineOfSightClear` for bot positioning checks. (`game.mjs`)

- **Collision tunneling fix**: when a fast-moving bot overshot the ball in a single frame, the position correction pushed the ball behind the bot (wrong side of the collision normal), producing a "pulling" effect. Now the collision normal is flipped when it opposes the player's velocity, so the ball is always pushed forward. (`game.mjs`, `resolveBallPlayerCollisions`)

- **Separation weight fix**: `blendSeparation` weights reduced again (7→3.5 for non-holders, 4→2 for holders). At weight 7, the separation force at ~50px distance (push≈0.2 × ally 0.9 × 7 ≈ 1.26) overwhelmed the normalized target-seeking direction (magnitude 1), causing bots to oscillate backward instead of reaching the ball. (`game.mjs`, `updateBotIntent`)

- **Crosswalk detour oscillation**: the old `crosswalkDetour` used a hard x-range check (`px < 300`). A bot at x=295 got no detour and targeted through the wall; `pickMoveDir` pushed it to x=305 where the detour kicked in and sent it back. Now uses `segmentIntersectsRect` against a player-radius-padded wall rect, so the detour triggers whenever the actual path crosses the wall regardless of bot position. (`game.mjs`, `crosswalkDetour`)

- **Chase role stability**: tie-break threshold in contested `assignRole` increased from 1.5 to 35px. Previously two bots at similar distances swapped chase/setup roles every 3 frames, flipping their targets 90-180°. Now roles only swap when there's a clear distance advantage. (`game.mjs`, `assignRole`)

- **Stall breaker (unreachable ball)**: when no player is within 100px of the ball and ball speed is below 50 for 3.5 seconds, the ball teleports to `BALL_START` and cached bot targets are cleared. Handles the ball getting kicked into the narrow strip above/below crosswalks where bots can't efficiently retrieve it. (`game.mjs`, `integrate`)

- **Haxball-style ball physics**: replaced the old additive collision model (tangent kick + jitter + `BALL_KICK_INTO`) with a proper elastic collision response. The player is treated as infinite mass (position controlled by AI), and the ball bounces off based on relative velocity along the collision normal with restitution (`BALL_PLAYER_BOUNCE = 0.5`). Running into the ball kicks it forward; the ball bouncing into a stationary player reflects back. No more tangent drag or sideways pulling. (`game.mjs`, `resolveBallPlayerCollisions`)

- **Bot inertia**: bots now lerp toward their target velocity (`BOT_ACCEL = 11`) instead of snapping instantly, producing natural momentum, drift through turns, and slight overshoot. (`game.mjs`, `updateBotIntent`)

- **Kickoff deadlock fix**: both chasers targeted opposite sides of the ball (past it toward their own goal), canceling each other's push. Chasers now target the ball center directly. Carrier sprints to maintain momentum advantage. (`game.mjs`, `looseBallChaseTarget`, `carrierLaneTarget`)

- **Pressure standoff**: pressure bot now positions 70px goal-side at a side angle instead of standing directly on the carrier. Prevents head-on collision deadlocks that froze the ball. (`game.mjs`, `pressureCarrierTarget`)

- **Contest kick**: when opposing players both sit on the ball with low velocity for >0.7s, the ball gets a lateral kick to break the deadlock. Simulates a contested fumble. (`game.mjs`, `integrate`)

- **Stall detection fixes**: `settledOnBall` no longer clears stall timers when opposing players are contesting (the old check blocked ALL deadlock detection during 50/50 situations). Velocity threshold raised from 16 to 50 so jittering balls trigger the timer. `STALL_CROWDED_LOOSE_SEC` reduced from 4.4s to 2.5s. (`game.mjs`)

- **Separation weight tuning**: `blendSeparation` weights reduced (11→7 for non-holders, 5.2→4 for holders) so bots can actually reach the ball when opponents are nearby, instead of jittering in place from push/pull oscillation. (`game.mjs`, `updateBotIntent`)

- **Ball start position**: moved from (700, 72) — above the upper crosswalk, unreachable without long detours — to (700, 550) in the open lower lane. Neutral reset zone moved similarly. (`stationMap.mjs`, `game.mjs`)

- **Crosswalk detour split**: bots left of center route through the left crosswalk gap, bots right of center through the right gap. Previously all bots funneled to the nearest gap (always the same one), creating traffic jams. (`game.mjs`, `crosswalkDetour`)

- **Setup roles closer**: `transitionAttackTarget` moved from 170px to 90px ahead of ball; `transitionDefendTarget` shifted from 30/70 to 45/55 ball/goal blend and now sprints. Both roles participate in play instead of watching from a distance. (`game.mjs`)

## 2026-04-13

- **Bot steering**: movement uses goal-directed `pickMoveDir` with angle probes, plus `crosswalkDetour` for crosswalk barrier pathing and `flankDetourTargetIfBlocked` for the station core. Full pathfinding is not implemented; tight doorways can still look busy. (`game.mjs`, `updateBotIntent`)

- **Swarm / spacing**: each team of 3 gets dynamic roles (carrier/support/anchor on attack, pressure/cover/sweeper on defense, chase/setup_attack/setup_defend on loose ball) via `assignRole`. Roles spread bots across the field; `blendSeparation` and `separatePlayers` handle local collisions. (`game.mjs`, `assignRole`, `decideBotMoveTarget`)

- **Bot "awareness"**: `buildBotPerception` provides teammates, enemies, carrier, contest point, goals, and `role`. Each role has a dedicated target function dispatched by `decideBotMoveTarget`. (`game.mjs`)

- **Bot tuning**: role-based constants (lane-selection block thresholds, support candidate scoring weights, pressure angle-cut strength, cover marking weights) are hand-tuned; gameplay feedback may need rebalance. (`game.mjs`)

- **Stall breaker**: if the Fumbi sits unreachable or players orbit just outside pickup range, it teleports to a neutral upper-lane spot—tuning `BALL_SHELF_ZONE` / timers may be needed if it fires too often. (`game.mjs`)

- **Bot tactical cadence**: `buildBotPerception` and `decideBotMoveTarget` refresh on a staggered schedule (`BOT_TACTICAL_PERIOD`) plus phase invalidation (`botTacticalPhaseSig`: carrier, ball speed). `pickMoveDir` and separation stay per-frame. Neutral stall teleport clears cached targets so bots do not chase old coordinates. (`game.mjs`)

- **Station core detour**: `flankDetourTargetIfBlocked` uses fixed corner waypoints vs `STATION_CORE_PATH`; if bots hug wrong gaps after map edits, retune corners/pad to match `WALLS` core. (`game.mjs`)

- **Ball (rolling physics)**: wall bounces use per-axis damping (not true normals); bot "carrier" is proximity-inferred for tactics only. The old tackle→stun→strip interaction was removed with pickup—if defense feels too soft, consider a narrow collision-based dispossess without reintroducing sticky carry. (`game.mjs`)

- **Bot tactical refresh**: `botTacticalPhaseSig` must stay coarse vs rolling ball motion; fine grid / speed buckets there caused constant waypoint invalidation and visible jitter (fixed 2026-04-13). (`game.mjs`, `botTacticalPhaseSig`)
