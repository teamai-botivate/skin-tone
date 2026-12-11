import assert from "node:assert/strict";
import { buildLookEditPrompt, buildMakeupInstruction, buildBodyReferenceInstruction } from "../src/lib/image-prompt";

const look: any = {
  id: "look-01", title: "Pastel Kurta Set", note: "", outfit: "Ivory embroidered kurta with coral pants and a sea-green net dupatta",
  outfitColor: "Ivory", pieces: [], jewellery: "Gold pendant necklace", footwear: "Gold juttis", accessories: "",
  hairstyle: "Half-up waves", makeup: "Soft bronze eyes, defined brows and a rosy nude lip", vibe: "", personaEnergy: "",
};
const profile: any = { pronouns: "she/her/women", gender: "female", ageGroup: "18–24", appearance: { skinTone: "Medium", undertone: "Warm" }, style: [], occasion: "Festival" };

console.log("[Test 1] Makeup is applied visibly...");
const p = buildLookEditPrompt(look, profile, { occasion: "Festival", details: "" } as any, null, { hasBodyPhoto: true });
assert.match(p, /MAKEUP \(must be clearly applied and visible on the face\): Soft bronze eyes/);
assert.match(p, /never a bare, unmade face/);
assert.ok(!/no beauty filter/i.test(p), "No line that reads as 'no makeup'");
assert.match(buildMakeupInstruction("None"), /none/i);
console.log("✓ Test 1 Passed");

console.log("[Test 2] Face is front-lit in their true skin tone...");
assert.match(p, /never darker, duller or greyer/);
assert.match(p, /never in shadow, silhouetted or underexposed/);
assert.ok(!/matching the new lighting, angle, and skin tone rendering/.test(p), "Scene lighting no longer darkens the face");
console.log("✓ Test 2 Passed");

console.log("[Test 3] The body is never made heavier (or slimmer)...");
assert.match(buildBodyReferenceInstruction(true), /never heavier, wider, fuller-faced or broader, and never slimmer/);
assert.match(buildBodyReferenceInstruction(false), /A round or full face does not mean a heavy body/);
assert.match(p, /no wide-angle distortion/);
console.log("✓ Test 3 Passed");
console.log("\nAll flattering face render tests passed.");
