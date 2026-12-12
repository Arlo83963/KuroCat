import type { Sprite2DLayerKey, Sprite2DSpec } from './wardrobeTypes';
import type { SpriteHandoverPoseKey } from './builtinSprites';

/**
 * 2D cat-switch "standoff" for layered `sprite_2d` characters (小博 / 咖喱 and Plaza sprites).
 *
 * Timeline (seconds):
 *   0.00–0.55  resident cat gets up from the keyboard and shrinks into its side pose
 *   0.00–1.20  newcomer walks in from the right edge
 *   1.20–4.20  ~3 s face-off: arched backs, puffed fur, trembling, small lunges
 *   4.20–5.30  resident walks out to the left; newcomer walks to the keyboard
 *   5.30–5.90  newcomer sits down (side pose → front layered pose)
 */
export interface SpriteHandoverActor {
  spec: Sprite2DSpec;
  poses: Partial<Record<SpriteHandoverPoseKey, string>>;
}

export interface SpriteHandoverLayout {
  logicalW: number;
  catCenterX: number;
  kbTop: number;
  /** Box size and center used by the regular seated renderer. */
  seatBox: number;
  seatCy: number;
}

export const STANDOFF_START = 1.2;
export const STANDOFF_END = 4.2;
export const SPRITE_HANDOVER_DURATION = 5.9;

const BODY_KEYS: readonly Sprite2DLayerKey[] = ['tail', 'base', 'eyes', 'overlay'];
const PAW_KEYS: readonly Sprite2DLayerKey[] = ['leftPaw', 'rightPaw'];
const COMPOSITE_PX = 512;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

interface PreparedActor {
  body: HTMLCanvasElement;
  paws: HTMLCanvasElement;
  poses: Partial<Record<SpriteHandoverPoseKey, HTMLImageElement>>;
}

async function prepareActor(actor: SpriteHandoverActor): Promise<PreparedActor> {
  const layerImgs = new Map<Sprite2DLayerKey, HTMLImageElement>();
  await Promise.all(
    [...BODY_KEYS, ...PAW_KEYS].map(async (key) => {
      const ref = actor.spec.layers[key];
      const src = ref?.dataUrl || ref?.url;
      if (!src) return;
      try {
        layerImgs.set(key, await loadImage(src));
      } catch {
        // A missing optional layer only drops that part of the composite.
      }
    }),
  );
  const composite = (keys: readonly Sprite2DLayerKey[]): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = COMPOSITE_PX;
    c.height = COMPOSITE_PX;
    const g = c.getContext('2d');
    if (!g) return c;
    for (const key of keys) {
      const img = layerImgs.get(key);
      const ref = actor.spec.layers[key];
      if (!img || !ref) continue;
      const scale = ref.scale ?? 1;
      const ox = (ref.x ?? 0) * COMPOSITE_PX * 0.5;
      const oy = (ref.y ?? 0) * COMPOSITE_PX * 0.5;
      const size = COMPOSITE_PX * scale;
      g.drawImage(img, ox + (COMPOSITE_PX - size) / 2, oy + (COMPOSITE_PX - size) / 2, size, size);
    }
    return c;
  };
  const poses: PreparedActor['poses'] = {};
  await Promise.all(
    (Object.keys(actor.poses) as SpriteHandoverPoseKey[]).map(async (key) => {
      const src = actor.poses[key];
      if (!src) return;
      try {
        poses[key] = await loadImage(src);
      } catch {
        // fall back to the front composite
      }
    }),
  );
  return { body: composite(BODY_KEYS), paws: composite(PAW_KEYS), poses };
}

type ActorPose = 'front' | 'walk' | 'standoff';

export class SpriteHandover2D {
  private from: PreparedActor | null = null;
  private to: PreparedActor | null = null;
  private time = 0;
  private state: 'idle' | 'loading' | 'playing' = 'idle';
  private token = 0;
  private standoffCueFired = false;

  public onStandoffStart: (() => void) | null = null;
  public onReady: (() => void) | null = null;

  public isActive(): boolean {
    return this.state !== 'idle';
  }

  public isPlaying(): boolean {
    return this.state === 'playing';
  }

