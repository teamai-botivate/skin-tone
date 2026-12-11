import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { buildLookEditPrompt } from "../src/lib/image-prompt";
import { structuralLookIssues } from "../src/lib/recommendation-prompt";
import { coOrdSetMismatch } from "../src/lib/product-search";
logger.level = "fatal";

// The real festive look that drifted: a sparse 'outfit' and pieces named only by type
const sparse: any = {
  id: "look-05", title: "Golden Yellow Sharara Set", note: "", outfit: "Golden Yellow Sharara Set", outfitColor: "#ffc300",
  pieces: [
    { category: "Outfit", name: "Sharara", detail: "Golden yellow sharara with intricate work and flares." },
    { category: "Top", name: "Top", detail: "Complementary sleeveless top with lace detailing." },
    { category: "Layer", name: "Dupatta", detail: "Contrasting cream dupatta with mirror work." },
  ],
  jewellery: "Layered pearl necklace", footwear: "Beige embellished sandals", accessories: "Golden clutch purse",
  hairstyle: "Loose straight hair", makeup: "Shimmering eyes", vibe: "Radiant", personaEnergy: "",
};
const profile: any = { pronouns: "she/her/women", gender: "female", ageGroup: "25–34", appearance: { skinTone: "Medium", undertone: "Warm" }, style: [], occasion: "Festival", customStyleNotes: "" };

console.log("[Test 1] The photo prompt carries each piece's own description...");
const prompt = buildLookEditPrompt(sparse, profile, { occasion: "Festival", details: "" } as any, null, { hasBodyPhoto: false });
assert.match(prompt, /sleeveless top with lace detailing/i, "The top's design reaches the photo");
assert.match(prompt, /cream dupatta with mirror work/i, "The dupatta's contrasting colour reaches the photo");
assert.match(prompt, /a top is not a kurta/i, "No swapping for a more common garment");
console.log("✓ Test 1 Passed");

console.log("[Test 2] Code checks catch pieces named only by type and an incomplete 'outfit'...");
const issues = structuralLookIssues([sparse]);
assert.ok(issues.some((i) => /named only "Top"/.test(i)), "Bare 'Top' flagged");
assert.ok(issues.some((i) => /named only "Dupatta"/.test(i)), "Bare 'Dupatta' flagged");
const good: any = {
  ...sparse,
  outfit: "Gold sleeveless lace kurti with a flared golden-yellow gota sharara and a cream mirror-work organza dupatta",
  pieces: [
    { category: "Top", name: "Gold Sleeveless Lace Kurti", detail: "" },
    { category: "Bottom", name: "Golden Yellow Gota Sharara", detail: "" },
    { category: "Layer", name: "Cream Mirror-Work Organza Dupatta", detail: "" },
    { category: "Jewellery", name: "Pearl Necklace", detail: "" },
  ],
};
assert.deepEqual(structuralLookIssues([good]), [], "A fully described look passes");
console.log("✓ Test 2 Passed");

console.log("[Test 3] A top-with-sharara look is met by a kurti sharara set, not a long kurta set...");
const req = "Sleeveless Lace Gold Top set with sharara";
assert.equal(coOrdSetMismatch("Women Yellow Sleeveless Lace Kurti with Sharara & Dupatta", req), null);
assert.equal(coOrdSetMismatch("Mustard Embroidered Short Kurta With Sharara and Dupatta", req), null);
assert.ok(coOrdSetMismatch("Yellow Straight Kurta With Sharara & Dupatta", req), "Straight kurta set is a different outfit");
assert.ok(coOrdSetMismatch("Yellow Anarkali Kurta Sharara Set", req), "Anarkali set is a different outfit");
assert.ok(coOrdSetMismatch("Yellow Kurti with Dhoti Pants Set", "Crop top with dhoti pants set"), "Crop-top dhoti set still excludes kurtis");
console.log("✓ Test 3 Passed");

console.log("\nAll look text / photo / shop agreement tests passed.");
