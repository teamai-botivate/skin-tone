import assert from "node:assert/strict";
import { checkProductConsistency, planRequirementSpecs, lensMatchFitsRequirement } from "../src/lib/product-search";

const profile: any = {
  name: "Test", gender: "men", ageGroup: "25–34", height: "175 cm", photoUrl: "", bodyBuild: "Average",
  fit: "Regular", restrictions: [], appearance: { skinTone: "Medium", undertone: "Warm", confidence: 80, contrast: "Medium" },
  style: ["Traditional"], colorsLove: [], colorsAvoid: [], occasion: "Festival", impression: ["Elegant"], budget: "₹3K–₹7K",
};
const look: any = {
  id: "l1", title: "Dusty Rose Festive Kurta", note: "", category: "Festive", vibe: "", personaEnergy: "",
  palette: [], imageUrl: "", outfit: "Dusty rose silk kurta with ivory patiala salwar", outfitColor: "Dusty Rose",
  jewellery: "None", hairstyle: "", makeup: "None", footwear: "White traditional sandals", accessories: "None",
  confidence: 90, applicableCategories: ["outfit", "footwear", "accessories"], reasoning: [],
  pieces: [
    { category: "Top", name: "Dusty Rose Silk Kurta", detail: "Embroidered placket" },
    { category: "Bottom", name: "Ivory Patiala Salwar", detail: "" },
    { category: "Footwear", name: "White traditional sandals", detail: "" },
  ],
};

const specs = planRequirementSpecs(look, profile, "man", ["outfit", "footwear", "accessories"] as any);

// 1. No invented accessory when the look says "Accessories: None"
assert.equal(specs.filter((s) => s.category === "accessories").length, 0, "no pocket square / brooch is invented");

// 2. Traditional sandals under a kurta are ethnic sandals, searched as such
const foot = specs.find((s) => s.category === "footwear")!;
assert.equal(foot.itemSubcategory, "ethnic_sandals");
assert.match(foot.searchQuery, /kolhapuri/i);
assert.doesNotMatch(foot.searchQuery, /slides/i);

const check = (name: string, brand = "") =>
  checkProductConsistency(name, brand, "footwear", "https://www.amazon.in/dp/X", undefined, "man", "ethnic_sandals", "White", undefined, undefined, "Festival", undefined, "men", foot.itemTitle).isConsistent;

// 3. Sports slides / sliders / slippers are rejected; real ethnic sandals pass
assert.equal(check("adidas Men's Adilette Comfort Slides Sandal, White/White/Grey", "adidas"), false);
assert.equal(check("Campus Men SL-433 Sliders", "Campus"), false);
assert.equal(check("Men Genuine Leather Slippers | Handcrafted Luxury Slides", "Delefs"), false);
assert.equal(check("Men White Handcrafted Leather Kolhapuri Sandals", "Kolhapuri Chappal"), true);
assert.equal(check("Men White Embroidered Ethnic Sandals", "Mochi"), true);

// 4. Lens: a kolhapuri meets an ethnic-sandal requirement
assert.equal(lensMatchFitsRequirement(foot, "White Leather Kolhapuri Chappal for Men", "").ok, true);

// 5. Slides stay slides when the look names them
const slideLook = { ...look, outfit: "Linen shirt and shorts", title: "Beach day", footwear: "White slides",
  pieces: [{ category: "Footwear", name: "White slides", detail: "" }] };
const slideSpec = planRequirementSpecs(slideLook, { ...profile, occasion: "Beach vacation", style: ["Casual"] }, "man", ["footwear"] as any)
  .find((s) => s.category === "footwear")!;
assert.equal(slideSpec.itemSubcategory, "sandals");

console.log("✓ footwear and accessories follow the look");
