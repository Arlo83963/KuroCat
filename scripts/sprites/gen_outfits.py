#!/usr/bin/env python3
"""Generate the mix-and-match outfit parts for the built-in sprite cats (小博 / 咖喱).

For every set in scripts/sprites/outfits.json this asks Seedream 5.5 (BytePlus ModelArk) to
re-dress a composite made straight from the cat's own layers, warps the answer back onto the
512x512 layer canvas (head-anchored affine alignment), and cuts it into independent parts:

  <set>-top.webp            clothes on the body (drawn over `base`, under the face)
  <set>-sleeveL/R.webp      sleeves for the resting `leftPaw` / `rightPaw` legs
  <set>-sleeveM.webp        sleeve for the mouse-holding `leftPawMouse` leg
  <set>-head/neck/tail.webp accessories (the tail part swings with the `tail` layer)
  <set>-<part>-thumb.webp   small previews for the menu

Calls per set: A) body without front legs -> top, B) legs composite -> sleeves (skipped for
sleeveless tops), C) bare cat + accessories -> head / neck / tail.

Usage (needs SPK_CREATIVE_BYTEPLUS_ARK_API_KEY and SPK_CREATIVE_BYTEPLUS_BASE_URL in the
environment; the key is never printed):
  python3 scripts/sprites/gen_outfits.py --work /tmp/outfits [--cat xiaobo] [--set ny-hoodie]
Requires pillow, numpy, opencv-python-headless. Reference photos stay outside the repo; pass
them with --ref name=/path/to/photo.jpg.
"""
import argparse, base64, json, os, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPRITES = os.path.join(ROOT, "src", "assets", "sprites")
N = 512
MODEL = "dola-seedream-5-5-261028"
# Shoulder pivots of leftPaw / rightPaw (keep in sync with LAYER_RIG in src/builtinSprites.ts).
PIVOTS = {"xiaobo": (0.453, 0.585), "curry": (0.449, 0.578)}
# Paws stay bare: resting paw tops (y) and the mouse paw centre (MOUSE_PAW in src/builtinSprites.ts).
PAW_TOP_Y = {"xiaobo": 0.772, "curry": 0.772}
MOUSE_PAW = {"xiaobo": (0.251, 0.786), "curry": (0.234, 0.792)}
# Below the raised paws of the `privacy` layer (they cover the eyes at y ~0.26-0.40).
PRIVACY_PAW_BOTTOM_Y = 0.42
TOP_CUT_Y = 0.405
STYLE = ("Flat cel-shaded sticker style matching image 1: clean dark outline, 2-3 flat tones per "
         "color, no texture, no shadow, no text other than what is described. Keep the flat magenta background.")
KEEP = ("Keep the cat's head, face, ears, eyes, whiskers, tail, legs, position, size and outlines EXACTLY "
        "identical and pixel-aligned with image 1.")
print_lock = threading.Lock()
CAT_STYLE = {}  # per-cat design direction from outfits.json "styles"
args_skip_privacy = False


def log(*a):
    with print_lock:
        print(*a, flush=True)


# ---------------------------------------------------------------- Seedream
def data_url(path):
    ext = "png" if path.endswith(".png") else "jpeg"
    return f"data:image/{ext};base64," + base64.b64encode(open(path, "rb").read()).decode()


