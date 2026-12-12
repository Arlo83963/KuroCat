import type { CatSkinConfig } from './catSkins';

export type AccessorySlot = 'headTop' | 'face' | 'neck';
export type AccessoryTabSlot = AccessorySlot | 'headset';
export type CatDimension = '3d' | '2d';
export type PlazaCharacterKind = 'parametric_cat' | 'procedural_3d' | 'sprite_2d' | 'glb_3d';

export type Sprite2DLayerKey =
  | 'base'
  | 'leftPaw'
  | 'rightPaw'
  | 'leftPawDown'
  | 'rightPawDown'
  | 'leftPawMouse'
  | 'blink'
  | 'happy'
  | 'sleep'
  | 'privacy'
  | 'tail'
  | 'eyes'
  | 'overlay';

export interface Sprite2DLayerRef {
  assetId: string;
  url?: string;
  /** Offline-cached data:image/... URL populated during import so the skin renders with zero network calls. */
  dataUrl?: string;
  x?: number;
  y?: number;
  scale?: number;
  pivotX?: number;
  pivotY?: number;
  restDeg?: number;
  tapDeg?: number;
}

export interface Sprite2DMouseSpec {
  /** Optional extra horizontal reach offset (in half-boxSize units, [-0.6, 0.6]) when gripping mouse. */
  reachX?: number;
  /** Optional extra vertical reach offset (in half-boxSize units, [-0.4, 0.4]) when gripping mouse. */
  reachY?: number;
  /** Share of horizontal mouse reach carried by body shift [0, 0.65] (default 0.36). */
  bodyShiftRatio?: number;
  /** Extra rotation degrees applied to leftPaw when gripping mouse without a custom leftPawMouse layer (default 14). */
  tiltDeg?: number;
  /**
   * Where the paw sits inside the `leftPawMouse` layer (fractions of the layer box). When set, the
   * renderer swings and stretches that layer around its shoulder pivot so this point lands on the
   * live desk mouse (it follows moves and clicks) instead of only nudging the layer.
   */
  pawX?: number;
  pawY?: number;
}

export type PeripheralKeyboardTheme = 'default' | 'foundation_rgb';
export type PeripheralMouseTheme = 'default' | 'milktea_rgb';

export interface Sprite2DPeripheralTheme {
  keyboard?: PeripheralKeyboardTheme;
  mouse?: PeripheralMouseTheme;
  /** Optional custom center emblem image (data:image/... URL) rendered on themed mice such as milktea_rgb. */
  mouseBadgeDataUrl?: string;
}

export interface Sprite2DAnimeChibiSpec {
  /** Render via the full anime chibi Live2D / curved-sleeve / sailboat-fishing 2D renderer. */
  enabled: true;
  sleevePalette?: {
    top?: string;
    mid?: string;
    bright?: string;
    cuff?: string;
    rib?: string;
    outline?: string;
    skin?: string;
  };
}

/** A body point on the layer box (fractions, x right / y down) plus the body part's width there. */
export interface Sprite2DAnchor {
  x: number;
  y: number;
  /** Width of the head (or neck) at this point, as a fraction of the layer box. */
  width: number;
}

/**
 * Optional attach points for KuroCat's native 2D extras. Without them a `sprite_2d` skin keeps the
 * classic behavior (no worn accessories / collar / boat fishing pose), so older skins never change.
 */
export interface Sprite2DAnchors {
  /**
   * Head anchor on the eye line (where glasses sit) and the head width there. Head-top and face
   * accessories, the fishing straw hat, crown and Santa hat are placed and scaled from this point.
   */
  head?: Sprite2DAnchor;
  /** Middle of the collar line and the neck width there (neck accessories and the collar/bell tag). */
  neck?: Sprite2DAnchor;
  /** Paw tips of the resting `leftPaw` / `rightPaw` layers: they grip the fishing rod and hug the catch. */
  leftPawTip?: { x: number; y: number };
  rightPawTip?: { x: number; y: number };
}

/** Per-feature switches for a `sprite_2d` skin. Each one needs the matching anchors. */
export interface Sprite2DFeatures {
  /** Wear head-top / face / neck accessories (needs `anchors.head`, and `anchors.neck` for neckwear). */
  accessories?: boolean;
  /** Collar name tag + bell from the menu (needs `anchors.neck`). */
  collar?: boolean;
  /** Sit in the 2D sailboat and hold the rod with the paw layers (needs `anchors.*PawTip`). */
  fishing?: boolean;
  /** Gaming headset in auto/always mode (needs `anchors.head`). */
  headset?: boolean;
}

/** Body slot of a mix-and-match outfit part. */
export type Sprite2DOutfitSlot = 'top' | 'head' | 'neck' | 'tail';

export const SPRITE_OUTFIT_SLOTS: readonly Sprite2DOutfitSlot[] = ['top', 'head', 'neck', 'tail'];

