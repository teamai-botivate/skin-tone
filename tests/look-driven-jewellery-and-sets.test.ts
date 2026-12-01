import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import {
  checkProductConsistency,
  consolidateOutfitSets,
  extractDynamicLookAccessories,
  planRequirementSpecs,
} from "../src/lib/product-search";
import type { LookRecommendation, SkinTuneProfile } from "../src/lib/skintune-schemas";
logger.level = "fatal";

console.log("======================================================================");
console.log("REGRESSION TEST SUITE: WHOLE-SET OUTFITS AND LOOK-DRIVEN JEWELLERY");
console.log("======================================================================");

const profileFor = (occasion: string, style: string[], man = false) =>
  ({
    name: "", pronouns: man ? "he/him/men" : "she/her/women", gender: man ? "male" : "female", ageGroup: "25–34",
    height: "", photoUrl: "", bodyPhotoUrl: "", appearance: { skinTone: "Medium", undertone: "Warm", confidence: 90, contrast: "Medium" },
    bodyBuild: "", fit: "", style, colorsLove: [], colorsAvoid: [], restrictions: [], occasion, impression: [], budget: "", customStyleNotes: "",
  }) as SkinTuneProfile;
const woman = profileFor("Diwali", ["Traditional"]);
const look = (id: string, fields: Partial<LookRecommendation>) =>
  ({ id, title: id, note: "", outfitColor: "", palette: [], pieces: [], outfit: "", jewellery: "", accessories: "", footwear: "", ...fields }) as LookRecommendation;
const outfitSpecs = (lk: LookRecommendation, profile = woman, persona: "woman" | "man" = "woman") =>
  planRequirementSpecs(lk, profile, persona, ["outfit"]).filter((s) => s.category === "outfit");

// ---------------------------------------------------------------------------------------------
console.log("\n[1] A saree look is shopped as the saree only (no separate blouse)...");
for (const lk of [
  look("saree-pieces", { outfit: "Dusty rose Kanjeevaram silk saree with gold embroidered blouse", pieces: [{ category: "Outfit", name: "Dusty rose Kanjeevaram silk saree", detail: "" }, { category: "Top", name: "Gold embroidered blouse", detail: "" }] }),
  look("saree-text", { outfit: "Lavender satin saree with cape blouse" }),
  look("saree-jacket", { outfit: "Banarasi silk saree with organza blouse and cropped brocade jacket", pieces: [{ category: "Outfit", name: "Banarasi silk saree", detail: "" }, { category: "Top", name: "Sheer organza blouse", detail: "" }, { category: "Layer", name: "Cropped brocade jacket", detail: "" }] }),
]) {
  const specs = outfitSpecs(lk);
  assert.deepEqual(specs.map((s) => s.itemSubcategory), ["saree"], `${lk.id}: ${specs.map((s) => s.itemTitle).join(" | ")}`);
}
console.log("✓ Passed");

