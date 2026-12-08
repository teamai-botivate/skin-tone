import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { planRequirementSpecs, checkProductConsistency, isOutfitColorMismatch } from "../src/lib/product-search";
logger.level = "fatal";

// A rust co-ord look: strapless crop top + high-waisted midi pencil skirt with a slit
const profile: any = {
  name: "A", pronouns: "she/her/women", gender: "female", ageGroup: "25–34",
  appearance: { skinTone: "Medium", undertone: "Warm" }, style: ["Western"], colorsLove: [], colorsAvoid: [],
  restrictions: [], occasion: "Date Night", impression: [], budget: "", customStyleNotes: "",
};
const lookOf = (extra: Record<string, unknown>): any => ({
  id: "look-01", title: "Sunset Co-ord", note: "", category: "", vibe: "", personaEnergy: "",
  palette: ["#B7410E", "#F5F0E1", "#D4A017"], jewellery: "", hairstyle: "", makeup: "", accessories: "",
  footwear: "Nude block heel mules", reasoning: [], confidence: 90, applicableCategories: ["outfit"], ...extra,
});
const skirtSpecOf = (look: any) => {
  const spec = planRequirementSpecs(look, profile, "woman", ["outfit"]).find((s) => s.itemSubcategory === "skirt");
  assert.ok(spec, "A skirt requirement is planned");
  return spec!;
};
const check = (spec: any, name: string, url = "https://www.myntra.com/skirts/x/1/buy") =>
  checkProductConsistency(name, "", "outfit", url, undefined, "woman", spec.itemSubcategory, spec.dominantColor,
    undefined, 999, profile.occasion, undefined, spec.targetGender, spec.itemTitle);

// 1. A skirt piece whose name states no colour takes the look's colour, not its own name
console.log("[Test 1] Skirt colour comes from the look...");
const noColourName = skirtSpecOf(lookOf({
  outfit: "Terracotta co-ord set: strapless crop top and high-waisted midi skirt", outfitColor: "#B7410E",
  pieces: [
    { category: "Top", name: "Strapless Crop Top", detail: "terracotta crepe" },
    { category: "Bottom", name: "High-Waisted Midi Skirt", detail: "pencil fit with a back slit" },
  ],
}));
assert.ok(!/skirt/i.test(noColourName.dominantColor || ""), `Colour is not the garment name (got ${noColourName.dominantColor})`);
assert.match(noColourName.dominantColor || "", /rust|terracotta/i, `Colour is the look's (got ${noColourName.dominantColor})`);
console.log("✓ Test 1 Passed:", noColourName.dominantColor);

// 2. Length, silhouette and print: only a midi pencil skirt (or a matching co-ord set) is kept
console.log("[Test 2] Skirt length, silhouette and print must match...");
const pencil = skirtSpecOf(lookOf({
  outfit: "Rust strapless bandeau crop top with a matching high-waisted midi pencil skirt with a side slit", outfitColor: "Rust",
  pieces: [
    { category: "Top", name: "Rust Strapless Bandeau Crop Top", detail: "Stretch crepe" },
    { category: "Bottom", name: "Rust High-Waisted Midi Pencil Skirt", detail: "Side slit, stretch crepe" },
  ],
}));
const rejected = [
  "Tandul Brown Women's Leather High Waisted Shorts Skirts Nightclub Party Mini Skirt",
  "RoseSeek Women's Polka Dots Skirt High Waisted A Line Mesh Skirts Flowy Maxi Skirt",
  "Jawdrobe Women's Georgette Ruffle Hem Long Flared Skirt Lightweight Soft Fabric",
  "Women Rust Tiered Flared Midi Skirt",
  "Women Rust Floral Printed Pencil Midi Skirt",
];
for (const name of rejected) assert.equal(check(pencil, name).isConsistent, false, `Rejected: ${name}`);
const accepted = [
  "SCORPIUS Women Red Top With Skirt Co-Ords Set",
  "Women Rust Solid Pencil Midi Skirt",
  "High-Waisted Straight Midi Skirt",
];
for (const name of accepted) assert.equal(check(pencil, name).isConsistent, true, `Kept: ${name}`);
console.log("✓ Test 2 Passed");

// 3. A flowy skirt requirement is not met by a pencil skirt
console.log("[Test 3] Flared requirement rejects pencil...");
const flared = skirtSpecOf(lookOf({
  outfit: "Mustard tiered flared maxi skirt with a white cotton top", outfitColor: "Mustard",
  pieces: [
    { category: "Top", name: "White Cotton Top", detail: "" },
    { category: "Bottom", name: "Mustard Tiered Flared Maxi Skirt", detail: "" },
  ],
}));
assert.equal(check(flared, "Women Mustard Bodycon Maxi Pencil Skirt").isConsistent, false, "Pencil is not flared");
assert.equal(check(flared, "Women Mustard Tiered Maxi Skirt").isConsistent, true, "Tiered maxi kept");
console.log("✓ Test 3 Passed");

// 4. Pale beige is not a rust garment; brown and beige still go together
console.log("[Test 4] Colour families...");
assert.equal(isOutfitColorMismatch("Beige Satin Skirt", "Rust"), true, "Beige is not rust");
assert.equal(isOutfitColorMismatch("Nude Skirt", "Terracotta"), true, "Nude is not terracotta");
assert.equal(isOutfitColorMismatch("Beige Trousers", "Brown"), false, "Beige still meets brown");
assert.equal(isOutfitColorMismatch("Rust Skirt", "Terracotta"), false, "Rust meets terracotta");
console.log("✓ Test 4 Passed");

console.log("\nAll skirt shape and colour matching tests passed.");
