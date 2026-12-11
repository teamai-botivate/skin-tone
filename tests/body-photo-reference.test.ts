import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { buildLookImagePrompt, renderLookImage, usableBodyPhoto } from "../src/lib/server-image-generation";
import { generateFallbackLooks } from "../src/features/recommendations/services/recommendation-engine";
import type { LookRecommendation, SkinTuneProfile } from "../src/lib/skintune-schemas";
logger.level = "fatal";

console.log("======================================================================");
console.log("REGRESSION TEST SUITE: THE PERSON'S OWN BODY PHOTO REACHES IMAGE GENERATION");
console.log("======================================================================");

process.env.OPENAI_API_KEY = "sk-test-stub-key-not-real";
const FACE = "data:image/jpeg;base64,/9j/FACEFACEFACE";
const BODY = "data:image/jpeg;base64,/9j/BODYBODYBODY";

const requests: Array<{ url: string; body: unknown }> = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  requests.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
  if (url.endsWith("/v1/responses")) {
    return new Response(JSON.stringify({
      id: "r", object: "response", status: "completed", model: "gpt-4o-mini",
      output: [{ id: "ig", type: "image_generation_call", status: "completed", result: "QUJD" }],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  // The styling-addendum chat call is not under test: it fails and the minimal fallback is used
  return new Response(JSON.stringify({ error: { message: "not mocked" } }), { status: 400 });
}) as typeof fetch;

const profileWith = (bodyPhotoUrl: string) =>
  ({
    name: "", pronouns: "she/her/women", gender: "female", ageGroup: "18–24", height: "5'2\"", photoUrl: "", bodyPhotoUrl,
    appearance: { skinTone: "Medium", undertone: "Warm", confidence: 90, contrast: "Medium" }, bodyBuild: "", fit: "",
    style: ["Traditional"], colorsLove: [], colorsAvoid: [], restrictions: [], occasion: "Wedding", impression: [], budget: "", customStyleNotes: "",
  }) as SkinTuneProfile;
const context = { occasion: "Wedding", details: "" };

async function main() {
  console.log("\n[1] Only real image photos count as a body photo...");
  assert.equal(usableBodyPhoto(BODY), BODY);
  assert.equal(usableBodyPhoto("https://cdn.example.com/body.jpg"), "https://cdn.example.com/body.jpg");
  for (const bad of ["", undefined, null, "data:text/plain;base64,AAAA", "/placeholder.png"]) assert.equal(usableBodyPhoto(bad as string), undefined);
  console.log("✓ Passed");

  console.log("\n[2] With a body photo: the prompt names two reference photos and both images are sent...");
  const withBody = profileWith(BODY);
  const look = generateFallbackLooks(withBody)[0] as LookRecommendation;
  const { prompt } = await buildLookImagePrompt({ look, profile: withBody, context, photoUrl: FACE });
  assert.match(prompt, /TWO REFERENCE PHOTOS OF THE SAME PERSON/);
  assert.match(prompt, /head-to-body ratio/i);
  assert.ok(!/only a face photo is available/i.test(prompt));
  requests.length = 0;
  await renderLookImage({ lookId: look.id, prompt, photoUrl: FACE, bodyPhotoUrl: usableBodyPhoto(withBody.bodyPhotoUrl) });
  const call = requests.find((r) => r.url.endsWith("/v1/responses"))!.body as { input: Array<{ content: Array<{ type: string; image_url?: string }> }> };
  const images = call.input[0].content.filter((c) => c.type === "input_image").map((c) => c.image_url);
  assert.deepEqual(images, [FACE, BODY], "face first, then the person's own full-body photo");
  console.log("✓ Passed");

  console.log("\n[3] Without a body photo: one image, and the body must match the face (no generic model body)...");
  const noBody = profileWith("");
  const { prompt: facePrompt } = await buildLookImagePrompt({ look, profile: noBody, context, photoUrl: FACE });
  assert.match(facePrompt, /only a face photo is available/i);
  assert.match(facePrompt, /not a generic slim fashion-model body/i);
  assert.match(facePrompt, /never heavier or wider than the photo suggests/i, "No heavier body guessed from a round face");
  assert.ok(!/TWO REFERENCE PHOTOS/.test(facePrompt));
  requests.length = 0;
  await renderLookImage({ lookId: look.id, prompt: facePrompt, photoUrl: FACE, bodyPhotoUrl: usableBodyPhoto(noBody.bodyPhotoUrl) });
  const call2 = requests.find((r) => r.url.endsWith("/v1/responses"))!.body as { input: Array<{ content: Array<{ type: string }> }> };
  assert.equal(call2.input[0].content.filter((c) => c.type === "input_image").length, 1);
  console.log("✓ Passed");

  console.log("\n======================================================================");
  console.log("ALL BODY PHOTO TESTS PASSED");
  console.log("======================================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
