# Room IV — Pieter Bruegel the Elder: Shields

Rooms I–III shape the ground under the hero. Room IV is about what comes from above.
Burrs hang on threads over the road, each with a dotted line down to where it will land,
and drop when the hero passes a mark. A burr is a body: it falls, rests on ink and
ground, and rolls. Touching one is a fall. A flat line drawn over the road is an
umbrella. The burr lands on it and sits there until the ink fades, by which time the
hero is gone. Each backdrop is a woodcut after one of Bruegel's landscapes: five panels
of his series of the months, then Icarus and the Tower.

| # | Level | Painting | What it asks |
|---|---|---|---|
| IV.1 | Hunters in the Snow | 1565 | **Introduce.** Down a snowy hillside in terraces. The first burr's umbrella is carved, about 1.2 m over the road. A second burr comes alone, then a small pit to bridge, then a pair that one long umbrella covers. The last hangs over the rise after a dip: the umbrella goes over the rise, and a dash gets the hero under it in time. |
| IV.2 | The Gloomy Day | 1565 | **Develop: short ink.** The tank holds 5 m. Eight burrs over rolling waves, each timed to meet the hero, so every umbrella is short and drawn just in time, one after another. Nothing is carved. |
| IV.3 | The Hay Harvest | 1565 | **Twist: let it fall.** Burrs hang over pits. A bridge drawn early catches the burr in the hero's road, so the answer is to wait until it has dropped through, then bridge. The windows are 0.4–0.7 s. The first bridge is carved. Umbrellas come back past the pits, and the last pit needs both: an umbrella over it and a bridge under it. |
| IV.4 | The Harvesters | 1565 | **Twist: chimneys.** Low passages under slabs of rock, and burrs drop through the gaps between slabs. A short umbrella under the gap, a cap, is the shield. The first cap is carved. The second passage has a road over its roof, reached by a bridge from the hill above it, where no burr can reach. The last chimney's burr comes down just after the hero would pass: a cap, or a dash under it. |
| IV.5 | The Return of the Herd | 1565 | **Develop: the herd.** Five hollows on a falling road. Burrs drop into each one before the hero arrives and roll back and forth in the bottom. A bridge from crest to crest carries the hero over them. The first bridge is carved. The herds grow from one burr to three. |
| IV.6 | Landscape with the Fall of Icarus | c. 1560 | **Twist: outrun.** Burrs fall from the top of the screen onto open road, timed to land on the hero at its own pace. The dash outruns them; its mark is carved. Wells split the level: the hero hits the far rock face, drops into a low passage and starts slow again, so each stretch needs its own dash. Over a sea inlet the burr falls where the bridge is, so the dash comes at the lip. A kicker at the first well's lip clears the rock, keeps the speed, and holds a seed. |
| IV.7 | The Tower of Babel | 1563 | **Combine.** Down the tower's terraces: an umbrella, a burr to let fall into a pit before the bridge, a cap in a gallery chimney, a bridge over the herd, a burr from the sky to outrun, a well, then a cascade to outrun and one burr to shield. Nothing is carved until you have fallen. |

**How the difficulty rises.** IV.1 has a full tank and burrs that drop well ahead of the
hero. IV.2 halves the tank and doubles the burrs. IV.3 turns the reflex around: a line
drawn too early is the mistake. IV.4 asks for a precise place, under a gap 0.8 m wide.
IV.5's bridges are long, 4–6 m across a hollow, on 7 m of ink. IV.6 brings the dash back
as the answer, where the room's habit is to draw. IV.7 has nine burrs and five kinds of
answer. The stand-in player (`tools/sloppy.mjs`) finishes every level 98–100% of the time.
Over 48 tries it goes without a fall in 98% of IV.1, 73% of IV.2, 63% of IV.3, 44% of
IV.4 (the hardest, 2.0 falls a try), 81% of IV.5, 83% of IV.6 and 58% of IV.7.

**What the room taught the tools.**

- *Drop height.* A burr that lands on ink after a drop of more than about 2.5 m can be
  kicked sideways at 1.5 m/s if it lands within a centimetre of a joint between two
  pieces of a stroke. A quarter of landings did so at 3–4 m, none at 2.5 m or less. So
  burrs hang at most about 2.4 m above where the umbrella goes: about 3.4 m over the road
  for an umbrella at 1.2 m. The sky burrs of IV.6 are not meant to be shielded.
- *Timed triggers.* A burr's trigger is worked out from the pilot's run without burrs, so
  that the burr reaches hero height a set time before the hero gets there (`trigger_for`
  in the authoring scripts). The sky burrs are timed on a run without the dashes, so they
  land on a hero that does not dash.
- *Respawns.* A burr dropped before a checkpoint kept rolling, and on a long slope one came
  to rest on IV.2's checkpoint and killed every respawn. A respawn now clears the burrs
  dropped before the checkpoint's line and hangs the ones after it again. A level may not
  hang a burr past a checkpoint and drop it before (DECISIONS 41).
- *Hollows.* A burr that lands high on a hollow's far slope rolls up to the crest and sits
  where the bridge lands. The herds hang over the bottoms of the hollows.
- *Roofs.* A capped burr in a chimney can stick up through a thin roof, so IV.4's recorded
  line takes the high road over the second passage.
- *Speed.* On these slopes the dash's speed lasts many seconds. In IV.6, one dash would
  have outrun every burr in the level, so wells take the speed away between stretches.

**Seeds** reward a bolder shield or a bolder road: an arched or sagging bridge over a herd
or pit, a kicker over a well's rock, a bridge onto a roof. Every recorded solution
collects all three.

**Par.** Par is 1.15× the recorded solution, rounded up to the half second. In IV.6 and
IV.7 the recorded line takes the high road, which is faster, so par asks for it. Pilot
times and par (s): IV.1 9.3 / 11 · IV.2 12.0 / 14 · IV.3 11.2 / 13 · IV.4 11.0 / 13 ·
IV.5 13.1 / 15.5 · IV.6 15.9 / 18.5 · IV.7 11.9 / 14.

**New in this room.** Burrs (`fallers` in the level file, DECISIONS 40), with the respawn
and checkpoint rules above. The editor places a burr with F: click it, then click its
trigger. Room IV's music is in G dorian at 104 bpm, i–IV–i–bVII over the drone, like a
village dance.
