import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { extractDynamicLookAccessories, jewelleryKindMismatch } from "../src/lib/product-search";
import { buildJewelleryInstruction } from "../src/lib/image-prompt";
import { SYSTEM_PROMPT } from "../src/lib/recommendation-prompt";
logger.level = "fatal";

const look = (jewellery: string, pieces: Array<{ category: string; name: string; detail: string }> = []): any => ({
  id: "look-01", title: "Rooftop Co-ord", note: "", outfit: "Rust strapless crop top and midi pencil skirt",
  jewellery, accessories: "", pieces,
});

// 1. The stylist is told to name current, specific, shoppable jewellery
console.log("[Test 1] Recommendation prompt asks for current, specific jewellery...");
assert.match(SYSTEM_PROMPT, /JEWELLERY STYLING/);
assert.match(SYSTEM_PROMPT, /in fashion now/);
assert.match(SYSTEM_PROMPT, /Never default to dated or generic choices/);
assert.match(SYSTEM_PROMPT, /ear cuff/);
console.log("✓ Test 1 Passed");

// 2. Modern pieces are recognised as the right kind of jewellery for shopping
console.log("[Test 2] Ear cuffs, climbers, nose rings and anklets are classified correctly...");
const types = (j: string) => extractDynamicLookAccessories(look(j), "woman").map((a) => `${a.type}:${a.title}`);
assert.deepEqual(types("Gold ear cuff with a single pearl"), ["earrings:Gold ear cuff with single pearl"]);
assert.deepEqual(types("Sculptural gold ear climbers, gold tennis bracelet"), ["earrings:Sculptural gold ear climbers", "bracelet:Gold tennis bracelet"]);
assert.deepEqual(types("Polki nose ring"), ["nose_ring:Polki nose ring"]);
assert.deepEqual(types("Silver ghungroo anklet"), ["anklet:Silver ghungroo anklet"]);
assert.deepEqual(types("Stackable gold rings"), ["ring:Stackable gold rings"]);
console.log("✓ Test 2 Passed");

// 3. An ear cuff is not met by a cuff bracelet (and the reverse)
console.log("[Test 3] Ear cuff vs cuff bracelet...");
assert.equal(jewelleryKindMismatch("Gold ear cuff", "Gold Plated Ear Cuff"), null);
assert.ok(jewelleryKindMismatch("Gold ear cuff", "Gold Plated Cuff Bracelet"));
assert.ok(jewelleryKindMismatch("Gold cuff bracelet", "Gold Plated Ear Cuff"));
console.log("✓ Test 3 Passed");

// 4. The photo renders exactly the named pieces, as current fashion jewellery
console.log("[Test 4] Image prompt renders the named pieces...");
const withJewellery = buildJewelleryInstruction(look("Chunky gold dome hoops, layered dainty gold chains", [
  { category: "Jewellery", name: "Gold tennis bracelet", detail: "slim" },
]));
assert.match(withJewellery, /Chunky gold dome hoops, layered dainty gold chains/);
assert.match(withJewellery, /Gold tennis bracelet/);
assert.match(withJewellery, /exactly these pieces and no others/);
assert.match(withJewellery, /never a generic, dated/);
assert.match(buildJewelleryInstruction(look("None.")), /wears no jewellery/);
console.log("✓ Test 4 Passed");

console.log("\nAll latest-jewellery styling tests passed.");
