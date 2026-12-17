# The Print Room — four bonus plates

The six rooms each teach one idea. The Print Room is where they meet. Its four plates
hang behind seeds, not behind finished levels: ★1 opens at 20 seeds, ★2 at 40, ★3 at 60
and ★4 at 80. The rooms hold 126 seeds in all, so the last plate opens well before a
player has every seed (DECISIONS 49). Each backdrop is a two-ink woodcut after a print
rather than a painting, and the completion label says so. The room has its own music in
D minor.

Every plate has two real ways through. The safe route uses the answers the rooms taught:
bridge, brake, ramp and dash, umbrella, tick a switch. The bold route takes a bigger line
or a dash at the right moment, skips part of the road, and passes the seeds. Par is set
from the bold route, so a par seal means taking it.

| # | Plate | Print | What it asks | Ink | Safe / bold route | Par |
|---|---|---|---|---|---|---|
| ★1 | The Rhinoceros | Dürer, 1515 | **Rooms I–III.** A pit, a steep drop into a low passage under a thorned rock, then a second pit. The safe route brakes against a wall at the bottom of the drop and rolls under the rock. The bold route dashes along the top and kicks off the edge of the drop, over the rock and its thorns. | 4.5 m | 15.1 s / 9.1 s | 10.5 s |
| ★2 | The Three Trees | Rembrandt, 1643 | **Rooms IV–V.** Three burrs fall in a gale, and a ditch in the road keeps them off it. An updraft rises from a pit to a dyke. On the dyke a burr is waiting. Then a gap under a downdraft and a river in a tailwind. An umbrella against the gale, a kick into the updraft, an umbrella tilted back so the burr rolls off behind, a bridge that dips under the downdraft, a kick over the river. | 4.5 m | 19.9 s / 18.6 s | 21.5 s |
| ★3 | The Drawbridge | Piranesi, 1761 | **Room VI with I–III.** One lever plate works two floors. The first stands only while the lever is held, the second drops while it is held. The road between them rises, so a rising line holds the hero in the air until the second floor is back. Down a stair, the fall past a sign opens the portcullis under a thorned rock, and the hero brakes before the thorns. The last drawbridge stands while a plate beyond it is held: tick ink on the far plate. The bold route kicks off the top of the stair, over the rock. | 3.5 m | 16.0 s / 9.1 s | 10.5 s |
| ★4 | Melencolia I | Dürer, 1514 | **Every room.** A burr falls over the first pit: an umbrella, then a bridge. Next is a step in a headwind under a thorned lintel. The ramp has to be steep enough to climb the step and low enough to keep the hero under the thorns. A stair goes down to a thorned face. Falling past a sign opens the portcullis under it, after the brake. Last, a river in a tailwind, crossed with a kick. The bold route dashes and kicks over the first pit before the burr lands. It takes a gentler ramp at the step, because the hero comes in fast, then dashes and kicks off the stair, over the rock. | 3.5 m | 15.8 s / 8.6 s | 10 s |

**How the difficulty rises.** ★1 has 4.5 m of ink, and its safe route is the World 2
brake. ★2 keeps 4.5 m but asks for a different answer to every gust and burr. ★3 cuts the
tank to 3.5 m and adds switches that work against the player. ★4 keeps 3.5 m and asks
for everything at once. The lintel caps the speed a dash and a kick can give, so the bold
route there takes a gentler line, not just a bigger one.

The stand-in player (`tools/sloppy.mjs`, 48 tries) finishes every plate on almost every
try. On the bold route, the share of tries with no fall is:

| Plate | Bold route, no-fall tries | Safe route, no-fall tries |
|---|---|---|
| ★1 | 98% | 90% |
| ★2 | 63% | 50% |
| ★3 | 50% | 31% |
| ★4 | 10% (98% finish) | 63% |

★1's bold route is easier than its safe one: the high road skips the brake, which a
sloppy hand misses. On ★3 and ★4 the bold route is the hard one. ★4's stand-in falls
mostly at the thorned face, where a late dash or a short kick puts the hero into the
thorns instead of over them.

**What the room taught the tools.**

- *Routes that branch, not just seeds that sit off the line.* The authoring scripts can
  tie a guide to a set of seeds (`with` takes a list) or drop it when a seed is used
  (`skipwith`). ★3 has a dash that only the kick-and-higher-rise route needs. ★4 has a
  gentler step ramp that only the fast pit route needs. Every combination of seeds is
  run and wins, and each seed route collects its own seed and no other.
- *A ceiling caps speed.* A dash and a kick can carry the hero over two sections at
  once. In ★4 that skipped both the stair and the rock. The thorned lintel over the step
  stops that flight. Speed still pays later in the level, on the stair kick.
- *Land before the water.* A hero coming off the high road at full speed arcs too steeply
  to reach a far bank. ★4's river sits far enough past the rock that the high road lands
  on the road first and kicks from there, like the safe route.

**Seeds.** ★1: an arched bridge over the first pit, the high road over the rock, a kick
over the last pit. ★2: a kick into the updraft, a dip under the downdraft, a high kick
over the river. ★3: a kick over the first drawbridge, a higher rise before the second,
the high road over the vault. ★4: a dash and kick over the burr's pit, the high road
over the rock, a high kick in the tailwind. Every recorded solution collects all three.
