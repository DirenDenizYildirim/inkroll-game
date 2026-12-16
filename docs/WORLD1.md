# Room I — Vincent van Gogh: Bridges

Room I teaches the first verb, the bridge, then the second, the dash. Each level's
backdrop is a woodcut after one of Van Gogh's paintings, from the drawbridge at Arles to
The Starry Night.

| # | Level | Painting | What it asks |
|---|---|---|---|
| I.1 | The Langlois Bridge at Arles | 1888 | **Introduce.** A slow roll toward a 1.3 m pit with an arched dotted line carved over it and a ghost nib tracing it. Two more pits, of 1.9 and 2.5 m, come without the line. Every seed sits just above a bridge, so the second lesson is "your line can arch". |
| I.2 | Wheatfield with Crows | 1890 | **Develop: rhythm.** Seven pits of 1.3–2.8 m on one long slope, a beat apart. The ink tank holds 8 m here and refills at 2.5 m/s, so one long line across everything runs dry. Short lines on the beat keep up. There is a 0.5 m pillar between two pits (one arch over both carries the seed), and the far side of one pit is lower, so a level line and a drop catch a seed in the air. |
| I.3 | The Sower | 1888 | **New verb: dash.** The level opens in a valley the hero cannot climb out of, which is safe: nothing kills it there. Chevrons carved on the floor say "dash". The dash carries it over a tall hill. Then come ramp-bridges up to a higher bank, one that needs a dash on the ramp, and a kicker ramp plus a dash that throws the hero up to a seed. |
| I.4 | Bridge in the Rain | 1887 | **Twist: ink is temporary.** Pits of 3, 4.5 and 7 m. A line fades 3 s after it is drawn, so a 7 m span drawn too early is gone before the hero is across. Then 12 m of pit with one rock in it: two spans, with refill time in between. Or a dash off the rock flies the second gap entirely, past a seed. |
| I.5 | Café Terrace at Night | 1888 | **Twist: up and down.** Stepping stones over thorns, each higher or lower than the last. Down-bridges are free speed. Up-bridges need the speed the down-bridges gave, and the big one needs a dash, which launches the hero high over the next table. |
| I.6 | Starry Night over the Rhône | 1888 | **Twist: speed.** A long quay descent on an 8 m tank. The hero reaches 6 m/s, so pits of up to 4 m arrive every second and lines must be drawn early. The last pit's bank is higher: an arch at speed. |
| I.7 | The Starry Night | 1889 | **Combine.** Rhythm pits, then a 7 m span, then a choice. The low route crosses stepping stones (up, down, dash-up). The high route needs a ramp drawn off a small rock and a dash up onto a ledge under the swirls: harder, but it holds two seeds and is faster. The fast descent to the goal follows either way. |

**How the difficulty rises.** The pits widen from 1.3 m to 7 m. The time between pits
shrinks from about 5 s to about 1 s, and the hero's speed rises from 2 to 6 m/s. The
lines change shape: flat, then arched, then ramped, then ramped with a dash. The ink
tank shrinks to 8 m in I.2, I.3 and I.6, where the pits are many rather than wide. Only
the two first lessons show their line from the start (the first bridge in I.1, the first
dash in I.3). Elsewhere a hint line appears after three falls in the same stretch, so
being stuck never lasts long, but the level is yours to read first. The long levels
have three checkpoints, the short ones two or three.

**After the first playtest** (the slice was "a bit easy"): the short pits were widened
(I.1, I.2, I.3, I.6 and the rhythm pits of I.7), the always-on hints in I.4 and I.7 were
removed, the hint threshold went from two falls to three, I.4–I.7 lost a checkpoint each,
three levels got a smaller tank, and par was tightened from about 1.3× to 1.15× the
recorded solution. The high route in I.7 was also rebuilt: its ramp used to succeed or
fail on 10 cm of timing, which reads as luck rather than difficulty. The ledge is now
0.4 m lower and the ramp a smooth curve, so it works over a 1 m window and pays off.
`tools/difficulty.mjs` and `tools/sloppy.mjs` measure the levels (see the README).

**Seeds** (three per level) sit where a bolder line than needed reaches them: above an
arch, on a dash flight, or on the high route. Every recorded solution collects all three,
which proves each one is reachable.

**Pilot times and par** (s): I.1 14.2 / 16.5 · I.2 13.4 / 15.5 · I.3 9.2 / 11 ·
I.4 16.0 / 18.5 · I.5 10.7 / 12.5 · I.6 10.0 / 12 · I.7 13.9 (high route) / 16.
