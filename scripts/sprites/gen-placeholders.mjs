#!/usr/bin/env node
// Generates simple SVG placeholder layers for the built-in 小博 / 咖喱 sprite_2d characters.
// They follow the exact frame/anchor contract in src/assets/sprites/README.md so the real
// Nano Banana PNG layers can be dropped in later (PNG wins over SVG with the same name).
// Usage: node scripts/sprites/gen-placeholders.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'assets', 'sprites');

const CATS = {
  xiaobo: {
    fur: '#b4b8bd', furDark: '#8e9399', belly: '#eceae6', stripe: '#4c5157', outline: '#3a3d42',
    ruff: '#f1efea', earInner: '#d9b3b0', eye: '#c3cf4a', eyeRim: '#2f3a20', nose: '#b98585',
    tufts: true, ruffy: true, tailW: 46, headRx: 104,
  },
  curry: {
    fur: '#a18f7b', furDark: '#8a7562', belly: '#e2d6c6', stripe: '#4a3c30', outline: '#3b3027',
    ruff: null, earInner: '#e5aeb0', eye: '#bfcc4e', eyeRim: '#36391c', nose: '#e8939c',
    tufts: false, ruffy: false, tailW: 30, headRx: 96,
  },
};

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${body}</svg>\n`;

const EYE_L = { x: 214, y: 156 };
const EYE_R = { x: 298, y: 156 };

function ears(c) {
  const hx = c.headRx;
  const l = `<path d="M${256 - hx + 18} 118 L${256 - hx + 30} 34 L${256 - 22} 82 Z" fill="${c.fur}" stroke="${c.outline}" stroke-width="5" stroke-linejoin="round"/>
<path d="M${256 - hx + 34} 104 L${256 - hx + 38} 56 L${256 - 40} 86 Z" fill="${c.earInner}"/>`;
  const r = `<path d="M${256 + hx - 18} 118 L${256 + hx - 30} 34 L${256 + 22} 82 Z" fill="${c.fur}" stroke="${c.outline}" stroke-width="5" stroke-linejoin="round"/>
<path d="M${256 + hx - 34} 104 L${256 + hx - 38} 56 L${256 + 40} 86 Z" fill="${c.earInner}"/>`;
  const tufts = c.tufts
    ? `<path d="M${256 - hx + 30} 34 l-6 -22 M${256 - hx + 30} 34 l4 -20 M${256 + hx - 30} 34 l6 -22 M${256 + hx - 30} 34 l-4 -20" stroke="${c.stripe}" stroke-width="4" stroke-linecap="round"/>`
    : '';
  return l + r + tufts;
}

function head(c) {
  const stripes = `<path d="M232 76 q6 22 0 40 M256 70 v44 M280 76 q-6 22 0 40" stroke="${c.stripe}" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M${256 - c.headRx + 6} 150 q22 4 36 -4 M${256 - c.headRx + 10} 176 q22 0 34 -8 M${256 + c.headRx - 6} 150 q-22 4 -36 -4 M${256 + c.headRx - 10} 176 q-22 0 -34 -8" stroke="${c.stripe}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  const muzzle = `<ellipse cx="256" cy="198" rx="44" ry="30" fill="${c.belly}"/>
<path d="M248 188 h16 l-8 10 z" fill="${c.nose}" stroke="${c.outline}" stroke-width="2"/>
<path d="M256 198 v8 M256 206 q-9 9 -17 2 M256 206 q9 9 17 2" stroke="${c.outline}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  const eyes = [EYE_L, EYE_R]
    .map((e) => `<ellipse cx="${e.x}" cy="${e.y}" rx="24" ry="19" fill="${c.eye}" stroke="${c.eyeRim}" stroke-width="5"/>`)
    .join('');
  return `<ellipse cx="256" cy="156" rx="${c.headRx}" ry="88" fill="${c.fur}" stroke="${c.outline}" stroke-width="6"/>${stripes}${muzzle}${eyes}`;
}

function body(c) {
  const stripes = `<path d="M150 300 q30 10 40 -6 M144 340 q34 10 46 -6 M362 300 q-30 10 -40 -6 M368 340 q-34 10 -46 -6" stroke="${c.stripe}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  const ruff = c.ruffy
    ? `<path d="M168 226 q20 30 38 6 q18 34 50 4 q32 30 50 -4 q18 24 38 -6 q-4 60 -88 70 q-84 -10 -88 -70 z" fill="${c.ruff}" stroke="${c.outline}" stroke-width="4" stroke-linejoin="round"/>`
    : '';
  return `<ellipse cx="256" cy="340" rx="128" ry="126" fill="${c.fur}" stroke="${c.outline}" stroke-width="6"/>
<ellipse cx="256" cy="360" rx="70" ry="94" fill="${c.belly}"/>${stripes}${ruff}`;
}

