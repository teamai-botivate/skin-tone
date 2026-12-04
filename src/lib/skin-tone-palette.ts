// Skin-tone colour palette
// ------------------------
// The colours a look is built from come from the PERSON, not from code: the AI stylist reads
// their skin tone, undertone and contrast and decides which garment colours flatter them
// (see skin-tone-palette-ai.ts). This file holds what both server and client need: the palette
// type, its validation, and the colour-theory palette used only when the AI cannot be reached
// (and by the offline fallback looks). It has no server-only imports, so the client can use it.

export type PaletteColour = { name: string; hex: string };

export type SkinTonePalette = {
  /** Garment colours that flatter this person, best first (retail colour names). */
  bestColours: PaletteColour[];
  /** Base colours (for bottoms, inner layers, separates) that suit this person. */
  neutrals: PaletteColour[];
  /** Colours that wash this person out or clash with their undertone. */
  avoidColours: string[];
  /** One line on why these colours suit them. */
  summary: string;
  /** "ai": decided by the stylist model; "colour_theory": the offline colour-theory palette. */
  source: "ai" | "colour_theory";
};

type Appearance = { skinTone?: string; undertone?: string; contrast?: string } | undefined;

const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Keeps only well-formed colours (a name and a #rrggbb hex), without duplicates. */
export function cleanPaletteColours(colours: Array<{ name?: string; hex?: string }> | undefined): PaletteColour[] {
  const seen = new Set<string>();
  const out: PaletteColour[] = [];
  for (const c of colours || []) {
    const name = (c?.name || "").replace(/\s+/g, " ").trim();
    const hex = (c?.hex || "").trim();
    if (!name || !HEX_RE.test(hex) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, hex: hex.toLowerCase() });
  }
  return out;
}

export type SkinDepth = "light" | "medium" | "deep";
export type Undertone = "warm" | "cool" | "neutral";

/** Skin depth from the analysis label (Fair/Light, Medium/Tan, Deep/Rich). */
export function skinDepth(skinTone?: string): SkinDepth | undefined {
  const t = (skinTone || "").toLowerCase();
  if (/\b(fair|light|porcelain|ivory)\b/.test(t)) return "light";
  if (/\b(medium|tan|wheatish|olive|dusky)\b/.test(t)) return "medium";
  if (/\b(deep|rich|dark|ebony)\b/.test(t)) return "deep";
  return undefined;
}

/** Undertone from the analysis label; olive skin reads as neutral. */
export function undertoneOf(undertone?: string): Undertone | undefined {
  const u = (undertone || "").toLowerCase();
  if (/\bwarm|golden|yellow|peach/.test(u)) return "warm";
  if (/\bcool|pink|blue|rosy/.test(u)) return "cool";
  if (/\bneutral|olive|balanced/.test(u)) return "neutral";
  return undefined;
}

const c = (name: string, hex: string): PaletteColour => ({ name, hex });

/**
 * Standard seasonal colour theory by undertone and skin depth: warm undertones are flattered by
 * golden, earthy colours; cool undertones by blue-based jewel tones; neutral undertones by
 * balanced shades. Deeper skin carries saturated colour; lighter skin softer, clearer colour.
 * Used only when the AI stylist cannot be reached, so the person still gets colours chosen for
 * their skin tone rather than fixed ones.
 */