def seedream(out, prompt, refs):
    if os.path.exists(out):
        return out
    body = {"model": MODEL, "prompt": prompt, "size": "2048x2048", "response_format": "b64_json",
            "watermark": False, "image": [data_url(r) for r in refs] if len(refs) > 1 else data_url(refs[0])}
    for attempt in range(4):
        req = urllib.request.Request(
            os.environ["SPK_CREATIVE_BYTEPLUS_BASE_URL"] + "/images/generations",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": "Bearer " + os.environ["SPK_CREATIVE_BYTEPLUS_ARK_API_KEY"]})
        try:
            d = json.load(urllib.request.urlopen(req, timeout=300))
            open(out, "wb").write(base64.b64decode(d["data"][0]["b64_json"]))
            return out
        except urllib.error.HTTPError as e:
            log("  HTTP", e.code, e.read()[:200].decode(errors="replace"))
        except Exception as e:  # network hiccup
            log("  error", type(e).__name__, str(e)[:120])
        time.sleep(5 + attempt * 10)
    raise RuntimeError("seedream failed: " + out)


# ---------------------------------------------------------------- composites & masks
def layer(cat, key):
    return Image.open(os.path.join(SPRITES, cat, key + ".png")).convert("RGBA")


VARIANTS = {"body": ["tail", "base", "eyes", "overlay"],
            "legs": ["tail", "base", "eyes", "overlay", "leftPawMouse", "rightPaw"],
            "rest": ["tail", "base", "eyes", "overlay", "leftPaw", "rightPaw"],
            "privacy": ["tail", "base", "eyes", "overlay", "privacy"]}


def compose(cat, variant, out):
    if not os.path.exists(out):
        bg = Image.new("RGBA", (N, N), (255, 0, 255, 255))
        for k in VARIANTS[variant]:
            bg.alpha_composite(layer(cat, k))
        bg.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(out)
    return out


def alpha_mask(cat, key, dilate=0):
    a = (np.array(layer(cat, key))[:, :, 3] > 40).astype(np.uint8)
    if dilate:
        a = cv2.dilate(a, np.ones((dilate, dilate), np.uint8))
    return a > 0


def fg(im):
    b, g, r = [im[:, :, i].astype(int) for i in range(3)]
    return ~((r > 170) & (b > 140) & (g < 130) & (r - g > 80))


def align(ref_p, gen_p, rows=(0.22, 0.47)):
    """Warp the generated image onto the reference canvas (affine ECC anchored on the face, or on
    the ears / top of the head when the paws cover the face)."""
    ref = cv2.resize(cv2.imread(ref_p), (N, N), interpolation=cv2.INTER_AREA)
    full = cv2.imread(gen_p)
    gen = cv2.resize(full, (N, N), interpolation=cv2.INTER_AREA)
    tmpl = cv2.GaussianBlur(cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    inp = cv2.GaussianBlur(cv2.cvtColor(gen, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    mask = np.zeros((N, N), np.uint8)
    mask[int(rows[0] * N): int(rows[1] * N), int(0.22 * N): int(0.78 * N)] = 255  # ignores hats & clothes
    mask &= fg(ref).astype(np.uint8) * 255
    warp = np.eye(2, 3, dtype=np.float32)
    try:
        _, warp = cv2.findTransformECC(tmpl, inp, warp, cv2.MOTION_AFFINE,
                                       (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 400, 1e-6), mask, 5)
    except cv2.error:
        log("  ECC did not converge, using identity:", os.path.basename(gen_p))
    k = full.shape[0] / N
    wf = warp * k  # template(512) -> generated image at full resolution
    al = cv2.warpAffine(full, wf, (N, N), flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP,
                        borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 0, 255))
    return ref, al


def changed_mask(ref, al, blur, thr):
    lr = cv2.GaussianBlur(cv2.cvtColor(ref, cv2.COLOR_BGR2LAB).astype(float), (blur, blur), 0)
    la = cv2.GaussianBlur(cv2.cvtColor(al, cv2.COLOR_BGR2LAB).astype(float), (blur, blur), 0)
    mr, mg = fg(ref), fg(al)
    return (((np.linalg.norm(lr - la, axis=2) > thr) & mg) | (mg & ~mr)), mg


def clean(m, min_area, close=9, fill=True):
    m = m.astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            keep[lab == i] = 255
    if fill:
        ff = keep.copy()
        cv2.floodFill(ff, np.zeros((N + 2, N + 2), np.uint8), (0, 0), 255)
        keep |= cv2.bitwise_not(ff)
    return keep


def save_part(al, mask, gen_fg, out):
    mask = mask & (gen_fg.astype(np.uint8) * 255)
    if int((mask > 0).sum()) < 80:
        return False
    rgba = cv2.cvtColor(al, cv2.COLOR_BGR2RGBA)
    rgba[:, :, 3] = cv2.GaussianBlur(mask, (3, 3), 0)
    Image.fromarray(rgba).save(out, "WEBP", quality=92, method=6)
    return True


def rows_between(y0, y1):
    r = np.zeros((N, N), bool)
    r[int(y0 * N): int(y1 * N), :] = True
    return r


# ---------------------------------------------------------------- parts
def make_top(cat, s, work, out_dir, refs):
    ref_p = compose(cat, "body", os.path.join(work, f"{cat}-body.png"))
    # Sleeves are cut from a separate pass on the legs, so the body pass must close the shoulders:
    # drawn sleeve openings would show up as two holes beside the legs.
    sleeve_note = ("sleeveless" if s["sleeves"] == "none" else
                   "and its sleeves are NOT drawn here: the fabric covers both shoulders and sides smoothly "
                   "with one closed outline - absolutely no sleeve openings, armholes, cuffs, sleeve stubs or "
                   "holes at the shoulders or sides")
    extra = [refs[s["ref"]]] if s.get("ref") in refs else []
    prompt = (f"Edit image 1: dress this exact cartoon cat in {s['top']}"
              + (" (the garment shown in image 2)" if extra else "") + ". IMPORTANT: the cat in image 1 has NO "
              "front legs drawn; keep it that way - do not add front legs, arms or sleeves hanging down; the "
              f"clothing covers the chest, belly and body below the chin, {sleeve_note}. Do not add any hat, "
              f"collar accessory or tail decoration. {CAT_STYLE.get(cat, '')} {KEEP} {STYLE}")
    gen = seedream(os.path.join(work, f"{cat}-{s['id']}-A.png"), prompt, [ref_p] + extra)
    ref, al = align(ref_p, gen)
    ch, mg = changed_mask(ref, al, 13, 30)
    tail = alpha_mask(cat, "tail", 9)
    # Neckline band: only what changed (keeps the original ruff/chin); below it the whole redrawn body,
    # so clothes in fur-like colors are still cut out completely.
    m = clean(((ch & rows_between(TOP_CUT_Y, 1.0)) | (mg & rows_between(TOP_CUT_Y + 0.075, 1.0))) & ~tail, 600, close=15)
    save_part(al, m, mg, os.path.join(out_dir, f"{s['id']}-top.webp"))
    return gen


def make_sleeves(cat, s, work, out_dir, top_gen):
    ref_p = compose(cat, "legs", os.path.join(work, f"{cat}-legs.png"))
    length = ("long sleeves that follow each leg and end in cuffs just above the paws"
              if s["sleeves"] == "long" else "short sleeves that cover only the top third of each leg near the shoulder")
    prompt = ("Edit image 1: dress this exact cartoon cat in the SAME clothing as the cat in image 2 (identical "
              f"colors, patterns and details). The two front legs go into {length}; the viewer-left leg reaches "
              "out down-left and the viewer-right leg rests straight down; each sleeve follows its leg exactly and "
              f"the paws stay uncovered and unchanged. Do not add any hat, collar accessory or tail decoration. {KEEP} {STYLE}")
    gen = seedream(os.path.join(work, f"{cat}-{s['id']}-B.png"), prompt, [ref_p, top_gen])
    ref, al = align(ref_p, gen)
    ch, mg = changed_mask(ref, al, 5, 26)
    yy, xx = np.mgrid[0:N, 0:N] / N
    mx, my = MOUSE_PAW[cat]
    bare = {"rightPaw": yy > PAW_TOP_Y[cat], "leftPawMouse": np.hypot(xx - mx, yy - my) < 0.068}
    for key, name in (("rightPaw", "sleeveR"), ("leftPawMouse", "sleeveM")):
        # The whole leg as redrawn (sleeve colors may match the fur), minus the bare paw.
        leg = alpha_mask(cat, key, 7)
        m = clean(mg & leg & ~bare[key], 120, close=5, fill=False)
        save_part(al, m, mg, os.path.join(out_dir, f"{s['id']}-{name}.webp"))
    # The resting left leg mirrors the right one around the midpoint of the two shoulder pivots.
    right = os.path.join(out_dir, f"{s['id']}-sleeveR.webp")
    if os.path.exists(right):
        axis = (PIVOTS[cat][0] + PIVOTS[cat][1]) / 2 * N
        img = Image.open(right).transpose(Image.FLIP_LEFT_RIGHT)
        shift = int(round(2 * axis - (N - 1)))
        out = Image.new("RGBA", (N, N), (0, 0, 0, 0))
        out.paste(img, (shift, 0), img)
        out.save(os.path.join(out_dir, f"{s['id']}-sleeveL.webp"), "WEBP", quality=92, method=6)


def make_privacy_sleeves(cat, s, work, out_dir, top_gen):
    """Sleeves for the privacy pose (both paws raised over the eyes)."""
    ref_p = compose(cat, "privacy", os.path.join(work, f"{cat}-privacy.png"))
    length = "long sleeves ending in cuffs just below the paws" if s["sleeves"] == "long" else "short sleeves near the shoulders"
    prompt = ("Edit image 1: dress this exact cartoon cat in the SAME clothing as the cat in image 2 (identical "
              f"colors, patterns and details). Both front legs are raised so the paws cover the eyes; they go into "
              f"{length}, following the raised legs exactly; the paws stay uncovered over the eyes. Do not add any "
              f"hat, collar accessory or tail decoration. {KEEP} {STYLE}")
    gen = seedream(os.path.join(work, f"{cat}-{s['id']}-D.png"), prompt, [ref_p, top_gen])
    ref, al = align(ref_p, gen, rows=(0.05, 0.27))
    _, mg = changed_mask(ref, al, 5, 26)
    arms = alpha_mask(cat, "privacy", 7) & rows_between(PRIVACY_PAW_BOTTOM_Y, 1.0)
    m = clean(mg & arms, 120, close=5, fill=False)
    save_part(al, m, mg, os.path.join(out_dir, f"{s['id']}-sleeveP.webp"))


def make_accessories(cat, s, work, out_dir):
    parts = [p for p in ("head", "neck", "tail") if s.get(p)]
    if not parts:
        return
    ref_p = compose(cat, "rest", os.path.join(work, f"{cat}-rest.png"))
    where = {"head": "on the head", "neck": "around the neck", "tail": "on the tail"}
    items = "; ".join(f"{s[p]} {where[p]}" for p in parts)
    prompt = (f"Edit image 1: add ONLY these accessories to this exact cartoon cat: {items}. Keep them small, "
              f"dainty and well-proportioned. No clothes, nothing else added or changed. {KEEP} {STYLE}")
    gen = seedream(os.path.join(work, f"{cat}-{s['id']}-C.png"), prompt, [ref_p])
    ref, al = align(ref_p, gen)
    ch, mg = changed_mask(ref, al, 9, 30)
    tail = alpha_mask(cat, "tail", 15)
    legs = alpha_mask(cat, "leftPaw", 3) | alpha_mask(cat, "rightPaw", 3)
    cols = np.zeros((N, N), bool)
    cols[:, int(0.26 * N): int(0.76 * N)] = True
    regions = {"head": ch & ~tail & rows_between(0.0, 0.29),
               "neck": ch & ~tail & ~legs & cols & rows_between(0.40, 0.60),
               "tail": ch & tail & rows_between(0.28, 1.0)}
    for p in parts:
        m = clean(regions[p], 150, close=7)
        save_part(al, m, mg, os.path.join(out_dir, f"{s['id']}-{p}.webp"))


def make_thumbs(cat, s, out_dir):
    bare = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    for k in ["tail", "base", "eyes", "overlay", "leftPaw", "rightPaw"]:
        bare.alpha_composite(layer(cat, k))
    for part, files in (("top", ["top", "sleeveL", "sleeveR"]), ("head", ["head"]), ("neck", ["neck"]), ("tail", ["tail"])):
        paths = [os.path.join(out_dir, f"{s['id']}-{f}.webp") for f in files]
        if not os.path.exists(paths[0]):
            continue
        img = bare.copy()
        if part == "top":  # clothes go under the legs + sleeves
            img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
            for k in ["tail", "base"]:
                img.alpha_composite(layer(cat, k))
            img.alpha_composite(Image.open(paths[0]))
            for k in ["eyes", "overlay", "leftPaw", "rightPaw"]:
                img.alpha_composite(layer(cat, k))
            for p in paths[1:]:
                if os.path.exists(p):
                    img.alpha_composite(Image.open(p))
        else:
            img.alpha_composite(Image.open(paths[0]))
        x0, y0, x1, y1 = Image.open(paths[0]).getbbox()
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        side = max(x1 - x0, y1 - y0, 0.34 * N) * 1.15
        box = tuple(int(v) for v in (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2))
        img.crop(box).resize((96, 96), Image.LANCZOS).save(
            os.path.join(out_dir, f"{s['id']}-{part}-thumb.webp"), "WEBP", quality=88, method=6)


def run_set(cat, s, work, refs):
    out_dir = os.path.join(SPRITES, cat, "outfits")
    os.makedirs(out_dir, exist_ok=True)
    try:
        if s.get("top"):
            top_gen = make_top(cat, s, work, out_dir, refs)
            if s.get("sleeves", "none") != "none":
                make_sleeves(cat, s, work, out_dir, top_gen)
                if not args_skip_privacy:
                    make_privacy_sleeves(cat, s, work, out_dir, top_gen)
        make_accessories(cat, s, work, out_dir)
        make_thumbs(cat, s, out_dir)
        log("done", cat, s["id"])
    except Exception as e:
        log("FAILED", cat, s["id"], e)


def write_manifest(cat, sets):
    out_dir = os.path.join(SPRITES, cat, "outfits")
    if not os.path.isdir(out_dir):
        return
    parts = []
    for s in sets:
        for part in ("top", "head", "neck", "tail"):
            if os.path.exists(os.path.join(out_dir, f"{s['id']}-{part}.webp")):
                parts.append({"set": s["id"], "slot": part, "zh": s["zh"], "en": s["en"]})
    json.dump({"parts": parts}, open(os.path.join(out_dir, "manifest.json"), "w"), ensure_ascii=False, indent=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--cat")
    ap.add_argument("--set", action="append")
    ap.add_argument("--ref", action="append", default=[])
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--skip-privacy", action="store_true")
    a = ap.parse_args()
    global args_skip_privacy
    args_skip_privacy = a.skip_privacy
    os.makedirs(a.work, exist_ok=True)
    refs = dict(r.split("=", 1) for r in a.ref)
    catalog = json.load(open(os.path.join(ROOT, "scripts", "sprites", "outfits.json")))
    CAT_STYLE.update(catalog.get("styles", {}))
    jobs = [(cat, s) for cat in ("xiaobo", "curry") if not a.cat or a.cat == cat
            for s in catalog[cat] if not a.set or s["id"] in a.set]
    with ThreadPoolExecutor(a.jobs) as ex:
        list(ex.map(lambda j: run_set(j[0], j[1], a.work, refs), jobs))
    for cat in ("xiaobo", "curry"):
        write_manifest(cat, catalog[cat])


if __name__ == "__main__":
    sys.exit(main())
