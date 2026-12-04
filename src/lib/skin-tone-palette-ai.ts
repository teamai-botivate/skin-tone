import type OpenAI from "openai";
import { z } from "zod";
import { RECOMMENDATION_MODEL, type OpenAIRequestOptions } from "@/lib/openai-client";
import { logger } from "@/lib/logger";
import { getStylingContext } from "@/lib/styling-context";
import type { SkinTuneProfile } from "@/lib/skintune-schemas";
import { cleanPaletteColours, colourTheoryPalette, type SkinTonePalette } from "@/lib/skin-tone-palette";

// The stylist model decides which garment colours flatter THIS person from their skin tone,
// undertone and contrast. Nothing in code fixes the colours; colourTheoryPalette() is only the
// fallback when the model cannot be reached or returns an unusable palette.

export const PALETTE_SYSTEM_PROMPT = `You are LetStyle's personal colour analyst, an expert in colour theory for Indian and South Asian skin tones (and all skin tones).
From the person's skin tone (depth), undertone and contrast, decide which GARMENT colours flatter them and which do not.
- Undertone decides the colour temperature: warm undertones glow in golden, earthy and warm colours; cool undertones in blue-based, jewel and icy-clear colours; neutral undertones carry balanced shades from both.
- Depth decides intensity: deeper skin is flattered by saturated, rich colours and crisp contrast; lighter skin by softer, clearer colours. Never treat any skin tone as something to "hide" or "lighten".
- Contrast decides how bold the combinations can be: high contrast suits strong colour contrast; low contrast suits tonal, softer combinations.
- For children, choose cheerful, age-appropriate shades that still follow their undertone.
Return:
- bestColours: 8-10 garment colours that flatter this person, best first, each a common retail colour name a shopper would search for (e.g. "Emerald Green", "Mustard", "Royal Blue", "Rust", "Rose Pink") with its hex (#rrggbb).
- neutrals: 3-4 base colours (bottoms, inner layers, separates) that suit them, with hex.
- avoidColours: 3-6 colours that wash them out or clash with their undertone (names only). Never put a colour in both bestColours and avoidColours.
- summary: one warm, encouraging sentence on why these colours suit them.
Output JSON matching the schema.`;

const PALETTE_JSON_SCHEMA = {
  type: "object",
  properties: {
    bestColours: {
      type: "array",
      items: { type: "object", properties: { name: { type: "string" }, hex: { type: "string" } }, required: ["name", "hex"], additionalProperties: false },
    },
    neutrals: {
      type: "array",
      items: { type: "object", properties: { name: { type: "string" }, hex: { type: "string" } }, required: ["name", "hex"], additionalProperties: false },
    },
    avoidColours: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
  required: ["bestColours", "neutrals", "avoidColours", "summary"],
  additionalProperties: false,
} as const;

const PaletteOutputSchema = z.object({
  bestColours: z.array(z.object({ name: z.string(), hex: z.string() })),
  neutrals: z.array(z.object({ name: z.string(), hex: z.string() })),
  avoidColours: z.array(z.string()),
  summary: z.string(),
});

/** Who the palette is for: only what decides colours (no name, photo or other personal data). */
function paletteSubject(profile: SkinTuneProfile) {
  const ctx = getStylingContext(profile);
  return {
    skinTone: profile.appearance?.skinTone || "unspecified",
    undertone: profile.appearance?.undertone || "unspecified",
    contrast: profile.appearance?.contrast || "unspecified",
    audience: ctx.isKids ? "child" : ctx.isMan ? "adult man" : ctx.isWoman ? "adult woman" : "adult",
  };
}

// The same skin tone always gets the same palette within a server instance (and one model call)
const PALETTE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const paletteCache = new Map<string, { at: number; palette: SkinTonePalette }>();

export function clearPaletteCache() {
  paletteCache.clear();
}

/**
 * The person's skin-tone palette, decided by the stylist model. Falls back to the colour-theory
 * palette for their skin tone when the model fails or returns too few usable colours.
 */
export async function getSkinTonePalette(
  openai: OpenAI,
  profile: SkinTuneProfile,
  requestOptions?: OpenAIRequestOptions,
): Promise<SkinTonePalette> {
  const subject = paletteSubject(profile);
  const key = JSON.stringify(subject).toLowerCase();
  const cached = paletteCache.get(key);
  if (cached && Date.now() - cached.at < PALETTE_CACHE_TTL_MS) return cached.palette;

  try {
    const completion = await openai.chat.completions.create(
      {
        model: RECOMMENDATION_MODEL,
        messages: [
          { role: "system", content: PALETTE_SYSTEM_PROMPT },
          {
            role: "user",
            content: `Skin tone: ${subject.skinTone}\nUndertone: ${subject.undertone}\nContrast: ${subject.contrast}\nAudience: ${subject.audience}`,
          },
        ],
        response_format: { type: "json_schema", json_schema: { name: "skintune_colour_palette", strict: true, schema: PALETTE_JSON_SCHEMA } },
      },
      requestOptions,
    );
    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error("Palette model returned no content");
    const out = PaletteOutputSchema.parse(JSON.parse(raw));
    const avoid = out.avoidColours.map((s) => s.trim()).filter(Boolean);
    const avoided = new Set(avoid.map((s) => s.toLowerCase()));
    const bestColours = cleanPaletteColours(out.bestColours).filter((x) => !avoided.has(x.name.toLowerCase()));
    const neutrals = cleanPaletteColours(out.neutrals).filter((x) => !avoided.has(x.name.toLowerCase()));
    if (bestColours.length < 5 || neutrals.length < 1) throw new Error(`Palette too small (${bestColours.length} colours, ${neutrals.length} neutrals)`);
    const palette: SkinTonePalette = { bestColours, neutrals, avoidColours: avoid, summary: out.summary.trim(), source: "ai" };
    paletteCache.set(key, { at: Date.now(), palette });
    return palette;
  } catch (err) {
    if (requestOptions?.signal?.aborted) throw err;
    logger.warn({ err, skinTone: subject.skinTone, undertone: subject.undertone }, "Skin-tone palette model call failed; using the colour-theory palette");
    return colourTheoryPalette(profile.appearance);
  }
}
