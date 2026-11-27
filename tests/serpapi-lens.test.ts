import assert from "node:assert/strict";
import sharp from "sharp";
import { logger } from "../src/lib/logger";
import {
  clearLensCache,
  decodeImageDataUrl,
  findLensMatchesForLook,
  isUsableLookImage,
  LENS_UPLOAD_MAX_BYTES,
  normalizeLensMatches,
  prepareLensUpload,
  searchLensVisualMatches,
  uploadLensImage,
} from "../src/lib/serpapi-lens";
import { searchProductsForLook } from "../src/lib/product-search";
import { generateFallbackLooks } from "../src/features/recommendations/services/recommendation-engine";
import type { LookRecommendation, SkinTuneProfile } from "../src/lib/skintune-schemas";

console.log("======================================================================");
console.log("REGRESSION TEST SUITE: SERPAPI GOOGLE LENS VISUAL PRODUCT SEARCH");
console.log("======================================================================");

// ---- Environment and fully mocked network (no paid or real calls can happen) ----------------
const SECRET = "serpapi-SECRET-key-0123456789abcdef";
process.env.SERPAPI_API_KEY = SECRET;
process.env.OPENAI_API_KEY = "sk-test-stub-key-not-real";
process.env.TAVILY_API_KEY = "tvly-test-stub-key-not-real";

// Every log line is captured (and checked for the key); nothing is printed
const logLines: string[] = [];
for (const level of ["info", "warn", "error", "debug"] as const) {
  (logger as unknown as Record<string, unknown>)[level] = (...args: unknown[]) => {
    logLines.push(JSON.stringify(args, (_k, v) => (v instanceof Error ? { name: v.name, message: v.message } : v)));
  };
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
let handler: Handler = (url) => {
  throw new Error(`Unexpected network request: ${url}`);
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return handler(url, init);
}) as typeof fetch;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// ---- Fixtures -------------------------------------------------------------------------------
const profile = {
  name: "A", pronouns: "she/her/women", gender: "female", ageGroup: "25–34", height: "", photoUrl: "", bodyPhotoUrl: "",
  appearance: { skinTone: "Medium", undertone: "Warm", confidence: 95, contrast: "High" }, bodyBuild: "", fit: "",
  style: ["Traditional"], colorsLove: ["Terracotta"], colorsAvoid: [], restrictions: [], occasion: "Diwali",
  impression: ["Festive"], budget: "₹3K–₹7K", customStyleNotes: "",
} as SkinTuneProfile;
// Plans two requirements: a rust chaniya-choli lehenga skirt and a rust embroidered choli blouse
const lookWith = (id: string, imageUrl: string) =>
  ({
    ...generateFallbackLooks(profile)[0],
    id, imageUrl, pieces: [], accessories: "", jewellery: "Gold jhumkas", footwear: "Gold juttis",
    outfit: "Terracotta embroidered straight kurta with matching palazzo", outfitColor: "Terracotta",
  }) as LookRecommendation;

const LENS_LEHENGA = "https://www.myntra.com/lehenga-choli/fabcurate/fabcurate-women-rust-mirror-work-flared-lehenga-skirt/31111111/buy";
const SHARED = "https://www.myntra.com/lehenga-choli/sangria/sangria-women-rust-embroidered-flared-lehenga-skirt/32222222/buy";
const LENS_BLOUSE = "https://www.ajio.com/fabindia-women-rust-embroidered-choli-blouse/p/700000111_rust";
const MEN_KURTA = "https://www.myntra.com/kurta-sets/manyavar/manyavar-men-rust-kurta-pyjama-set/33333333/buy";
const SAREE = "https://www.myntra.com/sarees/kalini/kalini-rust-silk-saree/34444444/buy";
const TAVILY_ONLY = "https://www.myntra.com/lehenga-choli/libas/libas-women-rust-flared-lehenga-skirt/35555555/buy";