const COLOUR_THEORY: Record<Undertone, Record<SkinDepth, Omit<SkinTonePalette, "source">>> = {
  warm: {
    light: {
      bestColours: [c("Peach", "#f6b48f"), c("Coral", "#f88379"), c("Turquoise", "#40c4c0"), c("Mint Green", "#98d7b5"), c("Rose Pink", "#e8919e"), c("Mustard", "#d9a62e"), c("Olive Green", "#8a8f4a"), c("Camel", "#c19a6b")],
      neutrals: [c("Cream", "#f3e9d2"), c("Beige", "#d9c4a3"), c("Chocolate Brown", "#5c3a21")],
      avoidColours: ["Black", "Icy pastels", "Silver grey", "Neon shades"],
      summary: "Light skin with a warm undertone glows in soft, golden-based colours like peach, coral and turquoise; stark black and icy shades wash it out.",
    },
    medium: {
      bestColours: [c("Mustard", "#d9a62e"), c("Rust", "#b7472a"), c("Olive Green", "#7a7f3b"), c("Teal", "#00808a"), c("Emerald Green", "#1d7a54"), c("Coral", "#f26b5b"), c("Maroon", "#7b1e2b"), c("Terracotta", "#c0603f")],
      neutrals: [c("Cream", "#f3e9d2"), c("Camel", "#c19a6b"), c("Chocolate Brown", "#4e2f1d")],
      avoidColours: ["Pastel lilac", "Icy blue", "Grey", "Neon pink"],
      summary: "Medium skin with a warm undertone comes alive in earthy, golden colours like mustard, rust, olive and teal; cool pastels and greys make it look dull.",
    },
    deep: {
      bestColours: [c("Mustard", "#e0a526"), c("Emerald Green", "#0f7a4f"), c("Orange", "#e8701a"), c("Royal Blue", "#2a4fb0"), c("Maroon", "#7b1e2b"), c("Rust", "#b7472a"), c("Teal", "#007a80"), c("Fuchsia", "#c2187a")],
      neutrals: [c("Cream", "#f3e9d2"), c("Camel", "#c19a6b"), c("Chocolate Brown", "#3d2416")],
      avoidColours: ["Beige close to the skin", "Muddy brown", "Washed-out pastels", "Grey"],
      summary: "Deep skin with a warm undertone is flattered by rich, saturated colours like mustard, emerald and orange; muddy or skin-close beige shades fall flat.",
    },
  },
  cool: {
    light: {
      bestColours: [c("Rose Pink", "#e8919e"), c("Lavender", "#b9a3d6"), c("Sky Blue", "#8ec5e8"), c("Navy Blue", "#1f2f5a"), c("Berry", "#8e2a52"), c("Mauve", "#b784a7"), c("Emerald Green", "#1d7a54"), c("Burgundy", "#6d1a36")],
      neutrals: [c("White", "#ffffff"), c("Grey", "#9aa0a6"), c("Navy Blue", "#1f2f5a")],
      avoidColours: ["Orange", "Mustard", "Rust", "Camel"],
      summary: "Light skin with a cool undertone suits soft, blue-based colours like rose pink, lavender and navy; orange and mustard make it look sallow.",
    },
    medium: {
      bestColours: [c("Royal Blue", "#2a4fb0"), c("Emerald Green", "#0f7a4f"), c("Magenta", "#c2187a"), c("Berry", "#8e2a52"), c("Purple", "#6a3d9a"), c("Teal", "#00808a"), c("Rose Pink", "#d9708a"), c("Burgundy", "#6d1a36")],
      neutrals: [c("White", "#ffffff"), c("Charcoal", "#36454f"), c("Navy Blue", "#1f2f5a")],
      avoidColours: ["Orange", "Mustard", "Olive", "Warm beige"],
      summary: "Medium skin with a cool undertone shines in jewel tones like royal blue, emerald and magenta; orange, mustard and olive clash with it.",
    },
    deep: {
      bestColours: [c("Royal Blue", "#1f45b5"), c("Fuchsia", "#d0157f"), c("Emerald Green", "#0f7a4f"), c("Purple", "#5b2c91"), c("Rani Pink", "#c71570"), c("Ruby Red", "#9b111e"), c("Cobalt Blue", "#0047ab"), c("Teal", "#007a80")],
      neutrals: [c("White", "#ffffff"), c("Charcoal", "#36454f"), c("Black", "#111111")],
      avoidColours: ["Beige", "Muddy brown", "Dull olive", "Washed-out pastels"],
      summary: "Deep skin with a cool undertone is striking in bold jewel tones like royal blue, fuchsia and emerald, with crisp white; beige and muddy browns dull it.",
    },
  },
  neutral: {
    light: {
      bestColours: [c("Blush Pink", "#f2c4ce"), c("Sage Green", "#9caf88"), c("Dusty Rose", "#c48b92"), c("Teal", "#2f8f8f"), c("Navy Blue", "#1f2f5a"), c("Mauve", "#b784a7"), c("Powder Blue", "#a9c7e3"), c("Soft Coral", "#f19a87")],
      neutrals: [c("Off-White", "#f5f1e8"), c("Beige", "#d9c4a3"), c("Grey", "#9aa0a6")],
      avoidColours: ["Neon shades", "Very dark heavy colours head to toe"],
      summary: "Light skin with a neutral undertone suits soft, balanced colours like blush, sage and dusty rose; harsh neons overpower it.",
    },
    medium: {
      bestColours: [c("Teal", "#00808a"), c("Emerald Green", "#1d7a54"), c("Maroon", "#7b1e2b"), c("Rose Pink", "#d9708a"), c("Navy Blue", "#1f2f5a"), c("Olive Green", "#7a7f3b"), c("Mustard", "#d4a02b"), c("Plum", "#6e3b5e")],
      neutrals: [c("Off-White", "#f5f1e8"), c("Beige", "#d4bc98"), c("Charcoal", "#36454f")],
      avoidColours: ["Neon shades", "Very pale pastels"],
      summary: "Medium skin with a neutral undertone carries both warm and cool shades; balanced mid-tones like teal, emerald and maroon flatter it most.",
    },
    deep: {
      bestColours: [c("Emerald Green", "#0f7a4f"), c("Royal Blue", "#2a4fb0"), c("Maroon", "#7b1e2b"), c("Mustard", "#e0a526"), c("Magenta", "#c2187a"), c("Teal", "#007a80"), c("Purple", "#5b2c91"), c("Coral", "#f26b5b")],
      neutrals: [c("White", "#ffffff"), c("Camel", "#c19a6b"), c("Charcoal", "#36454f")],
      avoidColours: ["Beige close to the skin", "Washed-out pastels"],
      summary: "Deep skin with a neutral undertone is flattered by rich, saturated colours like emerald, royal blue and maroon; skin-close beige and pale pastels fade into it.",
    },
  },
};

/**
 * The colour-theory palette for this person's skin tone and undertone (used when the AI stylist
 * is unavailable). An unknown depth or undertone takes the balanced middle (medium / neutral).
 */
export function colourTheoryPalette(appearance: Appearance): SkinTonePalette {
  const depth = skinDepth(appearance?.skinTone) ?? "medium";
  const tone = undertoneOf(appearance?.undertone) ?? "neutral";
  const p = COLOUR_THEORY[tone][depth];
  return {
    bestColours: p.bestColours.map((x) => ({ ...x })),
    neutrals: p.neutrals.map((x) => ({ ...x })),
    avoidColours: [...p.avoidColours],
    summary: p.summary,
    source: "colour_theory",
  };
}

/** The palette as written into a prompt for the stylist model. */
export function describePaletteForPrompt(palette: SkinTonePalette): string {
  const list = (xs: PaletteColour[]) => xs.map((x) => `${x.name} (${x.hex})`).join(", ");
  return [
    `- Why: ${palette.summary}`,
    `- Best garment colours: ${list(palette.bestColours)}`,
    `- Neutrals that suit them: ${list(palette.neutrals)}`,
    `- Colours that do not suit them (never use for garments): ${palette.avoidColours.join(", ") || "none"}`,
  ].join("\n");
}
