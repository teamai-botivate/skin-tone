// Colours for the offline fallback looks
// --------------------------------------
// The fallback looks (used only when the AI stylist cannot be reached) keep their garment
// designs, but never their own colours: every garment colour is replaced by a colour from the
// person's skin-tone palette. Each look gets a different best colour as its main colour, and the
// template's other garment colours (navy, off-white, ink, cream…) become the person's neutrals.

import type { LookRecommendation } from '@/types';
import type { PaletteColour, SkinTonePalette } from '@/lib/skin-tone-palette';

/** Placeholder the templates use for the look's main colour. */
export const MAIN_COLOUR_TOKEN = '__MAIN_COLOUR__';

// Garment colour words the templates use. Metallics (gold, silver, copper, bronze) are
// embellishment, not garment colour, and are left as they are.
const COLOUR_WORDS = [
  'midnight navy', 'navy blue', 'royal blue', 'sky blue', 'powder blue', 'ice blue', 'cobalt blue',
  'sea-glass', 'sea glass', 'sage green', 'olive green', 'emerald green', 'forest green', 'mint green',
  'bottle green', 'brick red', 'cedar brown', 'chocolate brown', 'dusty rose', 'rose pink', 'hot pink',
  'rani pink', 'blush pink', 'baby pink', 'off-white', 'off white', 'burnt orange', 'mustard yellow',
  'butter yellow', 'lemon yellow', 'deep plum', 'wine red',
  'navy', 'ink', 'sage', 'oat', 'brick', 'cocoa', 'marigold', 'cedar', 'slate', 'charcoal', 'grey',
  'gray', 'black', 'white', 'ivory', 'cream', 'beige', 'khaki', 'camel', 'taupe', 'nude', 'ecru',
  'red', 'maroon', 'burgundy', 'wine', 'crimson', 'rust', 'terracotta', 'orange', 'coral', 'peach',
  'apricot', 'salmon', 'yellow', 'mustard', 'lemon', 'pink', 'fuchsia', 'magenta', 'blush', 'rose',
  'mauve', 'lilac', 'lavender', 'violet', 'purple', 'plum', 'aubergine', 'teal', 'turquoise', 'aqua',
  'cyan', 'blue', 'cobalt', 'indigo', 'green', 'emerald', 'olive', 'mint', 'jade', 'brown',
  'chocolate', 'tan', 'mocha', 'berry', 'champagne',
].sort((a, b) => b.length - a.length);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const colourRe = () => new RegExp(`\\b(${COLOUR_WORDS.map(escapeRe).join('|')})\\b`, 'gi');

const CLOTHING_CATEGORIES = /^(top|bottom|layer|outer|base|outfit|dress|set)$/i;

/** Keeps the case style of the word it replaces ("navy chinos" -> "emerald green chinos"). */
function inCaseOf(original: string, name: string): string {
  return original[0] === original[0].toLowerCase() ? name.toLowerCase() : name;
}

/**
 * Recolours one fallback look from the person's palette. `index` picks its main colour so the
 * 5 looks show 5 different colours that suit the person.
 */
export function recolourLookFromPalette(look: LookRecommendation, index: number, palette: SkinTonePalette): LookRecommendation {
  const best = palette.bestColours;
  const main = best[index % best.length];
  const neutrals = palette.neutrals.filter((n) => n.name.toLowerCase() !== main.name.toLowerCase());
  const pieces = look.pieces || [];
  const clothingText = [
    look.outfitColor,
    look.outfit,
    look.title,
    look.note,
    ...pieces.filter((p) => CLOTHING_CATEGORIES.test(p.category)).flatMap((p) => [p.name, p.detail]),
  ].join(' \n ');

  // Each template colour gets one palette colour: the first is the main colour (unless the
  // template marks its main colour with the token), the rest become the person's neutrals
  const mapping = new Map<string, PaletteColour>();
  const hasToken = clothingText.includes(MAIN_COLOUR_TOKEN);
  let nextNeutral = 0;
  for (const m of clothingText.matchAll(colourRe())) {
    const word = m[0].toLowerCase();
    if (mapping.has(word)) continue;
    if (!hasToken && mapping.size === 0) {
      mapping.set(word, main);
    } else {
      const pool = neutrals.length > 0 ? neutrals : best.filter((b) => b !== main);
      mapping.set(word, pool[nextNeutral % pool.length]);
      nextNeutral++;
    }
  }

  // The token is our own placeholder, so it is replaced in every field (a dupatta or clutch
  // "in the main colour" too); other colour words are only swapped in clothing.
  const fillToken = <T extends string | undefined>(s: T): T =>
    (typeof s === 'string' ? s.split(MAIN_COLOUR_TOKEN).join(main.name) : s) as T;
  const recolour = (s: string | undefined) =>
    fillToken(s || '')
      .replace(colourRe(), (w) => {
        const to = mapping.get(w.toLowerCase());
        return to ? inCaseOf(w, to.name) : w;
      });

  const used = [...new Set([...mapping.values()].filter((c) => c !== main))];
  const hexes = [...new Set([main.hex, ...used.map((c) => c.hex), best[(index + 1) % best.length].hex])].slice(0, 3);

  // The colour reason is the person's own skin tone, never a fixed "warm undertone" line
  const colourReason = `${main.name} is one of the colours that suit your skin tone: ${palette.summary}`;
  const reasoning = (look.reasoning || []).map((r) => (/\b(undertone|skin\s*tone|complexion)\b/i.test(r) ? colourReason : recolour(r)));
  if (!reasoning.includes(colourReason)) reasoning.unshift(colourReason);

  return {
    ...look,
    jewellery: fillToken(look.jewellery),
    hairstyle: fillToken(look.hairstyle),
    makeup: fillToken(look.makeup),
    accessories: fillToken(look.accessories),
    footwear: fillToken(look.footwear),
    title: recolour(look.title),
    note: recolour(look.note),
    outfit: recolour(look.outfit),
    outfitColor: recolour(look.outfitColor),
    palette: hexes,
    pieces: pieces.map((p) =>
      CLOTHING_CATEGORIES.test(p.category)
        ? { ...p, name: recolour(p.name), detail: recolour(p.detail) }
        : { ...p, name: fillToken(p.name), detail: fillToken(p.detail) },
    ),
    reasoning: reasoning.slice(0, 5),
  };
}