function base(c) {
  return svg(`${ears(c)}${body(c)}${head(c)}`);
}

function eyesLayer() {
  return svg(
    [EYE_L, EYE_R]
      .map(
        (e) =>
          `<ellipse cx="${e.x}" cy="${e.y}" rx="8" ry="15" fill="#15160f"/><circle cx="${e.x + 5}" cy="${e.y - 7}" r="4.5" fill="#ffffff"/>`,
      )
      .join(''),
  );
}

function lidCover(c) {
  return [EYE_L, EYE_R].map((e) => `<ellipse cx="${e.x}" cy="${e.y}" rx="30" ry="25" fill="${c.fur}"/>`).join('');
}

function blink(c) {
  return svg(
    lidCover(c) +
      [EYE_L, EYE_R]
        .map((e) => `<path d="M${e.x - 22} ${e.y} q22 8 44 0" stroke="${c.outline}" stroke-width="5" fill="none" stroke-linecap="round"/>`)
        .join(''),
  );
}

function happy(c) {
  return svg(
    lidCover(c) +
      [EYE_L, EYE_R]
        .map(
          (e) =>
            `<path d="M${e.x - 20} ${e.y + 6} q20 -24 40 0" stroke="${c.outline}" stroke-width="6" fill="none" stroke-linecap="round"/><ellipse cx="${e.x + (e.x < 256 ? -12 : 12)}" cy="${e.y + 34}" rx="16" ry="9" fill="#f4a0aa" opacity="0.7"/>`,
        )
        .join(''),
  );
}

function sleep(c) {
  return svg(
    lidCover(c) +
      [EYE_L, EYE_R]
        .map((e) => `<path d="M${e.x - 22} ${e.y - 2} q22 14 44 0" stroke="${c.outline}" stroke-width="5" fill="none" stroke-linecap="round"/>`)
        .join('') +
      `<text x="350" y="80" font-family="Arial, sans-serif" font-weight="700" font-size="40" fill="${c.outline}">z</text><text x="384" y="48" font-family="Arial, sans-serif" font-weight="700" font-size="28" fill="${c.outline}">z</text>`,
  );
}

function pawBlob(c, x, y, rx = 32, ry = 24) {
  return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c.belly}" stroke="${c.outline}" stroke-width="5"/>
<path d="M${x - 10} ${y - ry + 6} v12 M${x + 10} ${y - ry + 6} v12" stroke="${c.outline}" stroke-width="3.5" stroke-linecap="round"/>`;
}

function arm(c, sx, sy, px, py, w = 48) {
  return `<path d="M${sx} ${sy} L${px} ${py}" stroke="${c.outline}" stroke-width="${w + 10}" stroke-linecap="round"/>
<path d="M${sx} ${sy} L${px} ${py}" stroke="${c.fur}" stroke-width="${w}" stroke-linecap="round"/>
<path d="M${(sx + px) / 2 - 18} ${(sy + py) / 2 - 6} h20 M${(sx + px) / 2 - 16} ${(sy + py) / 2 + 12} h20" stroke="${c.stripe}" stroke-width="6" stroke-linecap="round"/>`;
}

function privacy(c) {
  // Both front paws raised over the eyes.
  return svg(
    arm(c, 180, 300, EYE_L.x, EYE_L.y + 10) +
      arm(c, 332, 300, EYE_R.x, EYE_R.y + 10) +
      pawBlob(c, EYE_L.x, EYE_L.y, 38, 30) +
      pawBlob(c, EYE_R.x, EYE_R.y, 38, 30),
  );
}

function overlay(c) {
  return svg(
    `<path d="M200 200 l-70 -10 M200 208 l-72 6 M312 200 l70 -10 M312 208 l72 6" stroke="${c.outline}" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>`,
  );
}

function tail(c) {
  return svg(`<path d="M356 410 C 430 400, 470 330, 440 250" stroke="${c.outline}" stroke-width="${c.tailW + 10}" fill="none" stroke-linecap="round"/>
