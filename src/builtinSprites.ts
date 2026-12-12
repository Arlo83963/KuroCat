import type { Sprite2DLayerKey, Sprite2DLayerRef, Sprite2DSpec } from './wardrobeTypes';

/**
 * Built-in layered 2D (`sprite_2d`) characters that ship inside the app bundle
 * (no Skin Plaza import needed): 小博 / Xiaobo and 咖喱 / Curry.
 *
 * Every layer is a square transparent image drawn into the same box, so all layers
 * share one coordinate system (see `src/assets/sprites/README.md` for the layout guide).
 * Extra side-view poses (`walkA`, `walkB`, `standoff`) are used only by the 2D
 * cat-switch standoff animation; they are optional and fall back to the front pose.
 */
export type BuiltinSpriteId = 'xiaobo' | 'curry';
export type SpriteHandoverPoseKey = 'walkA' | 'walkB' | 'standoff';

export const BUILTIN_SPRITE_IDS: readonly BuiltinSpriteId[] = ['xiaobo', 'curry'];

const assetUrls = import.meta.glob<string>('./assets/sprites/*/*.{png,webp,svg}', {
  eager: true,
  import: 'default',
  query: '?url',
});

const LAYER_KEYS: readonly Sprite2DLayerKey[] = [
  'tail',
  'base',
  'eyes',
  'blink',
  'happy',
  'sleep',
  'privacy',
  'overlay',
  'leftPaw',
  'rightPaw',
  'leftPawDown',
  'rightPawDown',
  'leftPawMouse',
];

const POSE_KEYS: readonly SpriteHandoverPoseKey[] = ['walkA', 'walkB', 'standoff'];

/**
 * Rig metadata per cat (pivots are fractions of the square layer box). The pivots follow the
 * generated art: tail root where the tail leaves the body, and each front leg's shoulder, i.e. the
 * top centre of the leg layer (see `src/assets/sprites/README.md`).
 */
type LayerRig = Partial<Record<Sprite2DLayerKey, Partial<Sprite2DLayerRef>>>;
type Pt = [number, number];
const rigFor = (tail: Pt, left: Pt, right: Pt, mouseShoulder: Pt): LayerRig => ({
  tail: { pivotX: tail[0], pivotY: tail[1] },
  leftPaw: { pivotX: left[0], pivotY: left[1], restDeg: 0, tapDeg: -14 },
  rightPaw: { pivotX: right[0], pivotY: right[1], restDeg: 0, tapDeg: 14 },
  leftPawMouse: { pivotX: mouseShoulder[0], pivotY: mouseShoulder[1], restDeg: 0, tapDeg: -4 },
});
const LAYER_RIG: Record<BuiltinSpriteId, LayerRig> = {
  xiaobo: rigFor([0.78, 0.76], [0.453, 0.644], [0.585, 0.644], [0.409, 0.627]),
  curry: rigFor([0.77, 0.75], [0.449, 0.699], [0.578, 0.699], [0.403, 0.61]),
};

/** Paw centre inside each cat's `leftPawMouse` layer: the renderer aims this point at the desk mouse. */
const MOUSE_PAW: Record<BuiltinSpriteId, { pawX: number; pawY: number }> = {
  xiaobo: { pawX: 0.251, pawY: 0.786 },
  curry: { pawX: 0.234, pawY: 0.792 },
};

function findAsset(id: BuiltinSpriteId, key: string): string | null {
  // Prefer final raster art over the SVG placeholders when both exist.
  for (const ext of ['png', 'webp', 'svg']) {
    const url = assetUrls[`./assets/sprites/${id}/${key}.${ext}`];
    if (url) return url;
  }
  return null;
}

export function isBuiltinSpriteId(id: string | null | undefined): id is BuiltinSpriteId {
  return id === 'xiaobo' || id === 'curry';
}

const specCache = new Map<BuiltinSpriteId, Sprite2DSpec>();

export function getBuiltinSprite2DSpec(id: string | null | undefined): Sprite2DSpec | null {
  if (!isBuiltinSpriteId(id)) return null;
  const cached = specCache.get(id);
  if (cached) return cached;
  const layers: Sprite2DSpec['layers'] = {};
  for (const key of LAYER_KEYS) {
    const url = findAsset(id, key);
    if (!url) continue;
    layers[key] = { assetId: `builtin:${id}:${key}`, url, ...(LAYER_RIG[id][key] ?? {}) };
  }
  if (!layers.base) return null;
  const spec: Sprite2DSpec = {
    showKuroKeyboard: true,
    breathAmp: id === 'xiaobo' ? 0.022 : 0.026,
    privacyHidesPaws: true,
    mouse: { bodyShiftRatio: 0.6, ...MOUSE_PAW[id] },
    layers,
  };
  specCache.set(id, spec);
  return spec;
}

/** Front-pose preview image (base layer) used for wardrobe/menu thumbnails. */
export function getBuiltinSpriteThumbUrl(id: string | null | undefined): string | null {
  if (!isBuiltinSpriteId(id)) return null;
  return findAsset(id, 'base');
}

export function getBuiltinSpriteHandoverPoses(
  id: string | null | undefined,
): Partial<Record<SpriteHandoverPoseKey, string>> {
  if (!isBuiltinSpriteId(id)) return {};
  const out: Partial<Record<SpriteHandoverPoseKey, string>> = {};
  for (const key of POSE_KEYS) {
    const url = findAsset(id, key);
    if (url) out[key] = url;
  }
  return out;
}