console.log("\n[2] Kurta / anarkali / lehenga / sherwani sets are ONE requirement (no separate bottom or dupatta)...");
const sets: Array<[string, LookRecommendation, string, RegExp, "woman" | "man"]> = [
  ["kurta + palazzo + dupatta", look("k1", { outfit: "Terracotta embroidered straight kurta with matching palazzo and net dupatta", pieces: [{ category: "Top", name: "Terracotta embroidered straight kurta", detail: "" }, { category: "Bottom", name: "Terracotta palazzo", detail: "" }, { category: "Layer", name: "Terracotta net dupatta", detail: "" }] }), "kurta", /kurta set with palazzo and dupatta/i, "woman"],
  ["anarkali + dhoti + dupatta", look("k2", { outfit: "Mauve sleeveless anarkali kurta with dhoti pants and sheer net dupatta" }), "kurta", /anarkali kurta set with dhoti and dupatta/i, "woman"],
  ["kurta + sharara", look("k3", { outfit: "Terracotta short kurta with flared sharara pants", pieces: [{ category: "Top", name: "Terracotta short embroidered kurta", detail: "" }, { category: "Bottom", name: "Terracotta flared sharara pants", detail: "" }] }), "kurta", /kurta set with sharara/i, "woman"],
  ["lehenga + choli + dupatta", look("l1", { outfit: "Pink mirror-work lehenga with embroidered choli and dupatta", pieces: [{ category: "Bottom", name: "Pink mirror-work lehenga skirt", detail: "" }, { category: "Top", name: "Pink embroidered choli", detail: "" }, { category: "Layer", name: "Pink net dupatta", detail: "" }] }), "lehenga", /lehenga skirt set with choli and dupatta/i, "woman"],
];
for (const [label, lk, subcat, queryRe, persona] of sets) {
  const specs = outfitSpecs(lk, woman, persona);
  assert.equal(specs.length, 1, `${label}: one requirement, got ${specs.map((s) => s.itemTitle).join(" | ")}`);
  assert.equal(specs[0].itemSubcategory, subcat, label);
  assert.match(specs[0].searchQuery, queryRe, `${label}: ${specs[0].searchQuery}`);
}
// The set keeps its main garment's design/fabric: a net dupatta or flared sharara does not make a net/flared kurta
const kurtaSet = outfitSpecs(sets[2][1])[0];
assert.ok(!/^flared/i.test(kurtaSet.itemTitle) && !/\bflared\b.*kurta set/i.test(kurtaSet.searchQuery.split(" with ")[0]), kurtaSet.searchQuery);
const netCheck = outfitSpecs(sets[0][1])[0];
assert.ok(!/\bnet\b/i.test(netCheck.searchQuery.split(" with ")[0]), netCheck.searchQuery);
// Men: kurta + churidar is one set; the Nehru jacket stays its own item
const menSpecs = outfitSpecs(look("m1", { outfit: "Ivory silk kurta with churidar pyjama and maroon Nehru jacket", pieces: [{ category: "Top", name: "Ivory silk kurta", detail: "" }, { category: "Bottom", name: "Ivory churidar pyjama", detail: "" }, { category: "Layer", name: "Maroon Nehru jacket", detail: "" }] }), profileFor("Wedding", ["Traditional"], true), "man");
assert.deepEqual(menSpecs.map((s) => s.itemSubcategory).sort(), ["kurta", "nehru_jacket"]);
assert.match(menSpecs.find((s) => s.itemSubcategory === "kurta")!.searchQuery, /kurta set with churidar/i);
console.log("✓ Passed");

console.log("\n[3] Western bottoms and western looks are not merged...");
const kurtiJeans = outfitSpecs(look("w1", { outfit: "White chikankari short kurti with blue jeans", pieces: [{ category: "Top", name: "White chikankari short kurti", detail: "" }, { category: "Bottom", name: "Blue straight jeans", detail: "" }] }));
assert.deepEqual(kurtiJeans.map((s) => s.itemSubcategory).sort(), ["kurta", "trousers"], "kurti + jeans stay two items");
const shirtTrousers = outfitSpecs(look("w2", { outfit: "White linen shirt with beige trousers", pieces: [{ category: "Top", name: "White linen shirt", detail: "" }, { category: "Bottom", name: "Beige tailored trousers", detail: "" }] }));
assert.deepEqual(shirtTrousers.map((s) => s.itemSubcategory).sort(), ["shirt", "trousers"]);
assert.deepEqual(consolidateOutfitSets([{ type: "one_piece", subcat: "dress", rawTitle: "Navy satin gown" }]).map((g) => g.subcat), ["dress"]);
console.log("✓ Passed");