const VISUAL_MATCHES = [
  { position: 1, title: "Fabcurate Women Rust Mirror Work Flared Lehenga Skirt | Myntra", link: LENS_LEHENGA, source: "Myntra", image: "https://assets.myntassets.com/lens-lehenga.jpg", price: { value: "₹1", extracted_value: 1 } },
  { position: 2, title: "Sangria Women Rust Embroidered Flared Lehenga Skirt", link: SHARED, source: "Myntra", thumbnail: "https://encrypted-tbn0.gstatic.com/shared.jpg" },
  { position: 3, title: "Fabindia Women Rust Embroidered Choli Blouse", link: LENS_BLOUSE, source: "AJIO" },
  { position: 4, title: "Manyavar Men Rust Kurta Pyjama Set", link: MEN_KURTA, source: "Myntra" },
  { position: 5, title: "Kalini Rust Silk Saree", link: SAREE, source: "Myntra" },
  { position: 6, title: "Rust Lehenga Etsy", link: "https://www.etsy.com/listing/123/rust-lehenga", source: "Etsy" },
  { position: 7, title: "Rust Lehenga Choli - Buy Online", link: "https://www.myntra.com/lehenga-choli", source: "Myntra" },
  { position: 8, title: "Rust lehenga inspo", link: "https://www.instagram.com/p/abc/", source: "Instagram" },
  { position: 9, title: "", link: "not a url", source: "?" },
];

