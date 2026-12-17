# Decisions

A numbered log of design choices and deviations. Entries are never renumbered; a later
entry that changes an earlier one says so.

## Engine

**1. The engine is copied from inkroll-canvas at c97bd26, not shared.**
`engine/params.js`, `engine/physics.js` and `engine/world.js` are byte-for-byte copies of
inkroll-canvas `src/` at that commit. The four test suites (`physics`, `rollout`,
`levelgen`, `human`) and both JAX fixtures came over with them, and all 18 tests pass here.
The game does not depend on inkroll-canvas at run time or build time; the copy is the
engine from now on.

**2. The benchmark level builder and oracle live in `engine/bench/` and only serve the
tests.** `levelgen.js` (port of inkroll's `primitives.py` / `level_gen.py`), `oracle.js` and
`benchmark_levels.js` are needed by the verification tests: they rebuild the JAX levels and
replay the JAX rollouts. Only their import paths changed. The game never imports them and
the build never bundles them. Its levels are hand-authored JSON (`levels/`).

**3. The contact model and its constants are frozen.** `test/engine/frozen.test.mjs` pins
the SHA-256 of `engine/physics.js` and a snapshot of every value in `P`. New mechanics are
level objects layered on top, each with its own tests, and per-level parameters (ink supply
and the like) live in the level file. A change to either pinned item needs a new entry here
first, plus a fresh run against the JAX fixtures.

**4. `human.test.mjs` no longer reads inkroll-canvas's campaign module.** That module
(worlds, tips, saves) is part of the prototype's campaign, which this game does not carry.
The test now builds the same benchmark levels the same way (`buildLevel({id, seed, prims})`
with scenery faces on) inline, so what it checks is unchanged.

## Game skeleton

**5. Levels are JSON files of closed terrain polygons plus objects (format 1, provisional).**
Every polygon edge is a static collider. The polygons extend below the screen to give a
filled ground to draw. The kill height defaults to 5 m below the lowest start, checkpoint
or goal (the benchmark's `KILL_Y`), not below the lowest polygon point. The format is
written up in full with the editor (step 3).

**6. Falls, respawns and the clock are counted in simulation frames.** The prototype timed
the respawn delay and hold in wall-clock seconds, so a recorded input sequence could not
replay a run with a fall. `src/run.js` counts them in 60 Hz frames: 51 frames dead
(`FEEL.RESPAWN_DELAY`), then 36 frames held (`FEEL.RESPAWN_HOLD`). The run clock keeps
running through both, so a fall costs time against par.

**7. The camera is render-only.** It follows the interpolated hero at display rate, so the
simulation never depends on it. Pointer positions are mapped to world space with the
camera as drawn when the event arrives.

**8. The offline build is a small bundler of our own (`tools/build.mjs`).** It flattens the
ES modules into one classic script and embeds every level file. It writes
`dist/game.html`, which opens by double-click. Screenshot checks use the pre-installed
Playwright through `tools/shoot.mjs` and stay out of `npm test`, which has no dependencies.

## Art direction (proposal stage)

**9. Art proposals are rendered in code from one shared frozen scene.** `art/scene.js`
holds one moment of play: real geometry at game scale (ball radius 0.25 m, a 14 m wide
view). `art/board.html?d=garden|lantern|woodcut` renders it, plus a hero sheet, in each
direction. The boards (`docs/art/*.jpg`, JPEG to keep the repo small) compare like for
like, and the chosen direction's drawing code becomes the start of the real renderer.
`docs/ART_DIRECTIONS.md` has the write-up.

**10. Readability rules that hold whatever direction is chosen.** The player's ink owns
one colour that nothing else uses. Hazards are coded by shape (jagged) and pattern
(diagonal stripes) as well as colour. The rolling surface is the strongest edge in the
frame. Ink ageing is visible, so a fading bridge can be read.

**11. No stars, rainbows or round pink heroes.** The genre references use stars (goals,
collectibles), rainbow ink and a pink round hero with cheeks. None of the proposals uses
any of them. Each one's hero is a creature that is round for its own reason: a snail
shell, a paper lantern, a curled pill bug.

## Engine hooks for game levels

**12. Authored terrain outlines are linked polylines.** A static segment may carry
`[ax, ay, bx, by, prev, next]`. `world.js` passes the links to the collider set, so terrain
uses the joint-duplicate rule that drawn strokes already use (inkroll DECISIONS 100/109).
Without links, every vertex of a curved hill doubles the contact at the joint.
`test/engine/hooks.test.mjs` checks both sides: a ball rolls over a 57-joint convex hill
with under 2 mm of hop, and unlinked segments behave bit-for-bit as before (the benchmark
path). The contact model itself is unchanged; this only feeds it the adjacency it already
supports.

**13. Ink supply, refill rate and line lifetime can be set per level.** They come from
`level.params` (`inkMax`, `inkRefill`, `inkLife`) and default to the benchmark's values,
so a level without `params` plays exactly as before. `P` stays frozen.

**14. World 1 is a Van Gogh room; backdrops are homages to public-domain paintings.**
Chosen with the woodcut direction (C). Each level's backdrop re-composes a painting's
big shapes in carved strokes, drawn in code from two blocks of its own (blue and chrome
yellow for Van Gogh). A paper wash then pushes it behind the playfield. Key black stays
reserved for the playfield (ground, hazards, hero), red for the player's ink.
Rules for picking paintings: the artist died before 1956 and the work was published
before 1930, so it is public domain in the EU (life + 70) and the US. No image files are
used, so "no third-party assets" still holds. The hero, the levels, the music and the
compositions of play stay original.

## Renderer, tools and the game shell

**15. Pits print as flat, grainless black, flush with their lips.** The first renderer
started the chasm's black 0.22 m below the lips. The gap of painting above it read as a
low floor you could roll on. The approved proof had a solid black hole set in from the
walls by a sliver of paper. The game now prints that: the grained ground reads as solid,
and the flat black reads as depth.

**16. Terrain prints into cached 4 m tiles at screen resolution; the painting is one
parallax plate.** The plate is 1.45× the screen's width and 1.15× its height, and pans
with progress through the level. Each tile is printed once per zoom level, so a frame
costs a dozen image draws whatever the level's detail. The grain is aligned to the world,
so it runs continuously across tile seams.

**17. Dev server with validated saves; the editor edits the JSON itself.**
`tools/serve.mjs` serves the repository on localhost. It accepts PUTs only for
`levels/<id>.json`, which it validates, and for `solutions/<id>.json`, which it replays
against the saved level before writing. Because the editor works on the level file's own
JSON, the selection box can edit any object directly. There is no second model that
could drift from the format.

**18. Guides are both the hint system and the solver's script.** The pilot draws each
guide when the ball nears its `at`, so the line a stuck player is shown (after two falls,
or always with the setting on) is the line the recorded solution used. A teaching guide
(`show: "always"`) crawls with carved dashes and a ghost nib that traces it, so it says
"draw here, this way" without text. A dash guide also carves three chevrons on the
ground.

**19. Seeds reward arched bridges and dash flights, not dips.** A sagging bridge was
tried for a seed below a pit's lip. At 2–3 m/s the ball leaves the lip on a parabola
flatter than the sag, flies over the dip and hits the far side, losing its speed (the
contact response removes the normal component). So seeds sit above the line a minimal
bridge would take: under an arch, on a dash flight, or on an optional high route.

**20. Par is about 1.3× the fastest known route, and never below the recorded solution.** (Superseded by 27: now 1.15×.)
The pilot's timing is perfect, so its time alone would make par a speedrun. In I.7 the
recorded solution takes the slower high route for its seeds (20.8 s). Par is 22 s there,
so the low route (14.4 s) earns it comfortably.

**21. Working title "Roly", after the hero.** (Final name: see 26.) It is the woodcut proposal's pill bug (a
roly-poly). It appears in one constant (`TITLE` in `src/game/app.js`) and in the page
title, so the final name is a two-line change. The save key is `roly-gallery:v1`.

**22. System fonts only.** The UI uses a serif stack (Iowan Old Style, Palatino, Book
Antiqua, Georgia) and the platform's sans-serif. No font is embedded, so no font licence
applies.

**23. All sound is synthesised in WebAudio and wooden in character.** Ink laid scratches
like a gouge in wood (band-passed noise that follows how much ink was laid that frame).
Landings thunk, checkpoints knock like a woodblock, seeds ring a marimba up the
pentatonic scale. The score is a small generative marimba line over a bowed bass, seeded
per room so it is the same each visit. Audio starts on the first gesture, as browsers
require.

**24. A level's clock starts with the hero.** The title card shows for 1.4 s, or until the
first stroke or dash, before the ball sets off. The simulation does not step during the
card, so replays and recorded solutions are unaffected. The time counts frames, including
time spent falling and respawning, and in relaxed mode it counts game seconds, so par
means the same at either speed.

**25. Backdrops were painted by two helper agents in parallel, under the same rules.**
Each painting has two inks of its own (no red, no near-black), keeps its subject above
the ground line, and renders in well under 300 ms at 1856×828. They are re-compositions
in carved strokes, drawn from seeded random numbers.

**26. The game is called "Roly: Artist's Proof".** Chosen at the slice review. An
artist's proof is a printmaker's trial impression, pulled before the edition; the game's
levels are prints, each finished by the player's red line. The save key stays
`roly-gallery:v1`, so progress made under the working title carries over.

**27. World 1 was made harder after the first playtest.** The slice was "a bit easy".
Short pits were widened, the always-on hint lines kept only for the two first lessons
(the first bridge, the first dash), the hint threshold raised from two falls to three,
a checkpoint removed from each of I.4–I.7, the ink tank cut to 8 m where pits are many
rather than wide, and par tightened to 1.15× the recorded solution (rounded up to the
half second), so "under par" asks for a clean, confident run. Later worlds start from
this baseline. Details in docs/WORLD1.md.

**28. Two difficulty probes, neither a judge.** `tools/difficulty.mjs` reports, per guide,
the window of time in which its stroke still works, the least ink left during the run,
and the longest stretch between checkpoints. `tools/sloppy.mjs` replays each level 24
times as a clumsy hand would (late, at pen speed, with broad errors in the stroke, and a
dash when stalled) and names where it falls most. A first version jittered every point
of a stroke and failed everywhere, because no one draws jagged lines (the brush smooths
tremor). The second is still not calibrated against people: it found the old and new
World 1 equally hard, when a person did not. So the probes find fiddly spots (a ramp in
I.7 that worked on 10 cm of timing was rebuilt because of them) and compare levels, and
the playtests set the bar.

**29. The menus are printed blocks, not boxes with shadows.** At the slice review the
offset block shadows behind buttons and panels read as "generic and AI-like", and they
are a web idiom, not a print one: a press leaves no shadow. Now each button and panel is
a block printed on the paper. Its fill and border sit on a layer roughened by an SVG
displacement filter (low-frequency noise, so the edge wavers like a hand-cut block,
rather than fraying), and the text above it stays crisp. Key-black blocks carry the same
horizontal gouges as the ground. They use a second filter that only eats into the
block's edge, so the grain is not smeared. Hover and focus draw a stroke of the player's
red ink under the label; pressing pushes the block into the paper by a pixel. The title
block stands on kentō, the registration marks of a Japanese woodblock, and the
completion label is pencilled "A/P" and signed "Roly", as a trial print is. The in-game
HUD keeps plain borders: at small sizes the filter's one-pixel steps looked like
glitches, and its numbers must stay sharp. The dashed focus ring appears only after
keyboard use. Everything is generated at boot (`src/game/chrome.js`), so the build
stays one offline file.

**30. Room II is about stopping, and its brakes come in five kinds.** The brief's second
element is "steep descents into low passages (brake with a wall)". With inelastic
contact a drawn wall stops the hero dead, which makes the plain version almost too easy:
any wall between the lip and the thorns works. So the room varies what a brake is
rather than how precise it must be. There is a wall on a ledge (II.1–II.2), a wall in
mid-air over a narrow ledge (II.3), a brake followed by a dash because the tank is too
small to bridge (II.4), a roof that holds the hero under hanging thorns so it does not
need braking at all (II.5), and the dash itself as a brake on a leg that rolls away from
the goal (II.6). II.2 also has a drop where no brake is needed, so the player learns to
read speed rather than draw a wall at every hole. Details in docs/WORLD2.md.

**31. Guides and checkpoints can wait for a drop or a switchback.** In II.4 the pilot's
dash must come after the drop into the passage, but the pilot fires on x, and it looks
ahead 0.1 s, so at speed it dashed before the wall. II.6's middle leg rolls left, so x
alone cannot place a checkpoint there: the hero passes every x on the first leg. Both
take an optional `below: y`. A guide also takes `back: true`, which fires it when the
hero rolls back to it from the right. Checkpoints now keep the file's order (every level
already listed them left to right), and the pilot re-arms the guides it used since the
checkpoint it respawns at, not every guide right of it. The physics core is untouched:
these are level-file and game-layer fields.

