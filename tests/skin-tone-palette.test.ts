import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { colourTheoryPalette, describePaletteForPrompt } from "../src/lib/skin-tone-palette";
import { buildUserPrompt } from "../src/lib/recommendation-prompt";
import { generateFallbackLooks } from "../src/features/recommendations/services/recommendation-engine";
import { resolveFootwearColour, planRequirementSpecs, isOutfitColorMismatch } from "../src/lib/product-search";
import { MAIN_COLOUR_TOKEN } from "../src/features/recommendations/services/fallback-colours";
import type { SkinTuneProfile } from "../src/lib/skintune-schemas";
logger.level = "fatal";

const profileOf = (appearance: SkinTuneProfile["appearance"], extra: Partial<SkinTuneProfile> = {}) =>
  ({
    name: "Asha", pronouns: "she/her/women", gender: "female", ageGroup: "25–34", height: "5'4\"",
    photoUrl: "", bodyPhotoUrl: "", appearance, bodyBuild: "", fit: "", style: ["Traditional"],
    colorsLove: ["Hot Pink"], colorsAvoid: ["Black"], restrictions: [], occasion: "Wedding Guest",
    impression: ["Elegant"], budget: "₹3K–₹7K", customStyleNotes: "", ...extra,
  }) as SkinTuneProfile;