<path d="M356 410 C 430 400, 470 330, 440 250" stroke="${c.fur}" stroke-width="${c.tailW}" fill="none" stroke-linecap="round"/>
<path d="M418 392 l14 18 M446 350 l20 8 M452 300 l20 -2" stroke="${c.stripe}" stroke-width="9" stroke-linecap="round"/>`);
}

const leftPaw = (c) => svg(arm(c, 196, 288, 178, 402) + pawBlob(c, 176, 412));
const rightPaw = (c) => svg(arm(c, 316, 288, 334, 402) + pawBlob(c, 336, 412));
const leftPawDown = (c) => svg(arm(c, 196, 288, 178, 412) + pawBlob(c, 176, 424, 36, 18));
const rightPawDown = (c) => svg(arm(c, 316, 288, 334, 412) + pawBlob(c, 336, 424, 36, 18));
const leftPawMouse = (c) => svg(arm(c, 196, 288, 96, 420) + pawBlob(c, 90, 430, 34, 22));

// ---------- side-view poses (facing viewer-right, feet on y≈470) ----------
function sideCat(c, { legs, arched = false, puff = 1, mouthOpen = false }) {
  const bodyY = arched ? 318 : 340;
  const legW = 26;
  const legPaths = legs
    .map(
      ([x, dx]) =>
        `<path d="M${x} ${bodyY + 20} L${x + dx} 466" stroke="${c.outline}" stroke-width="${legW + 9}" stroke-linecap="round"/><path d="M${x} ${bodyY + 20} L${x + dx} 466" stroke="${c.fur}" stroke-width="${legW}" stroke-linecap="round"/>`,
    )
    .join('');
  const tailPath = arched ? 'M128 320 C 90 260, 96 170, 130 130' : 'M128 330 C 70 330, 60 280, 80 240';
  const tw = c.tailW * (arched ? 1.35 * puff : 1);
  const bodyShape = arched
    ? `<path d="M120 ${bodyY + 30} C 130 ${bodyY - 90 * puff}, 330 ${bodyY - 90 * puff}, 350 ${bodyY + 20} C 330 ${bodyY + 70}, 140 ${bodyY + 70}, 120 ${bodyY + 30} Z" fill="${c.fur}" stroke="${c.outline}" stroke-width="6"/>`
    : `<ellipse cx="238" cy="${bodyY}" rx="${132 * puff}" ry="${66 * puff}" fill="${c.fur}" stroke="${c.outline}" stroke-width="6"/>`;
  const stripes = `<path d="M190 ${bodyY - 56} q8 30 -4 52 M236 ${bodyY - 60} q8 30 -4 56 M282 ${bodyY - 56} q8 30 -4 52" stroke="${c.stripe}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  const hx = 380;
  const hy = arched ? 272 : 270;
  const earBack = arched;
  const ear = earBack
    ? `<path d="M${hx - 30} ${hy - 44} L${hx - 74} ${hy - 58} L${hx - 50} ${hy - 22} Z" fill="${c.fur}" stroke="${c.outline}" stroke-width="5" stroke-linejoin="round"/>`
    : `<path d="M${hx - 30} ${hy - 50} L${hx - 26} ${hy - 112} L${hx + 14} ${hy - 62} Z" fill="${c.fur}" stroke="${c.outline}" stroke-width="5" stroke-linejoin="round"/><path d="M${hx - 22} ${hy - 62} L${hx - 22} ${hy - 96} L${hx + 2} ${hy - 66} Z" fill="${c.earInner}"/>`;
  const tuft = c.tufts && !earBack ? `<path d="M${hx - 26} ${hy - 112} l-2 -18" stroke="${c.stripe}" stroke-width="4" stroke-linecap="round"/>` : '';
  const ruff = c.ruffy
    ? `<path d="M${hx - 70} ${hy + 10} q10 40 30 50 q20 -6 34 8 q16 -14 26 -40 q-40 10 -90 -18 z" fill="${c.ruff}" stroke="${c.outline}" stroke-width="4" stroke-linejoin="round"/>`
    : '';
  const mouth = mouthOpen
    ? `<path d="M${hx + 52} ${hy + 22} q-14 18 -32 8 l10 -12 z" fill="#7a2f3a" stroke="${c.outline}" stroke-width="3"/><path d="M${hx + 40} ${hy + 20} l3 7 M${hx + 28} ${hy + 26} l2 6" stroke="#fff" stroke-width="2.5"/>`
    : `<path d="M${hx + 54} ${hy + 18} q-10 8 -22 4" stroke="${c.outline}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  const eye = mouthOpen
    ? `<path d="M${hx + 8} ${hy - 12} l28 8 l-26 8 z" fill="${c.eye}" stroke="${c.eyeRim}" stroke-width="4"/><ellipse cx="${hx + 24}" cy="${hy - 4}" rx="3" ry="7" fill="#15160f"/>`
    : `<ellipse cx="${hx + 24}" cy="${hy - 8}" rx="14" ry="12" fill="${c.eye}" stroke="${c.eyeRim}" stroke-width="4"/><ellipse cx="${hx + 28}" cy="${hy - 8}" rx="4" ry="9" fill="#15160f"/>`;
  const headShape = `<ellipse cx="${hx}" cy="${hy}" rx="70" ry="62" fill="${c.fur}" stroke="${c.outline}" stroke-width="6"/>