**32. Each room has its own music scale.** Room I's marimba wanders a major pentatonic
in D at 86 bpm. Room II's uses hirajoshi on A (A B C E F) at 72 bpm, over A–F–C–E bass
roots. The scale is a field of the mood, so later rooms can choose theirs.

**33. How the levels are laid out.** The coordinates are chosen by hand, but curves
(slopes, bumps, ski-jump kicks) are typed as a few parameters through small throwaway
scripts rather than clicked point by point, and each level is then tuned with the pilot:
`tools/solve.mjs --dry`, scans that slide one guide sideways or in time to measure its
window, `tools/difficulty.mjs` and `tools/sloppy.mjs`. The level JSON is the source of
truth and opens in the editor like any other. Nothing is generated at run time or from
a seed.

**34. A stuck hero can go back to its checkpoint.** A ramp drawn too short leaves the
hero resting against a step it cannot climb, and with no slope behind it nothing will
move it again. Restarting the whole level for that is out of proportion. A "back" input
(Backspace, remappable, and "Last checkpoint" in the pause menu) ends the attempt the way
a fall does: the same respawn delay, counted as a fall (so it brings the hint line
nearer), and recorded in the input stream, so replays stay exact.

**35. Respawns can keep the run-up.** A respawn used to put the hero down at 1 m/s. That
is fine on a slope, but Room III's checkpoints sit on flat ledges before kickers and tall
steps, where a standing start cannot clear the next gap without first dashing for speed and
then waiting out the dash's cooldown. A checkpoint now takes an optional `vx`, the speed
the hero respawns with, set near the speed the hero has when it passes there. Each
checkpoint is checked by starting the pilot there and playing to the goal (11 checkpoints in Rooms I
and II also needed it: slow respawns let the ink of a long bridge fade under the hero).
The same check found one Room III checkpoint inside the rock of a slope, and one in II.6
that respawned the hero rolling the wrong way along a leftward leg; both are fixed. It
changes where the hero restarts, not how it moves: the contact model is untouched.