  public start(from: SpriteHandoverActor, to: SpriteHandoverActor): void {
    const token = ++this.token;
    this.state = 'loading';
    this.time = 0;
    this.standoffCueFired = false;
    this.from = null;
    this.to = null;
    void Promise.all([prepareActor(from), prepareActor(to)])
      .then(([a, b]) => {
        if (token !== this.token) return;
        this.from = a;
        this.to = b;
        this.state = 'playing';
        this.onReady?.();
      })
      .catch(() => {
        if (token === this.token) this.cancel();
      });
    // Never block the regular renderer for long if assets fail to decode.
    window.setTimeout(() => {
      if (token === this.token && this.state === 'loading') this.cancel();
    }, 4000);
  }

  public cancel(): void {
    this.token++;
    this.state = 'idle';
    this.from = null;
    this.to = null;
  }

  /** Advances the clock; returns false once finished (renderer should resume normal drawing). */
  public advance(dt: number): boolean {
    if (this.state === 'loading') return true;
    if (this.state !== 'playing') return false;
    this.time += Math.min(0.05, Math.max(0, dt));
    if (!this.standoffCueFired && this.time >= STANDOFF_START) {
      this.standoffCueFired = true;
      this.onStandoffStart?.();
    }
    if (this.time >= SPRITE_HANDOVER_DURATION) {
      this.cancel();
      return false;
    }
    return true;
  }

  public get elapsed(): number {
    return this.time;
  }

  private drawActor(
    ctx: CanvasRenderingContext2D,
    actor: PreparedActor,
    pose: ActorPose,
    cx: number,
    cy: number,
    box: number,
    faceLeft: boolean,
    walkPhase: number,
    part: 'body' | 'paws' | 'all',
    alpha = 1,
    puff = 1,
  ): void {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    if (pose === 'front') {
      if (part !== 'paws') ctx.drawImage(actor.body, -box / 2, -box / 2, box, box);
      if (part !== 'body') ctx.drawImage(actor.paws, -box / 2, -box / 2, box, box);
      ctx.restore();
      return;
    }
    if (part === 'paws') {
      ctx.restore();
      return;
    }
    let img: CanvasImageSource | undefined;
    if (pose === 'standoff') {
      img = actor.poses.standoff ?? actor.poses.walkA;
    } else {
      const stepB = Math.floor(walkPhase * 6.5) % 2 === 1;
      img = (stepB ? actor.poses.walkB : actor.poses.walkA) ?? actor.poses.walkA;
    }
    if (faceLeft) ctx.scale(-1, 1);
    ctx.scale(puff, puff);
    if (img) {
      ctx.drawImage(img, -box / 2, -box / 2, box, box);
    } else {
      // No side art: squash the front composite slightly so it still reads as turning.
      ctx.scale(0.86, 1);
      ctx.drawImage(actor.body, -box / 2, -box / 2, box, box);
      ctx.drawImage(actor.paws, -box / 2, -box / 2, box, box);
    }
    ctx.restore();
  }

  /** Draws the actors that stand behind the keyboard. */
  public renderBehind(ctx: CanvasRenderingContext2D, layout: SpriteHandoverLayout): void {
    this.render(ctx, layout, 'body');
  }

  /** Draws the seated newcomer's paws in front of the keyboard during the final settle. */
  public renderFront(ctx: CanvasRenderingContext2D, layout: SpriteHandoverLayout): void {
    this.render(ctx, layout, 'paws');
  }

