# Room V — J. M. W. Turner: Wind

Rooms I–IV give the player things to answer: a pit, a slope, a step, a burr. Room V adds
something that changes the answers. Wind boxes push the hero and the burrs, never the
ink (DECISIONS 44). A headwind eats a run-up, a tailwind stretches a kick, an updraft
lifts, a downdraft presses down. The verbs stay the same. What changes is which one fits
and where it goes. Wind is drawn as carved streaks drifting downwind. Each backdrop is a
woodcut after one of Turner's storms, from the Bridgewater sea piece to the Great Western
Railway.

| # | Level | Painting | What it asks |
|---|---|---|---|
| V.1 | Dutch Boats in a Gale | 1801 | **Introduce.** First a gentle headwind on a downhill, so the player feels it. Then a strong one up a rise out of a valley. The dash at the bottom is carved; miss it and the valley rolls the hero back to try again. A gusting headwind on the flat follows, and the dash goes in its lull. At the end a tailwind carries a kick over a wide pit. Full tank. |
| V.2 | Calais Pier | 1803 | **Develop: kick or bridge.** Five gaps on 4 m of ink. A tailwind carries a carved kick over a gap too wide to bridge. Over the next gap a headwind cuts a kick short, so that one is a bridge. A headwind on the next approach eats the run-up: dash through it, then kick. A tailwind and the dash's speed carry a second kick over an 8 m gap. The last landing has a headwind over it, so the bridge has to be drawn from wherever the kick left the hero. |
| V.3 | Snow Storm: Hannibal and his Army Crossing the Alps | 1812 | **Twist: brakes in a storm.** The storm blows down the valley, so the hero comes off every slope fast, and a wall stops it short of a thorn face. The walls must reach down into the hole: a short one lets the wind push the falling hero under it into the thorns. In each passage below, the same wind starts the hero rolling again. The third passage is different: there a headwind holds the hero in the hole, and a dash gets it out. |
| V.4 | The Burning of the Houses of Lords and Commons | 1834 | **Twist: wind that lifts.** Columns of hot air stand over fire pits, each leaning a little downwind. Ride the first. In the second, a carved wall stops the hero so it rises past a burning face. A carved kick throws the hero up into a third column that starts above the road. The last column would lift the hero into the burning beams, so a carved roof holds it down. A bridge from the third column's flight onto the beams is the high road. |
| V.5 | The Fighting Temeraire | 1839 | **Develop: wind that presses down.** A downdraft makes the hero heavy. Over the first gap a kick falls short, so it is a carved bridge. On a climb under a downdraft the hero stalls, so it needs a carved dash. The tug's smoke is an updraft that lifts the hero onto a shelf. The last gap rises, then presses: bridge from the top of the lift, before the downdraft. |
| V.6 | Snow Storm – Steam-Boat off a Harbour's Mouth | 1842 | **Twist: burrs in the gale.** The road runs low along the piers, under a gale blowing aloft. Burrs hang up in the gale, and a burr does not land under where it hangs but downwind of it, so the umbrella goes there. The first umbrella is carved. Bridges between the piers come in between the umbrellas. Over the last pier, two burrs hang at different heights, so they land at different places, and one umbrella covers both. |
| V.7 | Rain, Steam and Speed – The Great Western Railway | 1844 | **Combine.** Each wind comes with an earlier room's answer. A bridge under a downdraft, then an umbrella downwind of a burr in the gale. A wall at the foot of a slope the storm hurries the hero down. A column of steam to ride. On a rise into a headwind, rain falls: a dash and an umbrella together. Last, a kick the tailwind carries over the river. Nothing is carved until you have fallen. |

**How the difficulty rises.** V.1 has a full tank and asks only for dashes and one kick,
and its marks are carved. V.2 cuts the tank to 4 m and makes the player choose kick or
bridge by reading the wind. V.3 asks for brakes whose height depends on the wind. V.4 and
V.5 turn the wind vertical: the player has to judge where a column will carry the hero,
and where a downdraft will drop it. V.6 puts burrs in the wind, so the landing point is
no longer under the burr. V.7 asks for six answers in fifteen seconds, eight with the seeds. The stand-in
player (`tools/sloppy.mjs`) finishes every level on every try. Over 48 tries, the share
of tries with no fall is 65% in V.1, 46% in V.2 (the hardest: on 4 m of ink a smudged
bridge comes up short), 92% in V.3, 71% in V.4, 75% in V.5, 67% in V.6 and 73% in V.7.
V.3 is a puzzle more than a test of hand. Once the player knows the wall reaches down,
it is easy, and the stand-in always draws it the recorded way.

**What the room taught the tools.**

- *Columns.* An updraft carries the hero to the top of its column, however fast the hero
  came in. So a column's top must be above the ledge beyond it, and the column must reach
  about 0.8 m over the ledge, so that a hero which stalls inside still drifts onto it. A
  fast hero crosses a column before it has risen much; a slow one rises further. That
  makes a wall in a column (V.4) or a steep kick into one (V.7) a real choice. In V.7 the
  kick carries the hero through the steam without touching the far face, and saves about
  two seconds.
- *Burrs in wind.* In a tailwind a burr is blown ahead of the hero and lands on the
  hero's own bridge or kick. Room V hangs burrs only in headwinds. A headwind burr that
  hits an umbrella is blown back over the hero's head, which looks right and is harmless
  once the umbrella has done its job.
- *Walls in a tailwind.* A falling hero is still pushed downwind, so a wall that ends
  above the bottom of a thorn face lets the hero slide under it into the thorns (V.3).
  V.7's brake is a variant: the wall ends higher than the passage roof, so the hero drops
  below it and rolls straight into the passage without waiting for the wall to fade.
- *Respawns.* A respawned hero meets the wind at the checkpoint's speed. Checkpoints carry
  a `vx` wherever a standing start could not beat the next wind. Dash marks sit after the
  checkpoint, so they fire again after a respawn. V.4's roof guide is guarded with
  `below`, so the base route and the high road can share it.
- *The stand-in in wind.* Blown back past a dash mark by a headwind, it dashes again, as
  a person would. Rocking for eight seconds without getting any further counts as a fall,
  like the two-second stuck rule (DECISIONS 45).

**Seeds** reward bolder lines and higher roads. Kicks throw the hero higher into a
headwind or over a tailwind gap (V.1, V.2, V.7). Arched bridges cross headwinds (V.2,
V.6). A kick at the lip comes before a taller wall (V.3, V.7). An early dash gets the
hero out of a hole (V.3). In V.4, a wall inside a column rises higher, a dash goes into
a column, and a bridge leads onto the beams. In V.5, a V-bridge passes under a downdraft
and a kick goes off the top of a step. V.6 has a kick over the last pier in the gale,
and V.7 a steep kick through the steam. Every recorded solution collects all three.

**Par.** Par is 1.15× the recorded solution, rounded up to the half second. Pilot times
and par (s): V.1 8.4 / 10 · V.2 9.4 / 11 · V.3 19.0 / 22 · V.4 17.6 / 20.5 ·
V.5 15.8 / 18.5 · V.6 10.2 / 12 · V.7 15.6 / 18.