**36. A stroke that starts just above the ground starts on it.** Room III's ramps begin on
the floor in front of a step. A hand puts the pen down a few pixels high as often as low.
A line that starts 4 cm above the floor is a lip the hero hits rather than a ramp it
rolls onto: it pops into the air and loses about a third of its speed, and then a step it
should have cleared stops it. So the first point of a stroke settles onto a ground top
up to 8 cm below it (`PEN_SETTLE`, src/run.js). A point inside the ground, under a ceiling
or higher up is left alone. The input is recorded raw and settled again on replay, so
replays stay exact. All solutions still replay. I.4's recorded line moved a few
centimetres, and one of its seeds moved with it; the test scene was solved again. This
is a feel aid of the game layer, like the lazy brush: the contact model is untouched.

**37. Guide ramps aim above the step.** The intended line for a step used to end exactly
on the step's top. A person aims a little above the top, and the stand-in player's
errors are symmetric about the guide, so half its ramps ended low and caught the corner.
The guide ramps now end 7 cm above the top. That is both a fairer stand-in and the line
the hint shows a player after three falls.

**38. The stand-in player follows the pilot's rules.** `tools/sloppy.mjs` ignored a guide's
`below` and `back`, so it could not play II.6 (0% before, 96% now). After a respawn it
only re-armed guides to the right of the checkpoint's line, so a ramp drawn just before a
checkpoint never came back, and it fell at that step forever. It now re-arms what the
pilot re-arms, plus any stroke still ahead of the hero. When the hero has not moved for
2 s (a short ramp has faded and left it against a step), it goes back to the checkpoint,
as the game offers, and that counts as a fall. One reading is left as it is: II.2 shows
4% clean. The stand-in dashes whenever the hero pauses for 0.4 s, which it does on
landing in the first hole, and the dash carries it fast into the second drop, the one that
needs no brake at the speed the room expects. A person who dashes there meets what the
level teaches, which is to read the speed, so the level stays.