// ---------------------------------------------------------------------------------------------
console.log("\n[4] Jewellery is searched in each look's own words, for every style, whatever the profile...");
const styleLooks: Array<[LookRecommendation, string[]]> = [
  [look("gown", { outfit: "Navy satin one-shoulder gown", jewellery: "Delicate diamond drop earrings and a slim tennis bracelet" }), ["women Delicate diamond drop earrings", "women Slim tennis bracelet"]],
  [look("casual", { outfit: "Blue straight jeans with white crop top", jewellery: "Minimal gold hoops" }), ["women Minimal gold hoops"]],
  [look("saree", { outfit: "Dusty rose Kanjeevaram saree", jewellery: "Kundan & pearl jhumkas and gold bangles" }), ["women Kundan & pearl jhumkas", "women Gold bangles"]],
  [look("office", { outfit: "Charcoal pantsuit", jewellery: "Small pearl studs" }), ["women Small pearl studs"]],
  [look("party", { outfit: "Black sequin slip dress", jewellery: "Statement crystal chandelier earrings" }), ["women Statement crystal chandelier earrings"]],
  [look("indowestern", { outfit: "Ivory cape top with dhoti pants", jewellery: "Oxidised silver tribal choker" }), ["women Oxidised silver tribal choker"]],
];
for (const profile of [profileFor("Diwali", ["Traditional"]), profileFor("Office", ["Classic"]), profileFor("Cocktail party", ["Glam"])]) {
  for (const [lk, expected] of styleLooks) {
    const queries = planRequirementSpecs(lk, profile, "woman", ["jewellery"]).map((s) => s.searchQuery);
    assert.deepEqual(queries, expected, `${lk.id} under a ${profile.occasion} profile`);
    assert.ok(queries.every((q) => !/\b(zaveri|priyaasi|giva|myntra|nykaa|ajio|kundan jhumkas zaveri)\b/i.test(q) || /kundan/i.test(lk.jewellery)), `no brand/store/template words: ${queries}`);
  }
}
console.log("✓ Passed");

console.log("\n[5] A look without jewellery gets none (nothing is invented)...");
for (const profile of [profileFor("Diwali", ["Traditional"]), profileFor("Office", ["Classic"]), profileFor("Wedding", ["Traditional"], true)]) {
  for (const jewellery of ["", "None", "none needed"]) {
    const persona = profile.gender === "male" ? "man" : "woman";
    const specs = planRequirementSpecs(look("plain", { outfit: "Charcoal pantsuit", jewellery }), profile, persona, ["jewellery"]);
    assert.deepEqual(specs, [], `no jewellery invented for "${jewellery}" (${profile.occasion}, ${persona})`);
  }
}
console.log("✓ Passed");

console.log("\n[6] Extraction keeps shared descriptors and several pieces of one type...");
const extract = (jewellery: string) => extractDynamicLookAccessories(look("x", { jewellery }), "woman").map((a) => `${a.type}:${a.title}`);
assert.deepEqual(extract("Kundan & pearl jhumkas and gold bangles"), ["earrings:Kundan & pearl jhumkas", "bracelet:Gold bangles"]);
assert.deepEqual(extract("Gold hoops and diamond studs"), ["earrings:Gold hoops", "earrings:Diamond studs"]);
assert.deepEqual(extract("Gold pendant with emerald drop"), ["necklace:Gold pendant with emerald drop"]);
assert.deepEqual(extract("None"), []);
const merged = extractDynamicLookAccessories(look("y", { jewellery: "Kundan gold jhumkas", pieces: [{ category: "Jewellery", name: "Gold jhumkas", detail: "" }] }), "woman");
assert.deepEqual(merged.map((a) => a.title), ["Kundan gold jhumkas"], "the same piece named twice is kept once, most descriptive");
console.log("✓ Passed");

console.log("\n[7] Validation: minimal vs statement from the look's words; the product must be the piece...");
const check = (req: string, subcat: string, title: string, url = "https://www.myntra.com/earrings/brand/slug/31111111/buy") =>
  checkProductConsistency(title, "Brand", "jewellery", url, undefined, "woman", subcat, undefined, undefined, undefined, "Diwali", undefined, "women", req).isConsistent;
