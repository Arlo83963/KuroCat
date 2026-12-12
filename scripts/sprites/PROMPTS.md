# Nano Banana prompt drafts for 小博 / 咖喱 layers

Frame contract and per-layer anchors: `src/assets/sprites/README.md`.

Model: Nano Banana 3 (`gemini-nano-banana-3`, released 2026-12-08), with layer decomposition and
transparent PNG output. Request settings: `response_format: {type: "image", mime_type: "image/png",
aspect_ratio: "1:1", image_size: "1K"}`. Add `background: "transparent"` for single-subject
outputs. Leave it unset for the decomposition call. Use `thinking_level: "high"`. The model has no
layer-name field, so the prompt numbers the layers and they come back in that order.

## Step 1: master composite (one per cat, inputs = that cat's reference photos)

> Using the attached photos of my cat as the only reference for fur color, markings, eye color and
> build, draw a single full-body **front-view, seated** cartoon of this cat sitting behind a
> keyboard (keyboard NOT drawn), both front paws resting forward at the bottom. Flat cel-shaded
> sticker style: clean dark outline, 2–3 flat tones per color, chibi proportions (big round head,
> round body), no shadow, no text. Square 1:1 canvas, cat centered: head center at 50 % / 30 %,
> eyes at 42 %/30 % and 58 %/30 %, body center at 50 % / 66 %, bottom of body at 90 %. Front legs
> come from shoulders at 38 %/56 % and 62 %/56 % down to paws at 34 %/80 % and 66 %/80 %. Tail
> curls up on the right side from a root at 70 %/80 %. Transparent background.
> {CAT_DESCRIPTION}

`{CAT_DESCRIPTION}`:
- Xiaobo: "Maine Coon, silver classic tabby with charcoal stripes and an M on the forehead, big
  white-silver neck ruff, lynx tufts on the ear tips, long plumed fluffy tail, yellow-green eyes,
  big sturdy build."
- Curry: "short-hair mackerel tabby, warm gray with a hint of orange-brown, thin parallel stripes,
  cream muzzle and chest, yellow-green eyes, pink nose, sleek medium build, thin striped tail."

## Step 2: layer decomposition (input = the Step 1 master)

> Decompose this image into separate full-canvas transparent PNG layers. Keep every element at its
> EXACT original pixel coordinates and scale. Do not re-center, enlarge, crop or redraw the
> style. Where one part hides another, inpaint the hidden fur so each layer is complete on its own.
> (1) `tail`: the tail only, including the part hidden behind the body.
> (2) `base`: head, ears, body, muzzle, nose, mouth, and the eyes with irises but NO pupils, and
>     without the two front legs (fill the chest/belly behind them).
> (3) `eyes`: only the two pupils and their white catchlights.
> (4) `leftPaw`: only the viewer-left front leg from shoulder to paw.
> (5) `rightPaw`: only the viewer-right front leg from shoulder to paw.
> (6) `overlay`: only the whiskers.

## Step 3: expression / pose variants (input = master + `base`, same canvas)

Each is a separate call with `background: "transparent"`, asking for **only the changed part** at
the exact same coordinates:

- `blink`: "Only closed eyelids for both eyes (fur-colored patch covering each eye with a curved
  lash line), same positions as the eyes in the input. Nothing else."
- `happy`: "Only happy upturned ^ ^ closed eyes with a light pink blush below each eye, covering
  the original eyes. Nothing else."
- `sleep`: "Only peaceful sleeping closed eyes plus a small 'z', covering the original eyes."
- `privacy`: "Only both front legs raised so the paws cover the two eyes. Nothing else."
- `leftPawDown` / `rightPawDown`: "Only the viewer-left (right) front leg, identical to the input
  leg but with the paw pressed flat on a key: flattened, toes spread, 2 % lower."
- `leftPawMouse`: "Only the viewer-left front leg reaching down-left from the same shoulder
  (38 %/56 %) so the paw ends at 18 %/84 %, curled as if holding a computer mouse. Mouse not drawn."

## Step 4: side poses for the standoff (inputs = photos + master for style)

> Same cat, same flat sticker style and colors, **side view facing right**, full body, on a 1:1
> transparent canvas. All four feet on a ground line at 92 % height, body centered at 47 %,
> about 80 % of the canvas wide.

- `walkA`: "...walking, legs in mid-stride (front-left and back-right forward)."
- `walkB`: "Edit the input `walkA`: keep everything pixel-identical except the legs, now in the
  opposite stride."
- `standoff`: "...in a defensive standoff: arched back, puffed-up fur, tail raised and bristled,
  ears flattened back, mouth open hissing, staring right."

## Post-processing checklist

1. Downscale every layer to 512×512 (same filter for all), and set alpha < 16 to 0.
2. Overlay `base` + `eyes` + `blink` + paws: eyes centered in sockets, `blink` hides `eyes`
   completely, paws meet the shoulders with no gap.
3. Check edges for halos and leftover checkerboard pixels.
4. Save as `src/assets/sprites/<cat>/<key>.png`, delete the matching `.svg` placeholder, then
   run the dev preview: `npx vite`, then open `index.html?mode=2d&cat=xiaobo`, and call
   `__kurocatDev2d.setCat('curry')` in the console to play the switch.

## What shipped: Seedream 5.5 pipeline (2026-12-12)

The committed PNGs were made with Seedream 5.5 on BytePlus ModelArk (`images/generations`,
`size: 2048x2048`, `watermark: false`), not Nano Banana. Seedream has no layer output and no
transparent background, so every image is drawn on flat magenta (#FF00FF) and cut afterwards:

1. **Master** (refs: the cat's photos, plus the Xiaobo master as a style-only ref for Curry):
   front seated pose, front legs straight down and apart, tail curling up on the right.
2. **Edit chain** (each an "Edit this image. Keep EVERYTHING pixel-identical ... EXCEPT ..." call
   on the previous image): `nolegs` ← master, `notail` ← `nolegs`, `nopupil` ← `notail`, and
   `blink` / `happy` / `sleep` / `privacy` ← `notail`, `reach` ← master. Side poses: `walkA` ← master as ref,
   `walkB` and `standoff` ← `walkA`.
3. **Cut:** magenta chroma key to alpha (fringe pixels de-spilled), then layers from diffs against
   `notail`: `tail` = `nolegs` − `notail`, `eyes` = `notail` − `nopupil`, eye states = diff plus a
   disc over each eye so no iris peeks out, `overlay` = thin whisker strokes. Front legs are cut
   from the master with a hand-placed polygon per leg (top edge feathered into the chest) because
   the leg diffs also catch the redrawn lower body. `leftPawDown` / `rightPawDown` stretch the leg
   5 % from the shoulder. `leftPawMouse` comes from one more edit of the master ("the LEFT front
   leg stretches long, diagonally down-left ... draw NOTHING under the paw"), cut with its own
   polygon whose first edge (the cut into the body) is feathered.
4. **Frame:** ear tips at 0.045, paw bottoms at 0.845, face centred at x 0.5 (shrunk if the tail
   would leave the box), area-resampled to 512, alpha < 16 set to 0. Side poses: feet on 0.92,
   centred at 0.47.