**39. Room III: steps, and the fling after them.** A ramp and a dash throw the hero about
5 m. Two rules came out of the first drafts. A step needs room to land before the next
ramp, because a landing on a ramp kills the speed. Two dashed steps need room for the
dash to come back. Thorns on a riser make a short ramp a fall rather than a stall, so
they come in at III.2, after an opening level without them. III.6's high road is the
first alternate route. Its seeds and its par belong to the bold road, and a fall from it
lands on the safe road. Details in docs/WORLD3.md.

**40. Burrs are the engine's fallers, hung low over ink.** The falling hazard of the brief
is the faller that the physics core already has: a body of radius 0.3 m that drops when
the hero passes a trigger x and collides with ground and ink under the same contact model
as the hero. The game draws it as a burr on a thread, with a dotted line down to where it
will land, and nothing about its physics changed. One behaviour shaped the levels. A
burr that lands on ink after a drop of more than about 2.5 m, within a centimetre of a
joint between two pieces of a stroke, can be kicked sideways at 1.5 m/s. Ink is laid in
short pieces (FEEL), so joints are everywhere. Rather than touch the contact model,
Room IV hangs every burr meant for an umbrella at most about 2.4 m above it. The sky
burrs of IV.6 hang higher, and the answer there is the dash.

**41. A respawn clears the burrs dropped before the checkpoint.** Respawning used to hang
only the burrs ahead of the checkpoint again and leave the rest where they were. On a
long slope a dropped burr kept rolling, and in IV.2 one came to rest on the checkpoint and
killed every respawn. Now a respawn hangs again every burr whose trigger lies past the
checkpoint's line and removes the ones already dropped before it. This is in
`engine/world.js`, the game layer; `engine/physics.js` and its pinned hash are untouched.
The rule has a corollary, which level validation enforces: a burr dropped before a
checkpoint's line must also hang before the checkpoint. One hanging past it would
threaten the first pass and then be missing after a respawn. Both rules have tests.