const PAGES: Record<string, { title: string; price: string }> = {
  [LENS_LEHENGA]: { title: "Fabcurate Women Rust Mirror Work Flared Lehenga Skirt", price: "2,499" },
  [SHARED]: { title: "Sangria Women Rust Embroidered Flared Lehenga Skirt", price: "1,899" },
  [LENS_BLOUSE]: { title: "Fabindia Women Rust Embroidered Choli Blouse", price: "1,290" },
  [MEN_KURTA]: { title: "Manyavar Men Rust Kurta Pyjama Set", price: "3,999" },
  [SAREE]: { title: "Kalini Rust Silk Saree", price: "1,499" },
  [TAVILY_ONLY]: { title: "Libas Women Rust Flared Lehenga Skirt", price: "2,199" },
};
const pageResponse = (url: string) => {
  const page = PAGES[url.split("?")[0]];
  if (!page) return new Response("Not Found", { status: 404 });
  return new Response(
    `<meta property="og:title" content="${page.title}"><meta property="og:image" content="https://assets.myntassets.com/p.jpg"><meta property="og:price:amount" content="${page.price}">`,
    { status: 200, headers: { "Content-Type": "text/html" } },
  );
};
const responsesEmpty = () =>
  json({ id: "r", object: "response", status: "completed", model: "gpt-4o-mini", output: [{ id: "m", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify({ products: [] }), annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });

let uploads = 0;
let lensSearches = 0;
let uploadedBytes = 0;
let uploadFails: number | null = null;
const install = () => {
  handler = async (url, init) => {
    if (url === "https://serpapi.com/image") {
      uploads++;
      const form = init?.body as FormData;
      assert.ok(form instanceof FormData, "The image is sent as multipart form data");
      assert.equal(form.get("api_key"), SECRET);
      const file = form.get("image") as Blob;
      uploadedBytes = file.size;
      // The error echoes the key both bare and as a query parameter: both must be redacted
      if (uploadFails) return json({ error: `Your account has run out of searches (key ${SECRET}). api_key=${SECRET}` }, uploadFails);
      return json({ message: "Image uploaded successfully.", image_id: `img_${uploads}` });
    }
    if (url.startsWith("https://serpapi.com/search.json")) {
      lensSearches++;
      return json({ visual_matches: VISUAL_MATCHES });
    }
    if (url.startsWith("https://api.tavily.com/")) {
      return json({ images: [], results: [
        { url: SHARED, title: "Sangria Women Rust Embroidered Flared Lehenga Skirt", content: "Rust lehenga ₹1,899" },
        { url: TAVILY_ONLY, title: "Libas Women Rust Flared Lehenga Skirt", content: "Rust lehenga ₹2,199" },
      ] });
    }
    if (url.startsWith("https://api.openai.com/")) return responsesEmpty();
    return pageResponse(url);
  };
};

async function main() {
  // A large, hard-to-compress image (random noise), well over the 500 KB upload limit
  const noise = Buffer.alloc(1024 * 1536 * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(Math.random() * 256);
  const bigJpeg = await sharp(noise, { raw: { width: 1024, height: 1536, channels: 3 } }).jpeg({ quality: 98 }).toBuffer();
  const lookImage = `data:image/jpeg;base64,${bigJpeg.toString("base64")}`;

  console.log("\n[1] A valid base64 data URL is decoded to the image bytes...");
  assert.ok(isUsableLookImage(lookImage));
  const decoded = decodeImageDataUrl(lookImage);
  assert.equal(decoded?.mime, "image/jpeg");
  assert.equal(decoded?.buffer.length, bigJpeg.length);
  console.log("✓ Passed");

  console.log("\n[2] The image is compressed under SerpAPI's 500 KB upload limit...");
  assert.ok(bigJpeg.length > 500 * 1024, `fixture is ${bigJpeg.length} bytes (must start above the limit)`);
  const prepared = await prepareLensUpload(decoded!.buffer, decoded!.mime);
  assert.ok(prepared && prepared.bytes.length <= LENS_UPLOAD_MAX_BYTES && prepared.bytes.length < 500 * 1024, `compressed to ${prepared?.bytes.length} bytes`);
  assert.equal(prepared!.mime, "image/jpeg");
  console.log(`✓ Passed (${bigJpeg.length} -> ${prepared!.bytes.length} bytes)`);

  console.log("\n[3] Missing, placeholder and unsupported images skip Lens without any request...");
  for (const bad of ["", undefined, "/replace-with-generated/look-01.webp", "pending", "https://cdn.example.com/look.jpg", "data:image/gif;base64,R0lGOD", "data:image/jpeg;base64,"]) {
    assert.equal(isUsableLookImage(bad as string), false, `rejected: ${String(bad).slice(0, 40)}`);
    assert.deepEqual(await findLensMatchesForLook(bad as string), { matches: [] });
  }
  console.log("✓ Passed");

  console.log("\n[4] The image is uploaded to SerpAPI's Image API and its image_id read...");
  install();
  uploads = 0;
  assert.equal(await uploadLensImage(prepared!.bytes, prepared!.mime, SECRET), "img_1");
  assert.equal(uploadedBytes, prepared!.bytes.length);
  console.log("✓ Passed");

  console.log("\n[5] Google Lens is called with the documented parameters and its matches parsed...");
  let lensUrl = "";
  handler = async (url) => {
    lensUrl = url;
    return json({ visual_matches: VISUAL_MATCHES });
  };
  const raw = await searchLensVisualMatches("img_1", SECRET);
  const params = new URL(lensUrl).searchParams;
  assert.equal(params.get("engine"), "google_lens");
  assert.equal(params.get("image_id"), "img_1");
  assert.equal(params.get("type"), "visual_matches");
  assert.equal(params.get("country"), "in");
  assert.equal(params.get("hl"), "en");
  assert.equal(raw.length, VISUAL_MATCHES.length);
  console.log("✓ Passed");

  console.log("\n[6+7] Matches are normalised; invalid, foreign, social and listing URLs are dropped...");
  const normalized = normalizeLensMatches(raw);
  assert.deepEqual(normalized.map((m) => m.url), [LENS_LEHENGA, SHARED, LENS_BLOUSE, MEN_KURTA, SAREE].map((u) => u),
    "Only individual product pages on approved Indian retailers remain");
  assert.equal(normalized[0].retailer, "Myntra", "Retailer is taken from the product URL");
  assert.equal(normalized[0].imageUrl, "https://assets.myntassets.com/lens-lehenga.jpg");
  assert.ok(normalized.every((m) => !("price" in m)), "No Lens price is carried over");
  console.log("✓ Passed");

  console.log("\n[8+9] In the pipeline: wrong kind and gender rejected, duplicates across providers removed...");
  install();
  clearLensCache();
  uploads = 0;
  lensSearches = 0;
  const res = await searchProductsForLook(lookWith("lens-1", lookImage), profile, "outfit", true);
  const urls = res.products.map((p) => p.productUrl.split("?")[0]);
  assert.equal(uploads, 1, "One upload for the whole look, not one per requirement");
  assert.equal(lensSearches, 1);
  assert.ok(urls.includes(LENS_LEHENGA), "A Lens product of the right kind is shown");
  // The lehenga and its choli are one lehenga-set requirement: a standalone blouse is not a match
  assert.deepEqual(res.groups?.map((g) => g.recommendedItemTitle).filter((t) => /lehenga|choli|blouse/i.test(t)).length, 1, "one lehenga-set requirement");
  assert.ok(!urls.includes(LENS_BLOUSE), "A standalone blouse is not shown for the lehenga set");
  assert.ok(urls.includes(TAVILY_ONLY), "Tavily results still come through");
  assert.ok(!urls.includes(MEN_KURTA), "A men's product is never shown for a women's look");
  assert.ok(!urls.includes(SAREE), "A saree is not a lehenga skirt or a blouse");
  assert.equal(urls.filter((u) => u === SHARED).length, 1, "The product found by both Lens and Tavily appears once");
  const lensProduct = res.products.find((p) => p.productUrl.startsWith(LENS_LEHENGA))!;
  assert.equal(lensProduct.price, 2499, "The price is the product page's, never Lens's");
  assert.equal(lensProduct.priceVerified, true);
  assert.ok(!res.diagnostics?.some((d) => d.provider === "serpapi"), "No SerpAPI diagnostic when it worked");
  console.log("✓ Passed");

  console.log("\n[11] Lens results are cached by image hash (no second upload for the same image)...");
  await searchProductsForLook(lookWith("lens-2-other-id", lookImage), profile, "outfit", true);
  assert.equal(uploads, 1, "Same image, different look id: the cached Lens result is reused");
  console.log("✓ Passed");

  console.log("\n[10+12] SerpAPI failure: other providers still return products; the key never leaks...");
  clearLensCache();
  install();
  uploads = 0;
  uploadFails = 429;
  const failed = await searchProductsForLook(lookWith("lens-3", lookImage), profile, "outfit", true);
  const failedUrls = failed.products.map((p) => p.productUrl.split("?")[0]);
  assert.ok(failedUrls.includes(TAVILY_ONLY) && failedUrls.includes(SHARED), "Tavily results are still shown");
  assert.ok(!failedUrls.includes(LENS_LEHENGA), "Nothing from the failed Lens search");
  const diag = failed.diagnostics?.find((d) => d.provider === "serpapi");
  assert.equal(diag?.status, "rate_limited");
  assert.equal(diag?.keyName, "SERPAPI_API_KEY");
  // A failure is not cached: the next request tries again
  uploadFails = null;
  await searchProductsForLook(lookWith("lens-4", lookImage), profile, "outfit", true);
  assert.equal(uploads, 2, "A failed search is retried on the next request");

  const everything = JSON.stringify([res, failed]) + logLines.join("\n");
  assert.ok(!everything.includes(SECRET), "The SerpAPI key appears in no response, diagnostic or log line");
  assert.ok(!everything.includes(bigJpeg.toString("base64").slice(0, 200)), "No image data is logged or returned");
  assert.ok(logLines.some((l) => l.includes("Google Lens (SerpAPI) search complete")), "Lens activity is logged (counts only)");
  console.log("✓ Passed");

  console.log("\n======================================================================");
  console.log("ALL SERPAPI GOOGLE LENS TESTS PASSED");
  console.log("======================================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
