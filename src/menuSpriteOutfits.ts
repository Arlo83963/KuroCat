import { getBuiltinSpriteOutfits } from './builtinSprites';
import { getActiveLocale, t } from './i18n';
import {
  SPRITE_OUTFIT_SLOTS,
  type Sprite2DOutfitPart,
  type Sprite2DOutfitSelection,
  type Sprite2DOutfitSlot,
} from './wardrobeTypes';

/**
 * Menu picker for the built-in sprite cats' mix-and-match outfits (小博 / 咖喱): one strip per
 * slot (clothes, head, neck, tail). Each slot is chosen independently and remembered per cat.
 */
export interface SpriteOutfitHost {
  getCatId(): string;
  getOutfits(): Record<string, Sprite2DOutfitSelection> | undefined;
  setOutfits(next: Record<string, Sprite2DOutfitSelection>): void;
}

let host: SpriteOutfitHost | null = null;
let renderedKey = '';

function partLabel(part: Sprite2DOutfitPart): string {
  return getActiveLocale().startsWith('zh') ? part.name : part.nameEn || part.name;
}

function wornFor(catId: string): Sprite2DOutfitSelection {
  return { ...(host?.getOutfits()?.[catId] ?? {}) };
}

function commit(catId: string, sel: Sprite2DOutfitSelection): void {
  if (!host) return;
  const clean: Sprite2DOutfitSelection = {};
  for (const slot of SPRITE_OUTFIT_SLOTS) {
    if (sel[slot]) clean[slot] = sel[slot];
  }
  const all = { ...(host.getOutfits() ?? {}) };
  if (Object.keys(clean).length > 0) all[catId] = clean;
  else delete all[catId];
  host.setOutfits(all);
}

function render(block: HTMLElement, catId: string, parts: Sprite2DOutfitPart[]): void {
  for (const row of Array.from(block.querySelectorAll<HTMLElement>('[data-outfit-slot]'))) {
    const slot = row.dataset.outfitSlot as Sprite2DOutfitSlot;
    const strip = row.querySelector<HTMLElement>('.sprite-outfit-strip');
    if (!strip) continue;
    const slotParts = parts.filter((p) => p.slot === slot);
    row.classList.toggle('hidden', slotParts.length === 0);
    strip.replaceChildren();
    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'sprite-outfit-chip none';
    none.dataset.outfitPart = '';
    none.textContent = t('menu.outfit_none');
    none.title = t('menu.outfit_none');
    strip.appendChild(none);
    for (const part of slotParts) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'sprite-outfit-chip';
      chip.dataset.outfitPart = part.id;
      chip.title = partLabel(part);
      chip.setAttribute('aria-label', partLabel(part));
      if (part.thumbUrl) {
        const img = document.createElement('img');
        img.src = part.thumbUrl;
        img.alt = '';
        img.loading = 'lazy';
        chip.appendChild(img);
      } else {
        chip.textContent = partLabel(part).slice(0, 2);
      }
      strip.appendChild(chip);
    }
  }
  renderedKey = `${catId}:${getActiveLocale()}`;
}

/** Show the picker for the current cat (hidden for cats without outfits) and mark worn parts. */
export function syncSpriteOutfitPicker(): void {
  const block = document.getElementById('sprite-outfit-block');
  if (!block || !host) return;
  const catId = host.getCatId();
  const parts = getBuiltinSpriteOutfits(catId);
  block.classList.toggle('hidden', parts.length === 0);
  if (parts.length === 0) return;
  if (renderedKey !== `${catId}:${getActiveLocale()}`) render(block, catId, parts);
  const worn = wornFor(catId);
  for (const row of Array.from(block.querySelectorAll<HTMLElement>('[data-outfit-slot]'))) {
    const slot = row.dataset.outfitSlot as Sprite2DOutfitSlot;
    for (const chip of Array.from(row.querySelectorAll<HTMLElement>('[data-outfit-part]'))) {
      const active = (chip.dataset.outfitPart || null) === (worn[slot] ?? null);
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-checked', active ? 'true' : 'false');
    }
  }
}

export function initSpriteOutfitPicker(h: SpriteOutfitHost): void {
  host = h;
  const block = document.getElementById('sprite-outfit-block');
  if (!block) return;
  block.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const catId = h.getCatId();
    const parts = getBuiltinSpriteOutfits(catId);
    if (target.closest('#sprite-outfit-clear')) {
      commit(catId, {});
    } else if (target.closest('#sprite-outfit-random')) {
      // Random look: always clothes, and each accessory slot about half the time.
      const sel: Sprite2DOutfitSelection = {};
      for (const slot of SPRITE_OUTFIT_SLOTS) {
        const options = parts.filter((p) => p.slot === slot);
        if (options.length === 0 || (slot !== 'top' && Math.random() < 0.5)) continue;
        sel[slot] = options[Math.floor(Math.random() * options.length)].id;
      }
      commit(catId, sel);
    } else {
      const chip = target.closest<HTMLElement>('[data-outfit-part]');
      const row = chip?.closest<HTMLElement>('[data-outfit-slot]');
      if (!chip || !row) return;
      const slot = row.dataset.outfitSlot as Sprite2DOutfitSlot;
      const sel = wornFor(catId);
      sel[slot] = chip.dataset.outfitPart || null;
      commit(catId, sel);
    }
    syncSpriteOutfitPicker();
  });
}