/**
 * One wearable part drawn on the shared layer box. `top` sits over `base` (under the face) and may
 * bring sleeves that follow the leg layers; `head` / `neck` sit over the face; `tail` swings with
 * the `tail` layer.
 */
export interface Sprite2DOutfitPart {
  id: string;
  slot: Sprite2DOutfitSlot;
  name: string;
  nameEn?: string;
  /** Small preview image for pickers. */
  thumbUrl?: string;
  layer: Sprite2DLayerRef;
  sleeves?: {
    /** Over `leftPaw` / `leftPawDown`. */
    left?: Sprite2DLayerRef;
    /** Over `rightPaw` / `rightPawDown`. */
    right?: Sprite2DLayerRef;
    /** Over `leftPawMouse`. */
    leftMouse?: Sprite2DLayerRef;
    /** Over the `privacy` layer (both paws raised over the eyes). */
    privacy?: Sprite2DLayerRef;
  };
}

/** Worn part id per slot (missing / null = nothing in that slot). */
export type Sprite2DOutfitSelection = Partial<Record<Sprite2DOutfitSlot, string | null>>;

export interface Sprite2DSpec {
  showKuroKeyboard?: boolean;
  /** Mix-and-match outfit parts the viewer can wear, one per slot. */
  outfits?: Sprite2DOutfitPart[];
  anchors?: Sprite2DAnchors;
  features?: Sprite2DFeatures;
  canvasWidth?: number;
  canvasHeight?: number;
  breathAmp?: number;
  /** When the `privacy` layer already draws the front paws (covering the eyes), skip the regular paw layers. */
  privacyHidesPaws?: boolean;
  mouse?: Sprite2DMouseSpec;
  animeChibi?: Sprite2DAnimeChibiSpec;
  peripheralTheme?: Sprite2DPeripheralTheme;
  layers: Partial<Record<Sprite2DLayerKey, Sprite2DLayerRef>>;
}

export type ProceduralShape =
  | 'sphere'
  | 'ellipsoid'
  | 'box'
  | 'roundedBox'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'capsule';

export type ProceduralMount = 'body' | 'head' | 'leftArm' | 'rightArm' | 'tail' | 'prop';

export interface ProceduralPrimitive {
  mount: ProceduralMount;
  shape: ProceduralShape;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  from?: [number, number, number];
  to?: [number, number, number];
  radius?: number;
  color: string;
  emissive?: string;
  roughness?: number;
}

export interface Procedural3DSpec {
  showKuroKeyboard?: boolean;
  accentColor?: string;
  outlineColor?: string;
  primitives: ProceduralPrimitive[];
}

export interface Glb3DSpec {
  assetId: string;
  url?: string;
  /** Offline-cached data:model/gltf-binary;base64,... URL populated during import when <= 15 MB. */
  dataUrl?: string;
  scale?: number;
  offsetY?: number;
  facingYaw?: number;
  showKuroKeyboard?: boolean;
}

export interface AccessoryTransform {
  x: number;
  y: number;
  scale: number;
}

export interface CustomSlotAccessory {
  id: string;
  slot: AccessoryTabSlot;
  name: string;
  dataUrl: string;
}

export interface CustomStickerConfig {
  dataUrl: string;
  name: string;
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
}

export type AccessorySubmissionMode = 'procedural_3d' | 'sticker_2d' | 'glb_3d';
export type AccessoryAnimKind = 'none' | 'float' | 'sway' | 'spin';

export interface AccessoryPrimitive {
  shape: ProceduralShape;
  pos: [number, number, number];
  rot?: [number, number, number];
  scale: [number, number, number];
  color: string;
  emissive?: string;
  roughness?: number;
}

export interface AccessoryPackageSpec {
  slot: AccessorySlot;
  mode: AccessorySubmissionMode;
  anim?: AccessoryAnimKind;
  defaultColor?: string;
  defaultAccent?: string;
  transform?: AccessoryTransform;
  procedural3d?: {
    primitives: AccessoryPrimitive[];
  };
  sticker?: {
    assetId?: string;
    url?: string;
    dataUrl?: string;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
  };
  glb?: {
    assetId?: string;
    url?: string;
    dataUrl?: string;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    offsetZ?: number;
    facingYaw?: number;
  };
}

export interface CommunitySlotMeta {
  id: string;
  slot: AccessorySlot;
  name: string;
  mode: AccessorySubmissionMode;
  shortCode?: string;
}

export interface CommunitySlotAccessory {
  id: string;
  shortCode?: string;
  name: string;
  spec: AccessoryPackageSpec;
}