assert.equal(check("Kundan & pearl jhumkas", "earrings", "Kundan Pearl Jhumka Earrings"), true, "a traditional look's jhumkas are no longer rejected as 'not minimal'");
assert.equal(check("Kundan & pearl jhumkas", "earrings", "Gold Tiny Solitaire Studs"), false);
assert.equal(check("Minimal gold hoops", "earrings", "Gold-Plated Minimal Hoop Earrings"), true);
assert.equal(check("Minimal gold hoops", "earrings", "Kundan Chandbali Earrings"), false);
assert.equal(check("Pearl drop earrings", "earrings", "Pearl Drop Earrings for Saree and Lehenga"), true, "'for saree' says what they go with");
for (const t of ["Kanjeevaram Silk Sarees", "Dusty Rose Silk Sari with Blouse Piece", "Embroidered Net Lehenga Choli Set", "Rust Net Dupatta", "Zaveri Pearls Kundan & Pearls Jewellery Set", "Pearl Necklace"]) {
  assert.equal(check("Pearl drop earrings", "earrings", t), false, `earrings reject "${t}"`);
}
assert.equal(check("Kanjeevaram silk", "earrings", "Women Dusty Rose Woven Design Kanjeevaram Silk Blend", "https://www.myntra.com/sarees/kalini/x/32222222/buy"), false, "a saree filed under /sarees/ is not earrings");
assert.equal(check("Fine rose-gold bangle", "bracelet", "Set of 4 Rose Gold Bangles"), true);
assert.equal(check("Fine rose-gold bangle", "bracelet", "Zaveri Pearls Gold Toned Traditional Kundan Jewellery Set"), false);
assert.equal(check("Classic analog watch", "watch", "Titan Women Analog Watch", "https://www.myntra.com/watches/titan/x/34444444/buy"), true);
console.log("✓ Passed");

console.log("\n[8] Indo-western crop top + dhoti/palazzo + jacket is ONE co-ord set; only sets match it...");
const teal = look("teal", {
  outfit: "Teal Dhoti Set", outfitColor: "Teal",
  pieces: [
    { category: "Top", name: "Crop Top", detail: "Teal silk crop top with intricate gold embroidery." },
    { category: "Bottom", name: "Dhoti Pants", detail: "Teal dhoti pants crafted from soft, breathable fabric." },
    { category: "Layer", name: "Long Overlay", detail: "Sheer champagne gold long overlay with delicate sequins." },
  ],
});
const tealSpecs = outfitSpecs(teal);
assert.deepEqual(tealSpecs.map((s) => s.itemSubcategory), ["co_ord_set"], tealSpecs.map((s) => s.itemTitle).join(" | "));
assert.match(tealSpecs[0].searchQuery, /teal .*crop top set with dhoti pants and jacket$/i, tealSpecs[0].searchQuery);
const setCheck = (title: string) =>
  checkProductConsistency(title, "Brand", "outfit", "https://www.myntra.com/co-ords/b/x/31111111/buy", undefined, "woman", "co_ord_set", "Teal", undefined, undefined, "Cocktail party", undefined, "women", tealSpecs[0].itemTitle).isConsistent;
for (const t of ["Women Crop Top Dhoti Ethnic Jacket Set", "Thread Work Crop Top With Dhoti Pants & Shrug", "Teal 3 Piece Co-ord Set"]) assert.equal(setCheck(t), true, t);
for (const t of ["Inddus Teal Blue Floral Embroidered Crop Top", "Teal Embroidered Lehenga Choli Set", "Teal Anarkali Kurta Set with Dupatta", "Teal Silk Saree with Blouse"]) assert.equal(setCheck(t), false, t);
// The look's bottom is a dhoti: a palazzo, sharara or skirt set is a different outfit
for (const t of ["Women Crop Top Palazzo Ethnic Jacket Set", "Teal Sharara And Crop Top Set", "Teal Crop Top & Drape Skirt Set"]) assert.equal(setCheck(t), false, t);
// A western crop top with jeans and a denim jacket stays three separate items
const western = outfitSpecs(look("west", { outfit: "White crop top with blue jeans and denim jacket", pieces: [{ category: "Top", name: "White crop top", detail: "" }, { category: "Bottom", name: "Blue jeans", detail: "" }, { category: "Layer", name: "Denim jacket", detail: "" }] }));
assert.deepEqual(western.map((s) => s.itemSubcategory).sort(), ["crop_top", "jacket", "trousers"]);
console.log("✓ Passed");

console.log("\n======================================================================");
console.log("ALL WHOLE-SET AND LOOK-DRIVEN JEWELLERY TESTS PASSED");
console.log("======================================================================");