**42. Burrs are timed from the pilot's run.** A burr that drops at a fixed mark lands
wherever it lands, and the hero meets it early or late depending on the speed the level
gives. The authoring scripts instead run the pilot without burrs and set each trigger so
that the burr reaches hero height a chosen time before the hero gets there: 0.4 s for an
umbrella, longer for a burr that must be in the bottom of a hollow first, and on time for
a burr meant to be outrun, measured on a run without the dashes. The level file still
stores a plain trigger x, so the format did not change; the timing is design, not rule.

**43. Room IV: what comes from above.** Umbrellas, then a short tank, then waiting for a
burr to fall through before bridging, caps in chimneys, bridges over burrs rolling in
hollows, and outrunning with the dash. Two layout rules came out of the drafts. A burr on
a hollow's far slope rolls up to the crest, where the bridge lands, so herds hang over
the bottoms. The dash's speed lasts many seconds on a slope, so IV.6 has wells that stop
the hero against a rock face and drop it into a passage between the stretches that need
a dash. IV.6 and IV.7 have high roads, and the recorded lines and par take them. Details
in docs/WORLD4.md.

**44. Wind is an outside force on the hero and the burrs, not on ink.** Room V's new
element is a wind box (`winds` in the level file): while the centre of the ball or of a
burr is inside it, it gains an acceleration on every substep, just before the substep's own
integration, the way the dash adds speed. The contact model and its constants are
untouched, and the benchmark levels have no winds, so the parity tests are unaffected.
Wind does not push ink and ink does not block wind, so the player's answers to wind are
the same verbs: a wall that stops the hero being blown back, a ramp into an updraft, a
dash through a headwind. A
gust blows for part of a fixed cycle on the clock of the current life, so it starts again
at a respawn and a retry meets the same timing. The game shows wind only through motion
and shape: carved streaks that drift downwind, fall faint and still while a gust rests,
and stir 0.6 s before it blows. Tests cover tail, head and updrafts, a box the hero has
not reached, gust timing and events, burrs drifting, and validation.

