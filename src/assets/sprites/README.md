# Built-in layered 2D cats: 小博 (Xiaobo) & 咖喱 (Curry)

Loaded by `src/builtinSprites.ts` and rendered by `src/plazaSprite2dRenderer.ts` (seated at the
keyboard) and `src/spriteHandover2d.ts` (cat-switch standoff). For each layer key the loader picks
`<key>.png`, then `<key>.webp`, then `<key>.svg`. The committed `.png` files are the final art,
generated with Seedream 5.5 (BytePlus ModelArk) from private reference photos of the real cats
and cut into layers on a shared canvas (see `scripts/sprites/PROMPTS.md`). The old `.svg`
placeholders can be regenerated with `scripts/sprites/gen-placeholders.mjs` if needed. Reference
photos are private and never committed.

The generated legs sit closer together than the generic layout below, so the per-cat pivots
(tail root and leg shoulders) live in `LAYER_RIG` in `src/builtinSprites.ts`. Update them there
whenever a layer is redrawn.

## Frame contract (all layers)

- **Size:** square RGBA PNG, **512×512** (generate at 1:1 1K and downscale). Background fully
  transparent. Treat alpha < 16 as 0 and leave no halo or checkerboard.
- **One shared canvas:** every layer is drawn into the same box at the same scale. Never crop,
  re-center or rescale a single layer. Each part stays where it sits in the full composite.
- **Front view, seated, facing the viewer.** "Left" means viewer-left.
- **Keyboard line:** the keyboard covers everything below **y ≈ 0.76** (≈ 390 px) of `base`/`tail`.
  Paws are drawn *on top of* the keyboard.

Coordinates below are fractions of the box (x right, y down):

| Layer | Content | Key positions |
| --- | --- | --- |
| `base` | Body + head + ears + muzzle/nose/mouth. Irises are drawn in, with **no pupils**. No front legs. | head center (0.50, 0.30), head ≈ 0.40 wide; eyes at (0.42, 0.30) and (0.58, 0.30); body center (0.50, 0.66); bottom ≈ 0.90 |
| `eyes` | **Pupils + catchlights only** (the renderer shifts them ±2 % to follow the cursor). | same eye centers as `base` |
| `blink` | Closed eyelids (fur patch over each eye + lash line). Must fully hide `eyes`. | eye centers |
| `happy` | Happy `^ ^` eyes + light blush, covering the eyes. | eye centers |
| `sleep` | Sleepy closed eyes (+ small "z"). | eye centers |
| `privacy` | Both front paws raised over the eyes (the cat covers its eyes). | paws centered on the eyes |
| `overlay` | Whiskers / front fur highlights drawn over the face. Optional. | — |
| `tail` | Tail only, coming out from behind the body on the viewer-right side. | **pivot (0.70, 0.80)** (tail root). The renderer swings it ±9° |
| `leftPaw` | Viewer-left front leg, from shoulder down to the paw resting on the keys. | shoulder **pivot (0.38, 0.56)**, paw ≈ (0.34, 0.80) |
| `rightPaw` | Mirror of `leftPaw`. | shoulder **pivot (0.62, 0.56)**, paw ≈ (0.66, 0.80) |
| `leftPawDown` / `rightPawDown` | Same leg pressing a key: paw flattened, toes spread, ≈ 2 % lower. | paw ≈ (0.34/0.66, 0.83) |
| `leftPawMouse` | Viewer-left leg reaching down-left to hold a mouse just outside the box. | shoulder pivot (0.38, 0.56), paw ≈ (0.18, 0.84) |

Side-view poses for the standoff (same 512 canvas, cat **facing viewer-right**, all four feet on
**y ≈ 0.92**, body centered at x ≈ 0.47, about 0.80 of the box wide):

| Pose | Content |
| --- | --- |
| `walkA` | Walking, legs in stride A. |
| `walkB` | Walking, the opposite stride. Must stay pixel-aligned with `walkA`, with only the legs (and a little tail) changing. |
| `standoff` | Face-off: arched back, puffed fur, tail up and bristled, ears flattened, mouth open (hissing). |

## Look

Flat cel-shaded sticker style that sits next to KuroCat's existing 2D characters: clean dark
outline (≈ 5 px at 512), 2–3 flat tones per color, no painterly texture, no drop shadow,
chibi proportions (big head, round body).

- **小博 Xiaobo:** Maine Coon, silver classic tabby (cool silver-gray with dark charcoal stripes
  and an "M" on the forehead). Big white-silver ruff/mane around the neck and chest, lynx tufts
  on the ear tips, long fluffy plumed tail, yellow-green eyes, large build.
- **咖喱 Curry:** short-hair mackerel tabby, warm gray with a hint of orange-brown, thin parallel
  stripes, light cream muzzle/chest, yellow-green eyes, pink nose, sleek medium build, thinner
  striped tail.

## Native 2D extras (`anchors` + `features`)

Any `sprite_2d` spec (built-in or a Skin Plaza package) can opt into KuroCat's native 2D extras.
Both fields are optional; a skin without them renders exactly as before (classic behavior).

```jsonc
"anchors": {
  "head": { "x": 0.5, "y": 0.333, "width": 0.39 },  // eye line + head width: hats, glasses, crown, straw hat
  "neck": { "x": 0.505, "y": 0.455, "width": 0.3 }, // collar line: neckwear, collar + bell name tag
  "leftPawTip": { "x": 0.463, "y": 0.822 },         // resting paw tips: fishing rod grip & catch hug
  "rightPawTip": { "x": 0.568, "y": 0.824 }
},
"features": { "accessories": true, "collar": true, "fishing": true, "headset": true }
```

- `accessories` / `headset` need `anchors.head` (neckwear also needs `anchors.neck`). Worn items are
  scaled by `head.width` against the parametric 2D cat's head and follow the sprite's body motion.
- `collar` needs `anchors.neck` (menu "项圈铃铛": strap, bell and the little fish name tag).
- `fishing` needs both paw tips: the sprite sits in the 2D sailboat behind the gunwale and its
  `leftPaw` / `rightPaw` layers swing from the shoulder pivots to the rod grip and reel crank.

## Mix-and-match outfits (`outfits`)

`outfits` lists wearable parts, each drawn on the same 512 box as the body layers:

| slot | drawn | notes |
| --- | --- | --- |
| `top` | over `base`, under the face | optional `sleeves.left/right/leftMouse` follow `leftPaw(Down)`, `rightPaw(Down)`, `leftPawMouse` with the same pivot, swing and stretch |
| `head` | over the face (over the raised paws in the privacy pose) | hidden while the golden crown / Santa hat is on |
| `neck` | over the face | hides the collar name tag while worn |
| `tail` | with the `tail` layer's swing | |

The viewer picks one part per slot in the menu (换装搭配); the choice is saved per cat in
`settings.spriteOutfits`. The built-in sets live in `<cat>/outfits/` and are generated by
`scripts/sprites/gen_outfits.py` from `scripts/sprites/outfits.json`: Seedream 5.5 re-dresses a
composite of the cat's own layers, the answer is warped back onto the layer canvas (affine
alignment on the face), then cut into parts by region (body below the neckline, leg masks minus
the bare paws, head / neck band / tail mask). Sleeves are not shown in the privacy pose (the
raised-paw layer has no sleeve variant) or in the side-view standoff poses.
