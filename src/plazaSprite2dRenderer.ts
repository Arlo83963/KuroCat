import type {
  Sprite2DAnchor,
  Sprite2DLayerKey,
  Sprite2DLayerRef,
  Sprite2DOutfitPart,
  Sprite2DOutfitSelection,
  Sprite2DOutfitSlot,
  Sprite2DSpec,
} from './wardrobeTypes';

/** Width of the parametric 2D cat's head (logical px); sprite heads scale accessories against it. */
const PARAMETRIC_HEAD_WIDTH = 116;

/** An attach point on the live sprite, in logical canvas coordinates. */
export interface SpriteAnchorFrame {
  x: number;
  y: number;
  /** Rotation of the sprite body (radians). */
  rot: number;
  /** Body part width at the anchor (logical px). */
  width: number;
}

export type SpriteNativeFeature = 'accessories' | 'collar' | 'fishing' | 'headset';

function finiteAnchor(a: Sprite2DAnchor | { x: number; y: number } | undefined): boolean {
  return Boolean(a && Number.isFinite(a.x) && Number.isFinite(a.y) && (!('width' in a) || Number.isFinite(a.width)));
}

/**
 * Whether a `sprite_2d` spec switches a native 2D extra on and declares the anchors it needs.
 * Off by default, so skins published before these fields existed render exactly as before.
 */
export function spriteSpecSupports(spec: Sprite2DSpec | null | undefined, feature: SpriteNativeFeature): boolean {
  if (!spec || spec.animeChibi?.enabled || spec.features?.[feature] !== true) return false;
  const a = spec.anchors;
  switch (feature) {
    case 'accessories':
    case 'headset':
      return finiteAnchor(a?.head);
    case 'collar':
      return finiteAnchor(a?.neck);
    case 'fishing':
      return finiteAnchor(a?.leftPawTip) && finiteAnchor(a?.rightPawTip) && Boolean(spec.layers.leftPaw && spec.layers.rightPaw);
  }
  return false;
}

export interface SpriteBodyRenderOptions {
  /** Hide everything below this logical Y (e.g. the part of the body inside the fishing boat). */
  clipBottomY?: number;
  /** Called after the face layers and before the privacy paws, in logical (unrotated) coordinates. */
  onFaceDrawn?: () => void;
  /** Skip the worn outfit's head part (the golden crown / Santa hat is drawn instead). */
  hideOutfitHead?: boolean;
}