**45. The stand-in player in wind.** Two rules were added for Room V, so the stand-in
does what a person would do. When a headwind blows the hero back past a dash mark, it
dashes again. When the hero rocks back and forth for 8 s without getting further, that
counts as a fall, the same as the 2 s stuck rule. Without these rules, a missed dash in
V.1 was a run that never ended rather than a retry. The stand-in stays a weak measure
for levels that are puzzles more than tests of the hand (V.3's brakes), and docs/WORLD5.md
says so beside the numbers.

**46. Room V: wind changes the answer, not the verbs.** Headwinds and tailwinds come
first, then gaps where the wind decides between kick and bridge, then brakes in a storm,
updrafts, downdrafts, burrs in a gale, and a finale that pairs each wind with an earlier
room's answer. Four layout rules came out of the drafts:

- A column carries the hero to its top, so a column's top stands above the ledge beyond
  it and reaches about 0.8 m over the ledge.
- Burrs hang only in headwinds. A tailwind blows a burr ahead of the hero and onto the
  hero's own lines.
- In a tailwind a wall must reach below the thorn face, or end above the passage so the
  hero rolls under it.
- Checkpoints in wind carry a respawn speed, and dash marks sit after them.

V.7's steam column has a fast line through it as well as the slow ride. The recorded
solution and par take the fast line. Details in docs/WORLD5.md.

**47. Switches and doors: a switch is pressed by anything solid that moves.** Room VI's
element pairs switches with doors. A switch is a sensor box. It is on while the hero, a
burr or a piece of ink touches it, and for `hold` seconds after. A door is a solid box
that is open while any of its switches is on, or with `closes`, shut while one is on.
One rule covers several kinds of switch, so the format needs no switch types. A road
plate with a hold is a timed switch. Ink drawn across a switch out of reach holds it for
the ink's three seconds, which gives the drawing verb a new use. A burr that comes to
rest on a plate holds it for good. The state updates once a frame, before the colliders
are built. A closed door adds four linked segments, like a terrain outline, so the contact
model and its constants are untouched. A door never shuts on the hero or a burr: it waits
until they are clear, because a solid appearing around a body has no answer in the
contact model. Doors and switches start every life as the level sets them, so a retry
meets the same room. The link between a door and its switches is shown by a carved sign,
a shape rather than a colour, so it stays readable to colour-blind players. Physics opens
and shuts a door at once, and the drawing eases it over about a tenth of a second.

**48. Room VI: switches change what the verbs are for.** Plates come first, then signs
pressed with ink, then switches that work against the player (trapdoors, floors that
need holding, plates to avoid), burrs as weights, holds as clocks, switches in the wind,
and a finale with every idea from the room. Five layout rules came out of the drafts:

- A floor over a pit is a flat door. A plain door is a floor that drops while its switch
  is on. A `closes` door is a floor that stands only while its switch is held. The
  carved sign is struck through for the second kind, so the player can tell them apart
  before stepping on.
- A respawn clears the burrs dropped before the checkpoint (41). So no checkpoint sits
  between a burr's drop and the plate it must press, when a gate before the checkpoint
  needs that plate. VI.4 has a single checkpoint because of this.
- Every switch that a burr or the wind is meant to work can also be held with a line, so
  no level waits on physics to go the player's way.
- Between a plate and its gate the wind is steady, not gusting. A gust made a route
  depend on the wind's phase, which a player cannot read in time.
- A burr rocked by a gust sits in a bowl with a tilted floor and a vertical back wall,
  so the gust rocks it off its plate and the slope brings it back, instead of throwing it
  out.

Levels are still laid out through throwaway scripts (33). From VI.3 on, a guide in those
scripts can be tied to a seed, so a seed route can add a guide (a later tick, a dash)
or drop one. That stays in the scripts: the level file keeps plain guides, and the
recorded solution is the all-seed route. Details in docs/WORLD6.md.

**49. The Print Room: bonus plates opened by seeds, each with two real routes.** The
brief asks for a few bonus levels. There are four, hung in a fifth gallery section, the
Print Room. Notes in docs/PRINTS.md.

- Plates open at 20, 40, 60 and 80 seeds, not when a room is finished. Seeds were only
  a seal before. Now they buy something. The last plate opens at 80 of the rooms' 126
  seeds, so nobody has to collect every seed to see it. The completion card names any
  plate the run has just opened. After a plate, *Next* goes to the following plate only
  if it is already open.
- Each plate mixes ideas from several rooms and has a safe route and a bold one. The
  safe route uses the rooms' answers (brake, ramp and dash, umbrella, tick a switch).
  The bold route takes a bigger line, skips part of the road and passes the seeds. Par
  is set from the bold route (1.15 × its time, as in every room), so a par seal means
  taking it. On ★1, ★3 and ★4 the bold route is six to seven seconds faster.
- The backdrops are after prints, not paintings: Dürer, Rembrandt and Piranesi. A
  two-block woodcut fits a print better than a painting. The completion label says
  "after the print". The room has its own music, in D minor.
- In the authoring scripts, a guide's `with` key now takes a list of seeds, and a
  seed can swap one guide for another. ★4's fast pit route uses a gentler ramp at the
  step, because the steep one launches a fast hero into the lintel. Every combination of
  seeds is run, wins, and collects exactly its own seeds. The level file still holds
  plain guides, and the recorded solution is the all-seed route.

**50. Finishing touches: a way back when stuck, motion, and a screenshot sweep.**

- When the hero stays within 1.5 m of one spot for three seconds, a note under the HUD
  names the Last checkpoint key, or on touch screens the pause menu's button. The
  levels never trap the hero, but a missed ramp can leave it rocking in a hollow. A new
  player may not know a key that drops it back a few seconds.
- A new save starts with *Fewer effects* on if the system asks for reduced motion. The
  player can still change it. With it on, the wood chips, the bursts and the cards'
  drop-in are left out.
- Settings has *Open every level*, off by default. It opens every room and every
  Print Room plate without finishing the level before or gathering seeds. It is there
  for players who want to try any level, and for playtesting. Seals and times still
  need the run itself.
- `tools/shots.mjs` opens the offline build itself. It shoots the title, gallery,
  settings, About, a completion card and every level with its guides playing, then lays
  them out on one contact sheet. A page error anywhere fails it. So the single-file
  build gets the same smoke test as the dev pages, and a backdrop or level that broke
  shows up at a glance.
