# Art direction proposals

Three original directions, each rendered on the same frozen moment of play
(`art/scene.js`): the hero has just dashed off a bridge whose oldest end is melting,
passed a checkpoint, and the player is drawing a ramp up the next step. A burr hangs
over the upper platform, and the goal is in view. The level is 14 m wide at the game's
real scale (ball radius 0.25 m). Under each scene is a hero sheet: five poses, then a key
for the ink's life, the hazard, the collectible and the checkpoint.

Boards: `docs/art/garden.jpg`, `docs/art/lantern.jpg`, `docs/art/woodcut.jpg`.
They are rendered in code by `art/board.html?d=<key>`.

The same readability rules apply to all three:

- **The player's ink owns one colour.** Nothing else on screen uses it, not even the HUD
  apart from the ink meter.
- **Hazards are coded by shape and pattern, not just hue.** They are jagged or spiky and
  carry diagonal stripes, so they read for every kind of colour vision and in greyscale.
- **The rolling line is the strongest edge** in the frame: grass band (A), moonlit rim (B)
  or carved highlight (C).
- **Ink ageing is visible**, so you can see when a bridge is about to go. Each direction
  shows it in its own way.

---

## A — Garden Press (risograph print)

![A](art/garden.jpg)

- **World:** allotments, hedgerows, sheds and sunflowers, printed in four spot inks (teal,
  federal blue, yellow, fluorescent orange) on cream stock. Tints are halftone screens, and
  each ink sits a pixel off register. Overprints mix: teal over yellow prints as grass
  green.
- **Hero: Swift**, a garden snail with places to be. The shell is the ball, and its spiral
  shows the spin. The eyestalks stay upright, sweep back on a dash and go limp on a bonk.
- **Ink:** fluorescent orange, knocked out of every other plate, so it is the only hot
  thing on the page. As it melts it breaks up into the halftone screen.
- **Hazards:** federal blue (the darkest ink), jagged, with knocked-out stripes.
  **Collectibles:** leaves. **Goal:** a round burrow door, No. 7.
- **Type:** a rounded heavy sans (system font).
- **Sound idea:** bright and bouncy: plucked kalimba-like tones, woodblock percussion,
  printer-drum rhythm on menus.
- **Worlds could vary by** season (spring beds, summer, harvest, autumn rain, frost,
  glasshouse) and by a changing fourth ink.
- **Cost:** the heaviest to render. Static terrain must be pre-printed into tiles; moving
  things use a cheaper pattern-fill halftone. Feasible, but most of the work is here.

## B — Night Lantern (light in the dark)

![B](art/lantern.jpg)

- **World:** a moonlit valley in layered silhouettes: ridges, mist, tree lines, fireflies.
  Light is the only thing with colour.
- **Hero: Wick**, a paper-lantern sprite carrying its own small flame home. The bamboo
  ribs and dark caps turn with the spin. The face and flame stay upright; the flame streams
  back on a dash, gutters on a bonk and flares when rekindled at a checkpoint.
- **Ink:** cool light (cyan-white) that blooms. As it ages it thins, dims, breaks into
  dashes and throws off sparks. Warm colours belong to the hero, cool to your ink, hot
  magenta to hazards.
- **Hazards:** hot magenta rims, spiky, striped. **Collectibles:** fireflies.
  **Checkpoints:** stone lamps that light up. **Goal:** an arch of festival lanterns that
  your arrival lights.
- **Type:** a light geometric sans (system font); a thin, quiet HUD.
- **Sound idea:** soft and nocturnal: glassy bell tones and low pads, crickets. Each
  world's music adds a voice as the night goes on.
- **Worlds could vary by** the hour, which gives a campaign arc: dusk → deep night → fog →
  snow night → festival → first light at dawn for the finale.
- **Cost:** moderate. Glows become pre-rendered sprites (no per-frame blur), the terrain is
  cached in tiles, and ink glow is a few additive strokes. This is the cheapest way to make
  the ink line the most legible thing on screen.

## C — Woodcut (carved and printed)

![C](art/woodcut.jpg)

- **World:** a countryside printed from carved blocks: a black key block whose light is
  what the gouge took away, a pale slate block for the distance, and cream paper with wood
  grain and starved ink showing.
- **Hero: Roly**, a pill bug who would rather roll than walk. Its plates and the seam where
  it tucks in turn with the spin, and one eye peeks out of the seam. Knocked flat, it shows
  its legs.
- **Ink:** vermilion, the one red block on the press. As it wears it thins and chips into
  pieces.
- **Hazards:** black, jagged, with carved stripes. **Collectibles:** seeds.
  **Checkpoints:** carved posts with banners. **Goal:** a hollow log.
- **Type:** a slab serif (system font).
- **Sound idea:** wooden and percussive: marimba, frame drum, plucked strings, the knock
  of a press.
- **Worlds could vary by** swapping the second block's colour per world (slate, moss,
  ochre, plum, rust, ice) while black and red stay.
- **Cost:** low to moderate. Everything is opaque shapes and cached tiles. The strongest
  contrast of the three; the risk is that it feels austere over 40+ levels.

## Recommendation

**B, Night Lantern.** Light ink on a dark world makes the one thing the player controls
the most legible thing on screen. The three-way warm/cool/hot coding also maps onto
hero, ink and hazard without leaning on hue alone. The hour-of-night arc gives the six
worlds an order you can feel. **C** is a close second if you'd rather have something
bolder and more graphic. **A** has the most charm, but it costs the most to render and
its ink competes with a busier page.

## Names for the game

None of these has been checked for trademarks or store listings yet.

- **Make Way**: the hero never stops, so you make the way.
- **Fadeline**: every line you draw is on its way out.
- **Brief Bridges**: what you build, and how long it lasts.
- **Rollwright**: a wright of roads for something that only rolls.
- **Three Seconds of Ink**: the rule, as a title.

Hero-led titles also work with the matching direction: *Swift*, *Wick's Way Home*, *Roly*.