  private render(ctx: CanvasRenderingContext2D, layout: SpriteHandoverLayout, part: 'body' | 'paws'): void {
    if (this.state !== 'playing' || !this.from || !this.to) return;
    const t = this.time;
    const W = layout.logicalW;
    const seatBox = layout.seatBox;
    const smallBox = seatBox * 0.66;
    // Standing actors put their feet (≈0.92 of the box) on the desk line just behind the keyboard.
    const standCy = layout.kbTop + 6 - smallBox * 0.42;
    const leftSpot = W * 0.27;
    const rightSpot = W * 0.73;
    const inStandoff = t >= STANDOFF_START && t < STANDOFF_END;
    const so = inStandoff ? (t - STANDOFF_START) / (STANDOFF_END - STANDOFF_START) : 0;
    // Little lunges + tremble while staring each other down.
    const tremble = inStandoff ? Math.sin(t * 61) * 1.2 : 0;
    const lunge = inStandoff ? Math.max(0, Math.sin(so * Math.PI * 3)) ** 3 * 10 : 0;
    const puff = inStandoff ? 1 + 0.05 * smooth(so * 4) + Math.sin(t * 9) * 0.012 : 1;

    // ---------- resident (from) ----------
    if (t < 0.55) {
      const k = smooth(t / 0.55);
      if (part === 'body') {
        // Fade the seated front pose out while the side pose fades in at the left spot.
        this.drawActor(ctx, this.from, 'front', layout.catCenterX, layout.seatCy - k * 10, seatBox, false, 0, 'all', 1 - k);
        const x = lerp(layout.catCenterX, leftSpot, k);
        this.drawActor(ctx, this.from, 'walk', x, lerp(layout.seatCy, standCy, k), lerp(seatBox * 0.85, smallBox, k), false, t, 'body', k);
      }
    } else if (t < STANDOFF_START) {
      const k = smooth((t - 0.55) / (STANDOFF_START - 0.55));
      if (part === 'body') {
        this.drawActor(ctx, this.from, k < 0.5 ? 'walk' : 'standoff', leftSpot, standCy, smallBox, false, t, 'body', 1, 1 + k * 0.03);
      }
    } else if (t < STANDOFF_END) {
      if (part === 'body') {
        this.drawActor(ctx, this.from, 'standoff', leftSpot + lunge + tremble, standCy, smallBox, false, t, 'body', 1, puff);
      }
    } else if (t < 5.3) {
      const k = (t - STANDOFF_END) / (5.3 - STANDOFF_END);
      const x = lerp(leftSpot, -smallBox * 0.7, smooth(k));
      if (part === 'body') {
        this.drawActor(ctx, this.from, 'walk', x, standCy - Math.abs(Math.sin(t * 20)) * 3, smallBox, true, t, 'body');
      }
    }

    // ---------- newcomer (to) ----------
    if (t < STANDOFF_START) {
      const k = smooth(t / STANDOFF_START);
      const x = lerp(W + smallBox * 0.7, rightSpot, k);
      if (part === 'body') {
        const bob = k < 1 ? Math.abs(Math.sin(t * 20)) * 3 : 0;
        this.drawActor(ctx, this.to, 'walk', x, standCy - bob, smallBox, true, t, 'body');
      }
    } else if (t < STANDOFF_END) {
      if (part === 'body') {
        this.drawActor(ctx, this.to, 'standoff', rightSpot - lunge * 0.8 - tremble, standCy, smallBox, true, t, 'body', 1, puff);
      }
    } else if (t < 5.3) {
      const k = smooth((t - 4.5) / 0.8);
      const x = lerp(rightSpot, layout.catCenterX, k);
      if (part === 'body') {
        const walking = t >= 4.5;
        this.drawActor(ctx, this.to, walking ? 'walk' : 'standoff', x, standCy - (walking ? Math.abs(Math.sin(t * 20)) * 3 : 0), smallBox, true, t, 'body');
      }
    } else {
      // Sit down at the keyboard: crossfade the side pose into the regular front pose.
      const k = smooth((t - 5.3) / (SPRITE_HANDOVER_DURATION - 5.3 - 0.05));
      const box = lerp(smallBox, seatBox, k);
      const cy = lerp(standCy, layout.seatCy, k);
      if (part === 'body') {
        this.drawActor(ctx, this.to, 'walk', layout.catCenterX, cy, box * 0.95, true, 0, 'body', 1 - k);
      }
      this.drawActor(ctx, this.to, 'front', layout.catCenterX, cy, box, false, 0, part, k);
    }

    if (part === 'body' && inStandoff) this.drawTension(ctx, (leftSpot + rightSpot) / 2, standCy - smallBox * 0.12, so, t);
  }

  /** Procedural "tension" marks between the two cats (no external art). */
  private drawTension(ctx: CanvasRenderingContext2D, x: number, y: number, so: number, t: number): void {
    const pulse = 0.55 + 0.45 * Math.sin(t * 14);
    const fadeIn = smooth(so * 6) * (1 - smooth((so - 0.9) * 10));
    if (fadeIn <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= fadeIn;
    ctx.translate(x, y);
    ctx.strokeStyle = `rgba(255, 92, 72, ${0.65 + 0.35 * pulse})`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Lightning zig-zag between the two faces.
    ctx.beginPath();
    const span = 26;
    for (let i = 0; i <= 6; i++) {
      const px = -span + (i / 6) * span * 2;
      const py = (i % 2 === 0 ? -1 : 1) * (5 + 2 * Math.sin(t * 30 + i));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // Anger mark above.
    ctx.translate(0, -34 - pulse * 3);
    ctx.lineWidth = 3.4;
    const s = 8 + pulse * 2;
    for (let q = 0; q < 4; q++) {
      ctx.save();
      ctx.rotate((q * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(3, -s);
      ctx.quadraticCurveTo(3, -3, s, -3);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