export interface PlazaSprite2DFrameState {
  dt: number;
  catCenterX: number;
  catTopY: number;
  catBaseY: number;
  catHeight: number;
  kbCenterY: number;
  kbHeight: number;
  lookX: number;
  lookY: number;
  leftTapTarget: number;
  rightTapTarget: number;
  leftOffsetX: number;
  rightOffsetX: number;
  squash: number;
  headTilt: number;
  purrShift: number;
  scruffAmount: number;
  scruffSwing: number;
  petEnergy: number;
  boopAmount: number;
  sleepAmount: number;
  blinkProgress: number;
  privacyMode: boolean;
  /** True while user is actively moving or clicking the desk mouse/trackpad. */
  mouseActive?: boolean;
  mouseLeftDown?: boolean;
  mouseRightDown?: boolean;
  /** Current logical canvas position of the desk mouse top (viewer-left). */
  mouseTarget?: { x: number; y: number } | null;
  /** Resting logical canvas home position of the desk mouse (for delta tracking on custom leftPawMouse layers). */
  mouseHome?: { x: number; y: number } | null;
  /** Continuous AI-companion "Thinking (思考中)" pose weight [0, 1] and phase-accumulated clock. */
  thinkAmt?: number;
  thinkPhase?: number;
  /** Fixed seat (sprite box centre, logical px) used instead of the keyboard seat, e.g. in the fishing boat. */
  seat?: { cx: number; cy: number } | null;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function approach(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

interface ComputedSpriteTransform {
  cx: number;
  cy: number;
  boxSize: number;
  sx: number;
  sy: number;
  rot: number;
  mouseDxTotal: number;
  mouseDyTotal: number;
  bodyShiftRatio: number;
  mouseMoveDx: number;
  mouseMoveDy: number;
  thinkAmt: number;
  thinkPhase: number;
}

/**
 * Desktop Canvas 2D renderer for Skin Plaza `kind: "sprite_2d"` layered characters.
 * Integrates cleanly with KuroCat's real 2D mechanical keyboard, mouse, Edge-Peek,
 * scruff drag, pet/boop/sleep/privacy modes, and strictly uses phase-accumulated timers.
 *
 * Mouse grip works in two automatic tiers:
 * 1. If the skin supplies an optional `leftPawMouse` pose layer, it switches smoothly to that
 *    layer while tracking live mouse displacement & clicks.
 * 2. Otherwise (all existing 12-slot skins), the engine automatically blends a natural body
 *    side-lean + leftPaw reach straight onto KuroCat's left-side desk mouse!
 */
export class PlazaSprite2DRenderer {
  private spec: Sprite2DSpec | null = null;
  private specSig = '';
  private images = new Map<Sprite2DLayerKey, HTMLImageElement>();
  private onImageReady: (() => void) | null = null;

  // Strictly phase-accumulated animation clocks (no elapsed * dynamicFreq glitches)
  private breathPhase = 0;
  private tailPhase = 0;
  private leftTap = 0;
  private rightTap = 0;

  // Smooth mouse-grip blend & click depression states
  private mouseBlend = 0;
  private mousePress = 0;

  // Worn mix-and-match outfit parts (resolved from spec.outfits) and their loaded images by asset id.
  private outfitSelection: Sprite2DOutfitSelection = {};
  private worn: Partial<Record<Sprite2DOutfitSlot, Sprite2DOutfitPart>> = {};
  private outfitImages = new Map<string, HTMLImageElement>();

  /** Wear one part per slot (ids from `spec.outfits`); unknown ids are ignored. */
  public setOutfit(selection: Sprite2DOutfitSelection | null | undefined): void {
    this.outfitSelection = { ...(selection ?? {}) };
    this.resolveOutfit();
  }

  private resolveOutfit(): void {
    const parts = this.spec?.outfits ?? [];
    const next: Partial<Record<Sprite2DOutfitSlot, Sprite2DOutfitPart>> = {};
    for (const [slot, id] of Object.entries(this.outfitSelection) as [Sprite2DOutfitSlot, string | null][]) {
      if (!id) continue;
      const part = parts.find((p) => p.id === id && p.slot === slot);
      if (part) next[slot] = part;
    }
    this.worn = next;
    const refs: Sprite2DLayerRef[] = [];
    for (const part of Object.values(next)) {
      if (!part) continue;
      refs.push(part.layer);
      if (part.sleeves?.left) refs.push(part.sleeves.left);
      if (part.sleeves?.right) refs.push(part.sleeves.right);
      if (part.sleeves?.leftMouse) refs.push(part.sleeves.leftMouse);
      if (part.sleeves?.privacy) refs.push(part.sleeves.privacy);
    }
    for (const ref of refs) {
      const src = ref.dataUrl || ref.url;
      if (!src || this.outfitImages.has(ref.assetId)) continue;
      const img = new Image();
      if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.onload = () => this.onImageReady?.();
      img.src = src;
      this.outfitImages.set(ref.assetId, img);
    }
  }

  private outfitImage(ref: Sprite2DLayerRef | undefined): HTMLImageElement | undefined {
    if (!ref) return undefined;
    const img = this.outfitImages.get(ref.assetId);
    return img && img.complete && img.naturalWidth > 0 ? img : undefined;
  }

  /** Draw a worn part on the shared box with the same transform as a body layer (`key`). */
  private drawOutfitLayer(
    ctx: CanvasRenderingContext2D,
    key: Sprite2DLayerKey,
    ref: Sprite2DLayerRef | undefined,
    boxSize: number,
    rotDeg = 0,
  ): void {
    const img = this.outfitImage(ref);
    if (img) this.drawLayer(ctx, key, boxSize, rotDeg, 0, 0, 1, img);
  }

  /** A front-leg layer plus the worn top's sleeve on it (same pivot, rotation and stretch). */
  private drawLeg(
    ctx: CanvasRenderingContext2D,
    key: Sprite2DLayerKey,
    boxSize: number,
    rotDeg = 0,
    dx = 0,
    dy = 0,
    scale = 1,
  ): void {
    this.drawLayer(ctx, key, boxSize, rotDeg, dx, dy, scale);
    const sleeves = this.worn.top?.sleeves;
    if (!sleeves) return;
    const ref =
      key === 'leftPawMouse'
        ? sleeves.leftMouse
        : key === 'leftPaw' || key === 'leftPawDown'
          ? sleeves.left
          : key === 'rightPaw' || key === 'rightPawDown'
            ? sleeves.right
            : undefined;
    const img = this.outfitImage(ref);
    if (img) this.drawLayer(ctx, key, boxSize, rotDeg, dx, dy, scale, img);
  }

  public setOnImageReady(cb: (() => void) | null): void {
    this.onImageReady = cb;
  }

  public isActive(): boolean {
    return this.spec !== null;
  }

  public shouldShowKeyboard(): boolean {
    return this.spec ? this.spec.showKuroKeyboard !== false : true;
  }

  public setSpec(spec: Sprite2DSpec | null): void {
    if (!spec || !spec.layers || Object.keys(spec.layers).length === 0) {
      if (this.spec !== null) {
        this.spec = null;
        this.specSig = '';
        this.images.clear();
        this.mouseBlend = 0;
        this.mousePress = 0;
      }
      return;
    }

    const sig = Object.entries(spec.layers)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v?.assetId || ''}:${v?.dataUrl ? v.dataUrl.length : v?.url || ''}`)
      .join('|');
    if (sig === this.specSig && this.spec) {
      this.spec = spec;
      this.resolveOutfit();
      return;
    }

    this.spec = spec;
    this.specSig = sig;
    this.images.clear();
    this.outfitImages.clear();
    this.resolveOutfit();

    const loadToken = sig;
    for (const [k, ref] of Object.entries(spec.layers)) {
      if (!ref) continue;
      const src = ref.dataUrl || ref.url;
      if (!src) continue;
      const img = new Image();
      if (!src.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (this.specSig !== loadToken) return;
        this.images.set(k as Sprite2DLayerKey, img);
        this.onImageReady?.();
      };
      img.src = src;
    }
  }

  public clear(): void {
    this.setSpec(null);
  }

  private computeTransform(state: PlazaSprite2DFrameState): ComputedSpriteTransform {
    const dt = Math.min(0.05, Math.max(0.001, state.dt));
    const breathFreq = state.sleepAmount > 0.35 ? 1.35 : 2.35;
    const tailFreq = state.sleepAmount > 0.35 ? 1.1 : 3.0;
    this.breathPhase = (this.breathPhase + dt * breathFreq) % (Math.PI * 2);
    this.tailPhase = (this.tailPhase + dt * tailFreq) % (Math.PI * 2);

    const mouseWanted =
      Boolean(state.mouseActive) &&
      !state.privacyMode &&
      state.sleepAmount < 0.45 &&
      state.scruffAmount < 0.2;
    const clickWanted = mouseWanted && Boolean(state.mouseLeftDown || state.mouseRightDown);

    this.mouseBlend += ((mouseWanted ? 1 : 0) - this.mouseBlend) * approach(12, dt);
    if (this.mouseBlend < 0.003 && !mouseWanted) this.mouseBlend = 0;

    this.mousePress += ((clickWanted ? 1 : 0) - this.mousePress) * approach(28, dt);
    if (this.mousePress < 0.003 && !clickWanted) this.mousePress = 0;

    // Smooth snappy rise + natural spring decay for left & right paw strikes
    const riseRate = Math.min(1, dt * 36);
    const fallRate = Math.min(1, dt * 15);
    const effectiveLeftTap = mouseWanted ? 0 : state.leftTapTarget;
    this.leftTap +=
      (effectiveLeftTap - this.leftTap) * (effectiveLeftTap > this.leftTap ? riseRate : fallRate);
    this.rightTap +=
      (state.rightTapTarget - this.rightTap) * (state.rightTapTarget > this.rightTap ? riseRate : fallRate);

    const amp = this.spec?.breathAmp ?? 0.025;
    const breath = Math.sin(this.breathPhase) * amp * (1 + state.sleepAmount * 0.45);
    const typingSquash = Math.max(-0.08, Math.min(0.12, state.squash * 0.07));
    const scruffStretch = state.scruffAmount * 0.08;

    const sy = 1 + breath - typingSquash + scruffStretch - this.mousePress * 0.015;
    const sx = 1 - breath * 0.55 + typingSquash * 0.65 - scruffStretch * 0.55 + this.mousePress * 0.01;

    // Fit cleanly right above KuroCat's 2D mechanical keyboard so the sprite rests naturally on the desk
    // (bottom 80%..100% tucks neatly behind the 316..390 keyboard deck with zero floating gap or bottom bleed)
    const kbTop = state.kbCenterY - state.kbHeight * 0.5;
    const boxSize = PlazaSprite2DRenderer.seatBoxSize(state.catHeight);
    const petBob = state.petEnergy > 0.05 ? -Math.abs(Math.sin(this.breathPhase * 2.4)) * 5 * state.petEnergy : 0;
    const boopLift = state.boopAmount > 0.02 ? -state.boopAmount * 7 : 0;
    const scruffLift = -state.scruffAmount * 22;

    const showKb = this.shouldShowKeyboard();
    const mouseCfg = this.spec?.mouse;
    const hasCustomMouseLayer = this.images.has('leftPawMouse');
    const bodyShiftRatio = clampNum(
      mouseCfg?.bodyShiftRatio ?? (hasCustomMouseLayer ? 0.22 : 0.58),
      0,
      0.72,
    );

    const restPawX = state.catCenterX - boxSize * 0.22;
    const restPawY = kbTop + 8;
    const mouseDxTotal = showKb
      ? state.mouseTarget
        ? clampNum(state.mouseTarget.x - restPawX, -boxSize * 0.34, boxSize * 0.14)
        : -boxSize * 0.28
      : 0;
    const mouseDyTotal = showKb
      ? state.mouseTarget
        ? clampNum(state.mouseTarget.y - restPawY, -boxSize * 0.14, boxSize * 0.18)
        : boxSize * 0.04
      : 0;

    const mouseMoveDx =
      state.mouseTarget && state.mouseHome
        ? clampNum(state.mouseTarget.x - state.mouseHome.x, -16, 16)
        : 0;
    const mouseMoveDy =
      state.mouseTarget && state.mouseHome
        ? clampNum(state.mouseTarget.y - state.mouseHome.y, -12, 12)
        : 0;

    const bodyShiftX = (showKb ? mouseDxTotal * bodyShiftRatio : mouseMoveDx * 0.32) * this.mouseBlend;
    const thinkAmt =
      !state.privacyMode && state.sleepAmount < 0.35 && state.scruffAmount < 0.15
        ? clampNum(state.thinkAmt ?? 0, 0, 1) * (1 - this.mouseBlend)
        : 0;
    const thinkPhase = state.thinkPhase ?? 0;

    const cx = (state.seat ? state.seat.cx : state.catCenterX) + state.purrShift + bodyShiftX;
    const seatCy = state.seat
      ? state.seat.cy
      : this.shouldShowKeyboard()
        ? kbTop - boxSize * 0.26
        : state.catTopY + state.catHeight * 0.52;
    const cy =
      seatCy +
      petBob +
      boopLift +
      scruffLift +
      this.mousePress * 1.5 -
      Math.sin(thinkPhase) * 1.6 * thinkAmt;
    const rot =
      state.headTilt * 0.28 +
      state.scruffSwing * 0.24 * Math.max(0.25, state.scruffAmount) +
      (this.rightTap - this.leftTap) * 0.028 -
      this.mouseBlend * 0.055 +
      (0.055 + Math.sin(thinkPhase) * 0.024) * thinkAmt;

    return {
      cx,
      cy,
      boxSize,
      sx,
      sy,
      rot,
      mouseDxTotal,
      mouseDyTotal,
      bodyShiftRatio,
      mouseMoveDx,
      mouseMoveDy,
      thinkAmt,
      thinkPhase,
    };
  }

  private drawLayer(
    ctx: CanvasRenderingContext2D,
    key: Sprite2DLayerKey,
    boxSize: number,
    extraRotDeg = 0,
    extraDx = 0,
    extraDy = 0,
    extraScale = 1,
    imgOverride?: HTMLImageElement,
  ): void {
    const img = imgOverride ?? this.images.get(key);
    const ref = this.spec?.layers[key];
    if (!img || !ref) return;
    const scale = (ref.scale ?? 1) * extraScale;
    const px = ((ref.pivotX ?? 0.5) - 0.5) * boxSize;
    const py = ((ref.pivotY ?? 0.5) - 0.5) * boxSize;
    ctx.save();
    ctx.translate((ref.x ?? 0) * boxSize * 0.5 + extraDx + px, (ref.y ?? 0) * boxSize * 0.5 + extraDy + py);
    if (extraRotDeg) ctx.rotate((extraRotDeg * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -boxSize / 2 - px, -boxSize / 2 - py, boxSize, boxSize);
    ctx.restore();
  }

  private lastTransform: ComputedSpriteTransform | null = null;

  /** Layer 1 (behind keyboard): tail, base body, cursor-tracking eyes, expressions & overlay. */
  public renderBody(
    ctx: CanvasRenderingContext2D,
    state: PlazaSprite2DFrameState,
    opts: SpriteBodyRenderOptions = {},
  ): void {
    if (!this.spec) return;
    const tf = this.computeTransform(state);
    this.lastTransform = tf;

    ctx.save();
    if (opts.clipBottomY != null) {
      ctx.beginPath();
      ctx.rect(-10000, -10000, 20000, opts.clipBottomY + 10000);
      ctx.clip();
    }
    ctx.save();
    ctx.translate(tf.cx, tf.cy);
    ctx.rotate(tf.rot);
    ctx.scale(tf.sx, tf.sy);

    const tailDeg = Math.sin(this.tailPhase) * 9;
    this.drawLayer(ctx, 'tail', tf.boxSize, tailDeg);
    this.drawOutfitLayer(ctx, 'tail', this.worn.tail?.layer, tf.boxSize, tailDeg);
    this.drawLayer(ctx, 'base', tf.boxSize);
    this.drawOutfitLayer(ctx, 'base', this.worn.top?.layer, tf.boxSize);
    this.drawLayer(
      ctx,
      'eyes',
      tf.boxSize,
      0,
      Math.max(-1, Math.min(1, state.lookX)) * tf.boxSize * 0.02,
      Math.max(-1, Math.min(1, state.lookY)) * tf.boxSize * 0.015,
    );

    const privacyLayer = state.privacyMode && this.images.has('privacy');
    if (privacyLayer) {
      // The paws cover the eyes below; keep the plain eyes under them.
    } else if (state.sleepAmount > 0.45 && this.images.has('sleep')) {
      this.drawLayer(ctx, 'sleep', tf.boxSize);
    } else if (state.petEnergy > 0.25 && this.images.has('happy')) {
      this.drawLayer(ctx, 'happy', tf.boxSize);
    } else if (state.blinkProgress > 0.45 && this.images.has('blink')) {
      this.drawLayer(ctx, 'blink', tf.boxSize);
    }

    this.drawLayer(ctx, 'overlay', tf.boxSize);
    this.drawOutfitLayer(ctx, 'base', this.worn.neck?.layer, tf.boxSize);
    const headPart = opts.hideOutfitHead ? undefined : this.worn.head?.layer;
    if (!privacyLayer) this.drawOutfitLayer(ctx, 'base', headPart, tf.boxSize);
    if (opts.onFaceDrawn) {
      ctx.save();
      ctx.setTransform(ctx.getTransform().multiply(this.inverseBodyMatrix(tf)));
      opts.onFaceDrawn();
      ctx.restore();
    }
    if (privacyLayer) {
      this.drawLayer(ctx, 'privacy', tf.boxSize);
      this.drawOutfitLayer(ctx, 'privacy', this.worn.top?.sleeves?.privacy, tf.boxSize);
      // Hats sit above the raised paws (and hide the privacy art's stray forehead strokes).
      this.drawOutfitLayer(ctx, 'base', headPart, tf.boxSize);
    }
    ctx.restore();
    ctx.restore();
  }

  /** Undo the body translate/rotate/scale so hooks can draw in logical coordinates. */
  private inverseBodyMatrix(tf: ComputedSpriteTransform): DOMMatrix {
    return new DOMMatrix()
      .translate(tf.cx, tf.cy)
      .rotate((tf.rot * 180) / Math.PI)
      .scale(tf.sx, tf.sy)
      .inverse();
  }

  /** Body-local box point (fractions) -> logical canvas point, using the last rendered transform. */
  private boxToLogical(tf: ComputedSpriteTransform, fx: number, fy: number): { x: number; y: number } {
    const lx = (fx - 0.5) * tf.boxSize * tf.sx;
    const ly = (fy - 0.5) * tf.boxSize * tf.sy;
    const c = Math.cos(tf.rot);
    const s = Math.sin(tf.rot);
    return { x: tf.cx + lx * c - ly * s, y: tf.cy + lx * s + ly * c };
  }

  private validAnchor(a: Sprite2DAnchor | undefined): Sprite2DAnchor | null {
    if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.width)) return null;
    return { x: clampNum(a.x, 0, 1), y: clampNum(a.y, 0, 1), width: clampNum(a.width, 0.05, 1) };
  }

  /** Live head / neck attach point declared by the skin's `anchors`, or null when it has none. */
  public getAnchorFrame(key: 'head' | 'neck'): SpriteAnchorFrame | null {
    const tf = this.lastTransform;
    const a = this.validAnchor(this.spec?.anchors?.[key]);
    if (!tf || !a) return null;
    const p = this.boxToLogical(tf, a.x, a.y);
    return { x: p.x, y: p.y, rot: tf.rot, width: a.width * tf.boxSize * tf.sx };
  }

  /** Head size relative to the parametric 2D cat (1 when the skin declares no head anchor). */
  public getHeadScale(): number {
    const head = this.getAnchorFrame('head');
    return head ? clampNum(head.width / PARAMETRIC_HEAD_WIDTH, 0.5, 1.6) : 1;
  }

  /** Is a native extra switched on for this skin (and are its anchors present)? */
  public supportsFeature(feature: SpriteNativeFeature): boolean {
    if (!spriteSpecSupports(this.spec, feature)) return false;
    return feature !== 'fishing' || (this.images.has('leftPaw') && this.images.has('rightPaw'));
  }

  /** Box size (logical px) of a seated sprite for the given engine cat height. */
  public static seatBoxSize(catHeight: number): number {
    return Math.max(216, Math.min(268, catHeight * 1.18));
  }

  /** Resting paw tip of `leftPaw` / `rightPaw` as a box fraction. */
  public getPawTipFraction(side: 'left' | 'right'): { x: number; y: number } | null {
    const tip = side === 'left' ? this.spec?.anchors?.leftPawTip : this.spec?.anchors?.rightPawTip;
    if (!tip || !Number.isFinite(tip.x) || !Number.isFinite(tip.y)) return null;
    return { x: clampNum(tip.x, 0, 1), y: clampNum(tip.y, 0, 1) };
  }

  /** Logical position of a body box point under the last rendered transform. */
  public boxPointToLogical(fx: number, fy: number): { x: number; y: number } | null {
    const tf = this.lastTransform;
    return tf ? this.boxToLogical(tf, fx, fy) : null;
  }

  /**
   * Draw one front leg swung and stretched around its shoulder pivot so the paw tip lands on a
   * logical target (rod grip, reel crank, a caught fish). Used by the fishing scene.
   */
  public drawPawAt(ctx: CanvasRenderingContext2D, side: 'left' | 'right', targetX: number, targetY: number): void {
    const tf = this.lastTransform;
    const key: Sprite2DLayerKey = side === 'left' ? 'leftPaw' : 'rightPaw';
    const ref = this.spec?.layers[key];
    const tip = this.getPawTipFraction(side);
    if (!tf || !ref || !tip) return;
    const aim = this.aimLayerAt(tf, ref.pivotX ?? 0.5, ref.pivotY ?? 0.5, tip.x, tip.y, targetX, targetY, 75, 0.6, 1.45);
    if (!aim) return;
    ctx.save();
    ctx.translate(tf.cx, tf.cy);
    ctx.rotate(tf.rot);
    ctx.scale(tf.sx, tf.sy);
    this.drawLeg(ctx, key, tf.boxSize, aim.deg, 0, 0, aim.scale);
    ctx.restore();
  }

  /**
   * Rotation (deg) and stretch around a layer pivot that move a point of that layer (box fractions)
   * onto a logical target, in the sprite's local frame.
   */
  private aimLayerAt(
    tf: ComputedSpriteTransform,
    pivotX: number,
    pivotY: number,
    pointX: number,
    pointY: number,
    targetX: number,
    targetY: number,
    maxDeg: number,
    minScale: number,
    maxScale: number,
  ): { deg: number; scale: number } | null {
    const gx = targetX - tf.cx;
    const gy = targetY - tf.cy;
    const c = Math.cos(-tf.rot);
    const s = Math.sin(-tf.rot);
    const tx = (gx * c - gy * s) / tf.sx;
    const ty = (gx * s + gy * c) / tf.sy;
    const px = (pivotX - 0.5) * tf.boxSize;
    const py = (pivotY - 0.5) * tf.boxSize;
    const v0x = (pointX - 0.5) * tf.boxSize - px;
    const v0y = (pointY - 0.5) * tf.boxSize - py;
    const v1x = tx - px;
    const v1y = ty - py;
    const len0 = Math.hypot(v0x, v0y);
    if (len0 < 1) return null;
    let deg = ((Math.atan2(v1y, v1x) - Math.atan2(v0y, v0x)) * 180) / Math.PI;
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    return {
      deg: clampNum(deg, -maxDeg, maxDeg),
      scale: clampNum(Math.hypot(v1x, v1y) / len0, minScale, maxScale),
    };
  }

  /** Layer 3 (in front of keyboard): left & right paws slapping real pressed keys or gripping the desk mouse. */
  public renderPaws(ctx: CanvasRenderingContext2D, state: PlazaSprite2DFrameState): void {
    if (!this.spec) return;
    if (state.privacyMode && this.spec.privacyHidesPaws && this.images.has('privacy')) return;
    const tf = this.lastTransform ?? this.computeTransform(state);

    ctx.save();
    ctx.translate(tf.cx, tf.cy);
    ctx.rotate(tf.rot);
    ctx.scale(tf.sx, tf.sy);

    const showKb = this.shouldShowKeyboard();
    const strikeDrop = tf.boxSize * 0.042;
    const safeLeftKeyOx = clampNum(state.leftOffsetX, -tf.boxSize * 0.036, tf.boxSize * 0.036);
    const mb = this.mouseBlend;
    const mouseCfg = this.spec.mouse;
    const extraReachX = clampNum(mouseCfg?.reachX ?? 0, -0.35, 0.35) * tf.boxSize * 0.35;
    const extraReachY = clampNum(mouseCfg?.reachY ?? 0, -0.25, 0.25) * tf.boxSize * 0.35;
    const clickDrop = this.mousePress * tf.boxSize * 0.024;

    const lpRef = this.spec.layers.leftPaw;
    if (mb > 0.25 && this.images.has('leftPawMouse')) {
      // Tier 1: Author-drawn dedicated mouse-holding paw layer with bounded live mouse delta tracking
      const mRef = this.spec.layers.leftPawMouse;
      const aim = this.mousePawAim(state, tf);
      if (aim) {
        this.drawLeg(ctx, 'leftPawMouse', tf.boxSize, aim.deg, 0, 0, aim.scale);
        this.drawRightPaw(ctx, state, tf);
        ctx.restore();
        return;
      }
      const baseDeg = mRef?.restDeg ?? 0;
      const clickDeg = mRef?.tapDeg ?? baseDeg - 5;
      const deg = baseDeg + (clickDeg - baseDeg) * this.mousePress;
      const followDx = clampNum(tf.mouseMoveDx * 0.55 + extraReachX, -tf.boxSize * 0.055, tf.boxSize * 0.055);
      const followDy = clampNum(tf.mouseMoveDy * 0.55 + extraReachY, -tf.boxSize * 0.045, tf.boxSize * 0.045) + clickDrop;
      this.drawLeg(ctx, 'leftPawMouse', tf.boxSize, deg, followDx, followDy);
    } else if (mb > 0.01) {
      // Tier 2: Shoulder-pinned rotation + tightly bounded micro-reach so leftPaw NEVER detaches from torso
      const restDeg = lpRef?.restDeg ?? 0;
      const tapDeg = lpRef?.tapDeg ?? -16;
      const keyDeg = restDeg + (tapDeg - restDeg) * this.leftTap;
      const mouseTilt = showKb
        ? clampNum(mouseCfg?.tiltDeg ?? 16, -45, 45)
        : clampNum(tf.mouseMoveDx * 0.35, -8, 8);
      const mouseDeg = restDeg + mouseTilt - this.mousePress * 5;
      const deg = keyDeg * (1 - mb) + mouseDeg * mb;

      const rawPawX = showKb ? tf.mouseDxTotal * (1 - tf.bodyShiftRatio) + extraReachX : tf.mouseMoveDx * 0.45;
      const rawPawY = showKb ? tf.mouseDyTotal * 0.38 + extraReachY : tf.mouseMoveDy * 0.45;
      const pawReachX = clampNum(rawPawX, -tf.boxSize * 0.055, tf.boxSize * 0.04);
      const pawReachY = clampNum(rawPawY, -tf.boxSize * 0.035, tf.boxSize * 0.045) + clickDrop;
      const dx = safeLeftKeyOx * (1 - mb) + pawReachX * mb;
      const dy = this.leftTap * strikeDrop * (1 - mb) + pawReachY * mb;
      this.drawLeg(ctx, 'leftPaw', tf.boxSize, deg, dx, dy);
    } else if (this.leftTap > 0.35 && this.images.has('leftPawDown')) {
      this.drawLeg(ctx, 'leftPawDown', tf.boxSize, 0, safeLeftKeyOx, this.leftTap * tf.boxSize * 0.02);
    } else {
      const restDeg = lpRef?.restDeg ?? 0;
      const tapDeg = lpRef?.tapDeg ?? -16;
      const deg = restDeg + (tapDeg - restDeg) * this.leftTap;
      this.drawLeg(ctx, 'leftPaw', tf.boxSize, deg, safeLeftKeyOx, this.leftTap * strikeDrop);
    }

    this.drawRightPaw(ctx, state, tf);

    ctx.restore();
  }

  /** Right front paw: key strikes plus the "thinking" chin-rest pose. */
  private drawRightPaw(
    ctx: CanvasRenderingContext2D,
    state: PlazaSprite2DFrameState,
    tf: ComputedSpriteTransform,
  ): void {
    if (!this.spec) return;
    const strikeDrop = tf.boxSize * 0.042;
    const safeRightKeyOx = clampNum(state.rightOffsetX, -tf.boxSize * 0.036, tf.boxSize * 0.036);
    const rpRef = this.spec.layers.rightPaw;
    if (this.rightTap > 0.35 && this.images.has('rightPawDown')) {
      this.drawLeg(ctx, 'rightPawDown', tf.boxSize, 0, safeRightKeyOx, this.rightTap * tf.boxSize * 0.02);
    } else {
      const restDeg = rpRef?.restDeg ?? 0;
      const tapDeg = rpRef?.tapDeg ?? 16;
      const baseDeg = restDeg + (tapDeg - restDeg) * this.rightTap;
      const ta = tf.thinkAmt * (1 - Math.min(1, this.rightTap * 5));
      const thinkDx = -tf.boxSize * 0.032 * ta;
      const thinkDy = (-tf.boxSize * 0.075 + Math.sin(tf.thinkPhase * 2.0) * 1.6) * ta;
      const deg = baseDeg - 22 * ta;
      const dx = safeRightKeyOx * (1 - ta) + thinkDx;
      const dy = this.rightTap * strikeDrop * (1 - ta) + thinkDy;
      this.drawLeg(ctx, 'rightPaw', tf.boxSize, deg, dx, dy);
    }
  }

  /**
   * For skins whose `mouse.pawX/pawY` say where the paw sits in `leftPawMouse`: the rotation and
   * stretch (around the layer's shoulder pivot) that put that paw on the live desk mouse, in the
   * sprite's local frame. A click presses the paw a little further down onto the mouse.
   */
  private mousePawAim(
    state: PlazaSprite2DFrameState,
    tf: ComputedSpriteTransform,
  ): { deg: number; scale: number } | null {
    const cfg = this.spec?.mouse;
    const ref = this.spec?.layers.leftPawMouse;
    if (!cfg || cfg.pawX == null || cfg.pawY == null || !ref || !state.mouseTarget) return null;
    if (!this.shouldShowKeyboard()) return null;
    // Aim a bit above the mouse top; a click presses the paw a little further down onto it.
    const pressDy = -tf.boxSize * 0.03 + this.mousePress * tf.boxSize * 0.014;
    return this.aimLayerAt(
      tf,
      ref.pivotX ?? 0.5,
      ref.pivotY ?? 0.5,
      cfg.pawX,
      cfg.pawY,
      state.mouseTarget.x,
      state.mouseTarget.y + pressDy,
      40,
      0.75,
      1.6,
    );
  }

  public getCrownAnchor(): { x: number; y: number; tilt: number } {
    const tf = this.lastTransform;
    if (!tf) return { x: 196, y: 92, tilt: 0 };
    const head = this.validAnchor(this.spec?.anchors?.head);
    if (head) {
      // Forehead between the ears (where the parametric cat wears its crown): ~0.4 head widths up.
      const p = this.boxToLogical(tf, head.x, head.y - head.width * 0.4);
      return { x: p.x, y: p.y, tilt: tf.rot };
    }
    return {
      x: tf.cx,
      y: tf.cy - tf.boxSize * 0.44,
      tilt: tf.rot,
    };
  }
}