// 1. Colour theory changes with skin tone: deep and light skin get different palettes
console.log("[Test 1] Palette depends on skin tone...");
const deepCool = colourTheoryPalette({ skinTone: "Deep", undertone: "Cool", confidence: 90 } as any);
const lightWarm = colourTheoryPalette({ skinTone: "Fair", undertone: "Warm", confidence: 90 } as any);
const mediumWarm = colourTheoryPalette({ skinTone: "Medium", undertone: "Warm", confidence: 90 } as any);
for (const p of [deepCool, lightWarm, mediumWarm]) {
  assert.ok(p.bestColours.length >= 5, "At least five best colours");
  assert.ok(p.neutrals.length >= 1, "At least one neutral");
  for (const c of [...p.bestColours, ...p.neutrals]) assert.match(c.hex, /^#[0-9a-f]{6}$/i, `${c.name} has a valid hex`);
  const avoid = new Set(p.avoidColours.map((c) => c.toLowerCase()));
  for (const c of p.bestColours) assert.ok(!avoid.has(c.name.toLowerCase()), `${c.name} is not both best and avoided`);
}
assert.notDeepEqual(deepCool.bestColours.map((c) => c.name), lightWarm.bestColours.map((c) => c.name), "Deep cool and fair warm differ");
assert.ok(colourTheoryPalette(undefined as any).bestColours.length >= 5, "Missing appearance still yields a palette");
console.log("✓ Test 1 Passed");

// 2. The prompt carries the skin-tone palette, not the old loved/avoided colours
console.log("[Test 2] Prompt uses the skin-tone palette...");
const profile = profileOf({ skinTone: "Deep", undertone: "Cool", confidence: 90 } as any);
const prompt = buildUserPrompt(profile, deepCool);
assert.ok(prompt.includes("COLOURS THAT SUIT THIS PERSON"), "Palette section present");
assert.ok(prompt.includes(describePaletteForPrompt(deepCool)), "Palette details present");
assert.ok(!/Hot Pink/.test(prompt), "Old loved colour does not reach the model");
assert.ok(!/colou?rs? (they )?love/i.test(prompt), "No loved-colour line");
console.log("✓ Test 2 Passed");

// 3. Fallback looks are recoloured from the palette
console.log("[Test 3] Fallback looks use palette colours...");
for (const [name, palette, p] of [
  ["deep cool", deepCool, profile],
  ["fair warm", lightWarm, profileOf({ skinTone: "Fair", undertone: "Warm", confidence: 90 } as any)],
  ["boy", mediumWarm, profileOf({ skinTone: "Medium", undertone: "Warm", confidence: 90 } as any, { pronouns: "he/him/men", gender: "male", ageGroup: "5–8" } as any)],
] as const) {
  const looks = generateFallbackLooks(p, palette);
  assert.equal(looks.length, 5, `${name}: five looks`);
  const allowedHex = new Set([...palette.bestColours, ...palette.neutrals].map((c) => c.hex.toLowerCase()));
  const mains = looks.map((l) => l.palette[0]?.toLowerCase());
  assert.equal(new Set(mains).size, 5, `${name}: every look has a different main colour`);
  for (const look of looks) {
    const text = JSON.stringify(look);
    assert.ok(!text.includes(MAIN_COLOUR_TOKEN), `${name}/${look.id}: colour placeholder replaced`);
    assert.ok(look.palette.length >= 1 && look.palette.length <= 3, `${name}/${look.id}: 1-3 palette hexes`);
    for (const hex of look.palette) assert.ok(allowedHex.has(hex.toLowerCase()), `${name}/${look.id}: ${hex} comes from the palette`);
    const main = palette.bestColours.find((c) => c.hex.toLowerCase() === look.palette[0].toLowerCase())!;
    assert.ok(main, `${name}/${look.id}: main colour is a best colour`);
    assert.ok(text.toLowerCase().includes(main.name.toLowerCase()), `${name}/${look.id}: main colour ${main.name} is named in the look`);
    for (const avoid of palette.avoidColours) {
      const clothing = [look.outfit, look.outfitColor, ...(look.pieces || []).filter((pc) => /^(top|bottom|layer|outer|base|outfit|dress|set)$/i.test(pc.category)).map((pc) => `${pc.name} ${pc.detail}`)].join(" ");
      assert.ok(!new RegExp(`\\b${avoid}\\b`, "i").test(clothing), `${name}/${look.id}: avoided colour ${avoid} not in clothing`);
    }
    const shoesAndBags = [look.footwear, look.accessories, ...(look.pieces || []).filter((pc) => /^(shoe|footwear|bag|accessories)$/i.test(pc.category)).map((pc) => pc.name)].join(" ");
    assert.ok(!new RegExp(`\\b${main.name}\\b`, "i").test(shoesAndBags), `${name}/${look.id}: shoes and bags are not in the outfit colour ${main.name}`);
  }
}
console.log("✓ Test 3 Passed");

// 4. Footwear is never searched in the outfit's own colour
console.log("[Test 4] Footwear colour complements the outfit...");
assert.equal(resolveFootwearColour("Embellished juttis", "Rust", "mojaris"), "Gold", "No colour named: festive juttis default to gold");
assert.equal(resolveFootwearColour("Leather loafers", "Maroon", "loafers"), "Tan", "No colour named: loafers default to tan");
assert.equal(resolveFootwearColour("Rust embellished juttis", "Rust", "mojaris"), "Gold", "Shoes in the outfit colour are replaced");
assert.equal(resolveFootwearColour("Maroon block heels", "Ruby Red", "heels"), "Nude", "A shade of the outfit colour is replaced too");
assert.match(resolveFootwearColour("Gold kolhapuris", "Gold", "sandals"), /gold/i, "Metallic footwear stays");
assert.match(resolveFootwearColour("Tan leather derbies", "Olive Green", "formal_shoes"), /tan|beige/i, "A neutral the look names stays");
for (const occasion of ["Wedding Guest", "Office", "Garba Night", "Date Night"]) {
  const p = profileOf({ skinTone: "Medium", undertone: "Warm", confidence: 90 } as any, { occasion });
  for (const look of generateFallbackLooks(p, mediumWarm)) {
    const mainName = mediumWarm.bestColours.find((c) => c.hex.toLowerCase() === look.palette[0].toLowerCase())!.name;
    const spec = planRequirementSpecs(look as any, p, "woman", ["outfit", "footwear"]).find((s) => s.category === "footwear");
    if (!spec) continue;
    assert.ok(isOutfitColorMismatch(spec.dominantColor || "", mainName) || /gold|silver|tan|nude|brown|black|white|beige/i.test(spec.dominantColor || ""),
      `${occasion}/${look.id}: footwear colour ${spec.dominantColor} is not the outfit colour ${mainName}`);
    assert.ok(!new RegExp(`\\b${mainName}\\b`, "i").test(spec.searchQuery), `${occasion}/${look.id}: footwear query avoids ${mainName}`);
  }
}
console.log("✓ Test 4 Passed");

console.log("\nAll skin-tone palette tests passed.");
