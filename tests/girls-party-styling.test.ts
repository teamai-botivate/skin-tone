import assert from "node:assert/strict";
import { checkProductConsistency, planRequirementSpecs } from "../src/lib/product-search";
import { SYSTEM_PROMPT } from "../src/lib/recommendation-prompt";

// Prompt: "Princess & Party" girls looks are real party dresses with party shoes
assert.match(SYSTEM_PROMPT, /Princess & Party \/ Birthday/);
assert.match(SYSTEM_PROMPT, /never a plain everyday cotton frock/);
assert.match(SYSTEM_PROMPT, /NEVER slides, flip-flops, sports or "cushioned" sandals/);

const profile: any = {
  name: "Kid", pronouns: "Kids / Girls styling", gender: "girl", ageGroup: "0-5", height: "", photoUrl: "",
  restrictions: [], appearance: { skinTone: "Medium", undertone: "Warm", confidence: 85, contrast: "Medium" },
  style: ["Princess & Party"], colorsLove: [], colorsAvoid: [], occasion: "Birthday", impression: [], budget: "No strict budget",
};
const look = (footwear: string): any => ({
  id: "l1", title: "Coral Party Dress", outfit: "Coral layered tulle party dress with sequin bodice", outfitColor: "Coral",
  jewellery: "None", makeup: "None", footwear, accessories: "None", applicableCategories: ["outfit", "footwear"],
  pieces: [
    { category: "Outfit", name: "Coral layered tulle party dress", detail: "Sequin bodice" },
    { category: "Footwear", name: footwear, detail: "" },
  ],
});

const foot = planRequirementSpecs(look("Girls cushioned sandals"), profile, "child", ["outfit", "footwear"] as any)
  .find((s) => s.category === "footwear")!;
assert.equal(foot.itemSubcategory, "party_sandals");
assert.match(foot.searchQuery, /party/i);
assert.doesNotMatch(foot.searchQuery, /slides/i);

const ok = (name: string, brand = "") =>
  checkProductConsistency(name, brand, "footwear", "https://www.amazon.in/dp/X", undefined, "child", "party_sandals", undefined, undefined, undefined, "Birthday", undefined, "girls", foot.itemTitle).isConsistent;
assert.equal(ok("WALK & WALKER Kids Summer Slides for Girls & Boys | Cartoon Printed Slip-On", "WALK & WALKER"), false);
assert.equal(ok("Girls Silver Embellished Ankle Strap Party Sandals", "Toothless"), true);

const mj = planRequirementSpecs(look("Gold glitter Mary Janes"), profile, "child", ["outfit", "footwear"] as any)
  .find((s) => s.category === "footwear")!;
assert.equal(mj.itemSubcategory, "flats");
assert.match(mj.searchQuery, /mary jane/i);

console.log("✓ girls party looks get party dresses and party shoes");

// A western party dress is never matched by ethnic wear or a costume
import { lensMatchFitsRequirement, westernDressMismatch } from "../src/lib/product-search";
const dressSpec = { category: "outfit" as const, itemTitle: "Girls Warm Pink Layered Tutu Dress", itemSubcategory: "dress" };
assert.equal(lensMatchFitsRequirement(dressSpec, "Girls Rajasthani Ghagra Choli Dress with Dupatta", "").ok, false);
assert.equal(lensMatchFitsRequirement(dressSpec, "Kids Haryanvi Traditional Dress Costume", "").ok, false);
assert.equal(lensMatchFitsRequirement(dressSpec, "Girls Pink Layered Tulle Tutu Party Dress", "").ok, true);
const dressOk = (name: string) =>
  checkProductConsistency(name, "", "outfit", "https://www.amazon.in/dp/X", undefined, "child", "dress", "Pink", undefined, undefined, "Birthday", undefined, "girls", dressSpec.itemTitle).isConsistent;
assert.equal(dressOk("Girls Punjabi Lehenga Choli Dress Set with Dupatta"), false);
assert.equal(dressOk("Girls Pink Layered Tulle Tutu Party Frock Dress"), true);
// An ethnic requirement is untouched
assert.equal(westernDressMismatch("Girls Lehenga Choli Dress", "Girls Lehenga Choli Set"), null);
console.log("✓ western party dresses reject ethnic sets and costumes");
