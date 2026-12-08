import assert from "node:assert/strict";
process.env.OPENAI_API_KEY = "sk-test-stub-key-not-real";

import { logger } from "../src/lib/logger";
import { buildLookEditPrompt } from "../src/lib/image-prompt";
import { buildLookImagePrompt, renderLookImage } from "../src/lib/server-image-generation";
import { generateFallbackLooks } from "../src/features/recommendations/services/recommendation-engine";
import type { SkinTuneProfile } from "../src/lib/skintune-schemas";
logger.level = "fatal";

const FACE = "data:image/jpeg;base64,ZmFjZQ==";
const BODY = "data:image/jpeg;base64,Ym9keQ==";
const profile = {
  name: "Asha", pronouns: "she/her/women", gender: "female", ageGroup: "35–44", height: "5'3\"",
  photoUrl: FACE, bodyPhotoUrl: BODY,
  appearance: { skinTone: "Medium", undertone: "Warm", confidence: 90, contrast: "Medium" },
  bodyBuild: "", fit: "", style: ["Western"], colorsLove: [], colorsAvoid: [], restrictions: [],
  occasion: "Date Night", impression: [], budget: "", customStyleNotes: "",
} as SkinTuneProfile;
const look = generateFallbackLooks(profile)[0] as any;
const context = { occasion: "Date Night", details: "" } as any;

// 1. With a full-body photo the prompt keeps the real body and asks for a natural pose
console.log("[Test 1] Body-photo prompt keeps the real body...");
const withBody = buildLookEditPrompt(look, profile, context, null, { hasBodyPhoto: true });
assert.match(withBody, /THEIR REAL BODY/, "Body is named as something that must not change");
assert.match(withBody, /never slimmer, taller, longer-legged/, "Body must not be idealised");
assert.match(withBody, /mid-twirl/, "Exaggerated model poses are ruled out");
assert.match(withBody, /natural stance/, "Their natural stance is kept");
assert.ok(!/Ignore the second photo's clothes, pose and background/.test(withBody), "The body photo's posture is no longer ignored");
assert.ok(!/The ONLY thing that must never change is WHO/.test(withBody), "Face-only identity line is not used");
const faceOnly = buildLookEditPrompt(look, profile, context, null, { hasBodyPhoto: false });
assert.match(faceOnly, /only a face photo is available/, "Face-only prompt unchanged");
console.log("✓ Test 1 Passed");

// 2. The pose/fit agent and the render both see the full-body photo
console.log("[Test 2] Pose agent and render receive the full-body photo...");
const bodies: any[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const body = JSON.parse(String(init?.body));
  bodies.push({ url, body });
  if (url.endsWith("/chat/completions")) {
    const addendum = {
      expression: "a soft smile", headAndCameraAngle: "eye level, full length", bodyLanguage: "standing naturally",
      hairstyleRendering: "loose waves", fitNotes: "fits her real shoulders", environmentAndSetting: "rooftop at dusk",
      flatteringDirection: "warm light on her face",
    };
    return new Response(JSON.stringify({ id: "c", object: "chat.completion", created: 0, model: "m", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(addendum) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response(JSON.stringify({ id: "r", object: "response", status: "completed", output: [{ id: "ig", type: "image_generation_call", status: "completed", result: "eA==" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

(async () => {
  const prepared = await buildLookImagePrompt({ look, profile, context, photoUrl: FACE });
  const agent = bodies.find((b) => b.url.endsWith("/chat/completions"))!.body;
  const agentImages = agent.messages[1].content.filter((c: any) => c.type === "image_url").map((c: any) => c.image_url.url);
  assert.deepEqual(agentImages, [FACE, BODY], "Pose agent sees the face, then the full-body photo");
  assert.match(JSON.stringify(agent.messages[1].content), /full-body photo/, "Pose agent is told what the second image is");
  assert.match(prepared.prompt, /THEIR REAL BODY/, "Final prompt uses the body-photo rules");

  await renderLookImage({ lookId: look.id, prompt: prepared.prompt, photoUrl: FACE, bodyPhotoUrl: BODY });
  const render = bodies.find((b) => b.url.endsWith("/responses"))!.body;
  const images = render.input[0].content.filter((c: any) => c.type === "input_image");
  assert.deepEqual(images.map((c: any) => [c.image_url, c.detail]), [[FACE, "original"], [BODY, "original"]], "Both photos are sent at full resolution");
  console.log("✓ Test 2 Passed");

  // 3. Without a body photo nothing extra is sent
  bodies.length = 0;
  await buildLookImagePrompt({ look, profile: { ...profile, bodyPhotoUrl: "" }, context, photoUrl: FACE });
  const agentNoBody = bodies.find((b) => b.url.endsWith("/chat/completions"))!.body;
  assert.equal(agentNoBody.messages[1].content.filter((c: any) => c.type === "image_url").length, 1, "Only the face photo without a body photo");
  console.log("✓ Test 3 Passed");
  console.log("\nAll body-photo reference tests passed.");
})().catch((err) => {
  console.error("✗ TEST FAILED:", err);
  process.exit(1);
});
