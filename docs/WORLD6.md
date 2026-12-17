# Room VI — Johannes Vermeer: Switches and doors

The first five rooms put things in the hero's way. Room VI puts in things that answer
back. A switch is a box that is on while the hero, a burr or any piece of ink touches
it, and for its `hold` after. A door is a solid box, open while one of its switches is
on, or with `closes`, shut while one is on (DECISIONS 47). A plate on the road is pressed
in passing. A sign hung out of reach is pressed by a line drawn through it. A burr that
settles on a plate holds it down for good. Laid flat, a door is a floor: a trapdoor that
drops, or, with `closes`, a floor that stands only while its switch is held. A door and
its switches share a carved sign: circle, square, triangle, diamond or cross, struck
through where the switch shuts the door. So the link reads by shape, not colour. Each
backdrop is a two-ink woodcut after one of Vermeer's rooms or streets in Delft.

| # | Level | Painting | What it asks |
|---|---|---|---|
| VI.1 | View of Delft | c. 1660–61 | **Introduce.** A plate opens the gate just past it. A plate in a hollow holds its gate open only for a moment: the hero has to dash up out of the hollow to reach the gate in time. A well takes the dash's speed away. A pit to bridge before a plate. Down the last hill one plate works three gates, and the last is too far without a dash. The first dash and the pit's bridge are carved. Six metres of ink. |
| VI.2 | The Little Street | c. 1658 | **Develop: switches pressed with ink.** Signs hung over the street open the gates beneath them, so the player ticks a line through each. One line through two signs opens two gates. A plate sits at the bottom of a pit, so the bridge has to sag low enough to touch it. The last sign hangs low, just past its own gate, so the line reaches beyond the bars. 4.5 m of ink. |
| VI.3 | The Milkmaid | c. 1658 | **Twist: switches that work against you.** A plate drops the trapdoor ahead of it. Hop the hole, or bridge it and find what lay under the floor. A pit too wide for 3.5 m of ink has a floor that stands only while its sign is pressed: tick the sign as you go over. Then a plate that shuts a gate. Roll over its partner plate, then arch a line over the shutting plate so you never touch it. Nothing is carved. |
| VI.4 | Woman Holding a Balance | c. 1664 | **Twist: burrs as weights.** A burr at rest on a plate holds it for good. One burr drops into a cradle in the road and opens its gate on its own, and the cradle is still a hole to bridge. A second burr lands past its cradle, and a tilted line sends it back in. A third hangs over a pan on a shelf whose plate drops the trapdoor ahead. Hold it off with an umbrella, or let the floor go and bridge the pit. |
| VI.5 | The Astronomer | 1668 | **Develop: holds as clocks.** A plate opens the gate ahead and, for the same moment, drops the floor of the pit past it. A rising line slows the hero until the floor is back. A plate with a short hold works a gate far down the road, and ink laid on the plate keeps it pressed three seconds longer. A sign opens the last gate but drops the floor in front of it: tick it once across, and the floor is back before you reach it. |
| VI.6 | Girl with a Pearl Earring | c. 1665 | **Twist: switches in the wind.** A crosswind blows the burr meant for a shelf's pan past it, and a stroke at the pan's lip catches it. A steady headwind between a plate and its gate outlasts the plate's hold: ink the plate, or dash into the wind. A gust rocks a burr in a bowl off its plate and back, so the last gate swings open and shut. Time it, or prop the burr with a line. |
| VI.7 | The Art of Painting | c. 1666–68 | **Combine.** A step with its plate on top (ramp and dash). A floored pit that stands only while its sign is pressed, with a burr dropping over it (umbrella, then tick the sign). One plate works three gates down a long slope against a headwind: keep ink on the plate, or dash. A last pit whose plate lies under its far rim, pressed by a sagging bridge. |

**How the difficulty rises.** VI.1 has six metres of ink and carves its first dash
and its bridge, and every switch in it is a plate the hero rolls over. VI.2 cuts the
tank to 4.5 m and moves the switches out of reach, so the line has to go through them.
VI.3 cuts it to 3.5 m and turns switches against the player: a trapdoor, a floor that
needs holding, a plate to avoid. VI.4 adds burrs as weights the player has to steer.
VI.5 makes the hold a clock that the player can stretch with ink. VI.6 adds wind, so a
switch that was steady starts to flicker. VI.7 asks for every answer of the room on the
longest road so far.

The stand-in player (`tools/sloppy.mjs`, 48 tries) finishes every level on every try.
The share of tries with no fall is:

| Level | No-fall tries |
|---|---|
| VI.1 | 71% |
| VI.2 | 69% (mostly stuck at the hidden sign) |
| VI.3 | 63% |
| VI.4 | 79% |
| VI.5 | 69% |
| VI.6 | 69% |
| VI.7 | 50% |

VI.4 scores highest because its burrs do much of the pressing. It is a puzzle more than
a test of hand: once the player sees that a burr in a cradle opens the gate, the rest
follows.

**What the room taught the tools.**

- *Floors are doors.* A door that lies flat across a pit is a floor. Its top edge is
  level whatever the road's slope. A plain door is a floor that drops while its switch
  is on. A `closes` door is a floor that stands only while its switch is on. Room VI
  uses both, and the carved sign shows which: struck through for a floor that needs
  holding. VI.5 has a floor that drops while the hero is held back by a rising line, and
  then returns.
- *Burrs and checkpoints.* A respawn clears the burrs dropped before the checkpoint
  (DECISIONS 41). So a checkpoint never sits between a burr's drop and the plate it must
  press, when a gate before the checkpoint needs that plate. VI.4 has one checkpoint for
  this reason. VI.6's second burr drops after its checkpoint.
- *Ink presses everything.* Any switch a burr or the wind is meant to work can also be
  held with a line, so a player is never stuck waiting on physics to go their way.
- *Steady wind, not gusts, between a plate and its gate.* In VI.6 a gusting headwind
  made the seed routes hang on the wind's phase, which the player cannot read in time. A
  strong one blew the hero back to the start. A steady −2.5 m/s² headwind is a clear rule:
  it outlasts the hold, so ink the plate or dash.
- *The bowl.* A burr rocked by a gust in an open bowl is thrown out. VI.6's bowl has a
  tilted floor and a vertical back wall, so the gust rocks the burr off its plate and the
  slope brings it back.

**Seeds** reward bolder lines through the doors. VI.1 has a kick off the first hill, a
kick before the hollow's gate and an arched bridge over the pit. VI.2 has a kick before the first
gate, a deeper sag over the pit and a ramp that presses the hidden sign. VI.3 has a sag-dip into the
trapdoor's pit, a kick at the floored pit's lip and an arch over the shutting plate.
VI.4 has an arch over the first cradle, a kick under the shelf and a dip into the
trapdoor's pit. VI.5 has a steeper ramp, a kick over the long gate road and a kick at
the last floor. VI.6 has three kicks: past the shelf, into the headwind and after the last gate. VI.7 has a kick at the floored
pit's lip, an early dash down the long slope and a dip with an upturned end at the last
pit. Every recorded solution collects all three.

**Par.** Par is 1.15× the recorded all-seed solution, rounded up to the half second.
Pilot times and par (s): VI.1 16.0 / 18.5 · VI.2 15.4 / 18 · VI.3 13.8 / 16 ·
VI.4 13.4 / 15.5 · VI.5 15.5 / 18 · VI.6 11.4 / 13.5 · VI.7 17.0 / 20. Some seeds cost
time: VI.2's, VI.4's and VI.5's seed routes are slower than their base routes, so par
there leaves room for the bolder line.