export interface AccessoryLoadout {
  headTop: string | null;
  headTopColor?: string;
  headTopAccent?: string;
  face: string | null;
  neck: string | null;
  neckColor?: string;
  neckAccent?: string;
  headset?: boolean;
  customSticker?: CustomStickerConfig | null;
  transforms?: Partial<Record<AccessoryTabSlot, AccessoryTransform>>;
  customSlotAccessories?: Partial<Record<AccessoryTabSlot, CustomSlotAccessory | null>>;
  customSlotMeta?: Partial<
    Record<
      AccessoryTabSlot,
      { id: string; slot: AccessoryTabSlot; name: string; imageHash?: string; sourceSkinId?: string }
    >
  >;
  communitySlotAccessories?: Partial<Record<AccessorySlot, CommunitySlotAccessory | null>>;
  communitySlotMeta?: Partial<Record<AccessorySlot, CommunitySlotMeta>>;
}

export interface AccessoryCatalogItem {
  id: string;
  slot: AccessorySlot;
  dimensions?: CatDimension[];
  name: string;
  author: string;
  description: string;
  defaultColor: string;
  defaultAccent: string;
  recolorable: boolean;
  tags: string[];
  adopts: number;
  emoji: string;
}

export type CatPart2DId =
  | 'ears'
  | 'head'
  | 'leftArm'
  | 'rightArm'
  | 'body'
  | 'hindLegs'
  | 'tail';

export type CatDiagramNodeId = CatPart2DId | 'eyes';

export interface CustomPart2DData {
  part: CatPart2DId;
  sourceDataUrl: string;
  croppedDataUrl: string;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationDeg: number;
  flipX: boolean;
  keepDynamicFace?: boolean;
}

export type CustomCatParts2D = Partial<Record<CatPart2DId, CustomPart2DData>>;

export interface PlazaAdoptPackage {
  schemaVersion: 1;
  kind: 'kurocat_skin_package';
  characterKind?: PlazaCharacterKind;
  shortCode: string;
  id: string;
  title: string;
  author: string;
  description: string;
  dimensions: CatDimension[];
  preferredMode: CatDimension;
  skin: CatSkinConfig;
  accessories: AccessoryLoadout;
  customParts2D?: CustomCatParts2D;
  customParts3D?: CustomCatParts2D;
  sprite2d?: Sprite2DSpec;
  procedural3d?: Procedural3DSpec;
  glb3d?: Glb3DSpec;
  /** Pin this imported skin to slot #1 ahead of built-in characters in the menu and tray. */
  pinnedFirst?: boolean;
  /** Optional one-shot hints applied when auto-imported from a local drop-in pack. */
  activateOnImport?: boolean;
  preferredKeyboardLayout?: '65' | '98' | '108' | 'macbook';
  preferredKeyboardOrientation?: 'cat' | 'viewer';
  updatedAt?: string;
}

export interface WardrobeImportedSkin {
  id: string;
  shortCode: string;
  name: string;
  author: string;
  description: string;
  characterKind?: PlazaCharacterKind;
  dimensions: CatDimension[];
  preferredMode: CatDimension;
  skin: CatSkinConfig;
  accessories: AccessoryLoadout;
  hasCustomParts2D: boolean;
  hasCustomParts3D?: boolean;
  hasSprite2D?: boolean;
  hasProcedural3D?: boolean;
  hasGlb3D?: boolean;
  pinnedFirst?: boolean;
  importedAt: number;
}

export interface WardrobeImportedAccessory {
  id: string;
  sourceSkinId?: string | null;
  dimension?: CatDimension;
  slot: AccessoryTabSlot;
  accessoryId: string;
  name: string;
  shortCode?: string | null;
  communityMode?: AccessorySubmissionMode | null;
  hasCommunitySpec?: boolean;
  color?: string | null;
  accent?: string | null;
  transform?: AccessoryTransform | null;
  hasCustomImage: boolean;
  imageHash?: string | null;
  importedAt: number;
}

export interface WardrobeState {
  plazaBaseUrl: string;
  activeAccessories: AccessoryLoadout;
  activeAssetSkinId?: string | null;
  skinAccessories?: Record<string, AccessoryLoadout>;
  skinAssetOwners?: Record<string, string>;
  importedSkins: WardrobeImportedSkin[];
  importedAccessories: WardrobeImportedAccessory[];
}

export interface WardrobeSkinAssets {
  customParts2D?: CustomCatParts2D;
  customParts3D?: CustomCatParts2D;
  customSlotAccessories?: Partial<Record<AccessoryTabSlot, CustomSlotAccessory | null>>;
  customSticker?: CustomStickerConfig | null;
  sprite2d?: Sprite2DSpec | null;
  procedural3d?: Procedural3DSpec | null;
  glb3d?: Glb3DSpec | null;
}

export function createEmptyLoadout(): AccessoryLoadout {
  return {
    headTop: null,
    face: null,
    neck: null,
    headset: false,
  };
}

/**
 * Safari 13–15.3 (macOS 10.15–12.2 WKWebView) & Kylin WebKitGTK 2.28-safe deep clone
 * for JSON-serializable wardrobe payloads (skins, loadouts, custom parts).
 */
export function cloneWardrobeData<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object') {
    return value;
  }
  return JSON.parse(JSON.stringify(value)) as T;
}