<ellipse cx="${hx + 44}" cy="${hy + 18}" rx="28" ry="20" fill="${c.belly}"/>
<path d="M${hx + 62} ${hy + 4} l8 6 l-10 4 z" fill="${c.nose}"/>
<path d="M${hx - 30} ${hy - 40} q10 14 4 30 M${hx - 8} ${hy - 50} q8 14 2 28" stroke="${c.stripe}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  const puffSpikes =
    puff > 1
      ? `<path d="M140 ${bodyY - 40} l-14 -14 M190 ${bodyY - 74} l-6 -18 M250 ${bodyY - 82} l0 -20 M306 ${bodyY - 70} l8 -16" stroke="${c.furDark}" stroke-width="6" stroke-linecap="round"/>`
      : '';
  const whiskers = `<path d="M${hx + 50} ${hy + 14} l52 -8 M${hx + 50} ${hy + 20} l52 6" stroke="${c.outline}" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>`;
  return svg(
    `<path d="${tailPath}" stroke="${c.outline}" stroke-width="${tw + 10}" fill="none" stroke-linecap="round"/><path d="${tailPath}" stroke="${c.fur}" stroke-width="${tw}" fill="none" stroke-linecap="round"/>` +
      legPaths +
      bodyShape +
      stripes +
      puffSpikes +
      ear +
      tuft +
      headShape +
      ruff +
      eye +
      mouth +
      whiskers,
  );
}

const walkA = (c) => sideCat(c, { legs: [[150, -22], [190, 18], [300, -18], [336, 22]] });
const walkB = (c) => sideCat(c, { legs: [[150, 18], [190, -22], [300, 22], [336, -18]] });
const standoff = (c) =>
  sideCat(c, { legs: [[150, -8], [186, 6], [300, -6], [334, 10]], arched: true, puff: 1.12, mouthOpen: true });

const LAYERS = {
  base, eyes: eyesLayer, blink, happy, sleep, privacy, overlay, tail,
  leftPaw, rightPaw, leftPawDown, rightPawDown, leftPawMouse, walkA, walkB, standoff,
};

for (const [id, c] of Object.entries(CATS)) {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  for (const [key, fn] of Object.entries(LAYERS)) {
    writeFileSync(join(dir, `${key}.svg`), fn(c));
  }
}
console.log('placeholder layers written to', root);
