# Room III — Paul Cézanne: Steps

Rooms I and II are about gaps and speed. Room III is about height. The ground climbs in
steps, and a step is a wall the hero cannot roll up. A ramp drawn against it, rising to
just above the top, carries the hero over. A short step needs only the ramp, and the
hero's own speed does the rest. A tall one needs the ramp and a dash at its foot, and the
dash flings the hero well past the top. Steering that fling becomes the room's real
subject. Each backdrop is a woodcut after one of Cézanne's paintings of Provence, built
from his flat planes of colour as cut blocks, from Gardanne to Mont Sainte-Victoire seen
from his last studio.

| # | Level | Painting | What it asks |
|---|---|---|---|
| III.1 | Gardanne | 1885–86 | **Introduce.** Down a hill to two small steps, then a drop to two tall ones. The first ramp is carved from the start, and so are the first tall step's ramp and its dash mark. The risers have no thorns. A ramp that ends too low leaves the hero resting against the step; Backspace (or "Last checkpoint") is the way out. The tall steps stand 9 m apart, so the fling from the first lands before the ramp of the second. |
| III.2 | Bibémus Quarry | c. 1895 | **Develop: the rhythm, with thorns.** Every riser now has a thorn strip, so a ramp that ends low kills. Small, tall, small, tall: ramp, ramp and dash, ramp, ramp and dash. A long slope halfway gives the speed back for one more small step and a 2 m wall. |
| III.3 | Mont Sainte-Victoire with Large Pine | c. 1887 | **Twist: steps with a gap in front.** Four ravines, each to a higher ledge. A kicker, a short ramp at the lip, throws the hero across. The 3.0 m and 3.2 m ravines take a plain kick; the 3.5 m and 5 m ones need the dash as well. The tank holds 4 m, so the widest cannot be bridged. The first kicker and its dash are carved. |
| III.4 | The Bay of Marseilles, Seen from L'Estaque | c. 1885 | **Twist: a low roof.** Three thorny eaves hang over four of the steps, 0.8–1.1 m above the arc a good ramp gives. A ramp that is too steep, or a dash where none is needed, throws the hero into them, so the ramps must be long and low. The first eave's ramp is carved. |
| III.5 | Château Noir | 1903–04 | **Twist: one dash per wall.** Walls in pairs: a low stage and a tall one, a tall and a low, then two tall ones with a 15 m shelf between them. The dash takes a second to come back, so which stage gets it is the question. The answer is carved for the first pair: ramp the low stage, dash the tall one. A bold player can dash the low stage instead and ride the speed over the tall one, which is faster. |
| III.6 | Pines and Rocks | c. 1897 | **Develop: two roads.** Rocks hang over a valley. The high road crosses them with a bridge, a kicker and another bridge, and all three seeds are up there. The low road below is slower, and a hero who falls off the rocks lands on it rather than dying. Only the first low step keeps its thorns, right under the first kick, so a missed kick is a quick retry rather than a hero stuck against a step. The high road takes 9.0 s and the low one 12.6 s. Par is 10.5 s, so only the high road makes it. The bridge onto the rocks is carved. |
| III.7 | Mont Sainte-Victoire Seen from Les Lauves | 1902–06 | **Combine.** Down from the summit into a Room II brake: a wall in front of a thorn face, then the passage under the rock. Next comes a ramp step and a ramp-and-dash step, a Room I pit to bridge and a kicker over a ravine. A low and tall pair climbs to the goal on the summit. No line is shown until you have fallen. |

**How the difficulty rises.** The tall steps grow from 1.5 m to 2.0 m. The thorns come in
at III.2, so from then on a ramp that falls short is a fall rather than a pause. III.3
takes most of the ink away. III.4 punishes too much height and III.5 too little dash.
III.6 asks for nerve: the safe road is there, but it cannot make par. The stand-in
player (`tools/sloppy.mjs`, hand errors of about 5 cm, reactions up to 0.4 s late)
finishes every level 96–100% of the time. Over 48 tries it goes without a fall in 56–69%
of them, except on III.6 (48%) and III.5, the hardest at 31%. III.7 is the longest level of the room,
17.9 s with five kinds of obstacle, rather than the most exacting.

**What the room taught the tools.** A fling is long, about 5 m after a ramp and a dash.
So a step needs a landing before the next ramp: when the hero lands on a ramp, the
landing takes its speed. Two tall steps close together also collide with the dash's
cooldown. Several first drafts failed that way and were spaced out. The guide ramps end
7 cm above the step rather than on it, because that is where a person aims, and a hand
that ends a little low then still clears the corner. Most goals sit next to the end wall,
because the last fling of a level tends to carry over a goal placed short of it.

**Seeds** sit at the top of a fling, where the right ramp and dash carry the hero. On
III.4 they sit under the eaves, on the low arc. Every recorded solution collects all
three.

**Par.** As before, par is 1.15× the recorded solution, rounded up to the half second.
Pilot times and par (s): III.1 8.3 / 10 · III.2 10.6 / 12.5 · III.3 9.2 / 11 ·
III.4 8.8 / 10.5 · III.5 12.1 / 14 · III.6 9.0 / 10.5 · III.7 17.9 / 21.

**New in this room.** A checkpoint can hand back the run-up (`vx`, DECISIONS 35):
Room III's checkpoints stand on flat ledges before kickers and tall steps, where a
standing start could not go on. A stroke that starts a few centimetres above the ground
now starts on it (DECISIONS 36). Room III's music is in C with a raised fourth, at 92 bpm,
over bass roots that climb in fifths.
