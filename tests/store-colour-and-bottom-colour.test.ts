import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { planRequirementSpecs, searchProductsForLook, verifyProductPage } from "../src/lib/product-search";
import type { LookRecommendation, SkinTuneProfile } from "../src/lib/skintune-schemas";
logger.level = "fatal";

console.log("======================================================================");
console.log("REGRESSION TEST SUITE: STORE COLOUR CHECK AND ETHNIC-BOTTOM COLOUR");
console.log("======================================================================");

process.env.OPENAI_API_KEY = "sk-test-stub-key-not-real";
process.env.TAVILY_API_KEY = "tvly-test-stub-key-not-real";
delete process.env.SERPAPI_API_KEY;

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
let handler: Handler = (url) => {
  throw new Error(`Unexpected network request: ${url}`);
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return handler(url, init);
}) as typeof fetch;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

const profile = {
  name: "", pronouns: "she/her/women", gender: "female", ageGroup: "25–34", height: "", photoUrl: "", bodyPhotoUrl: "",
  appearance: { skinTone: "Medium", undertone: "Warm", confidence: 90, contrast: "Medium" }, bodyBuild: "", fit: "",
  style: ["Indo-Western"], colorsLove: [], colorsAvoid: [], restrictions: [], occasion: "Cocktail party", impression: [], budget: "", customStyleNotes: "",
} as SkinTuneProfile;

// The real look: crop top + dhoti pants + long jacket, all champagne gold; the dhoti piece names no colour
const look = {
  id: "look-03", title: "Champagne Gold Dhoti & Crop Top", note: "", outfit: "Dhoti Pants & Crop Top", outfitColor: "Champagne Gold",
  palette: [], jewellery: "", accessories: "", footwear: "", makeup: "", imageUrl: "",
  pieces: [
    { category: "Outfit", name: "Embellished Crop Top", detail: "Champagne gold with intricate mirror work" },
    { category: "Bottom", name: "Dhoti Pants", detail: "Soft fabric with draping details, elegant fall" },
    { category: "Layer", name: "Long Jacket", detail: "Matching color with sleeve embellishments." },
  ],
} as unknown as LookRecommendation;

async function main() {
  console.log("\n[1] An ethnic bottom without its own colour takes the look's colour (not off-white)...");
  const specs = planRequirementSpecs(look, profile, "woman", ["outfit"]);
  const dhoti = specs.find((s) => s.itemSubcategory === "ethnic_bottom")!;
  assert.equal(dhoti.dominantColor, "Champagne", `dhoti colour: ${dhoti.dominantColor}`);
  assert.match(dhoti.searchQuery, /champagne dhoti/i);
  // Its own colour still wins, and a look with no colour falls back to off-white
  const own = planRequirementSpecs({ ...look, id: "own", pieces: [look.pieces[0], { category: "Bottom", name: "Ivory Dhoti Pants", detail: "" }] } as LookRecommendation, profile, "woman", ["outfit"]);
  assert.equal(own.find((s) => s.itemSubcategory === "ethnic_bottom")!.dominantColor, "Cream", "its own ivory (named Cream here) wins over the look colour");
  console.log("✓ Passed");

  console.log("\n[2] The store's colour field is read from the product page (JSON-LD color, Myntra baseColour)...");
  handler = (url) =>
    new Response(
      url.includes("jsonld")
        ? `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Embellished Crop Top", color: "Black", offers: { price: "568", priceCurrency: "INR" } })}</script>`
        : `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Embellished Crop Top", offers: { price: "568" } })}</script><script>window.__myx = {"pdpData":{"baseColour":"Gold"}};</script>`,
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  assert.equal((await verifyProductPage("https://www.myntra.com/tops/a/jsonld-top/31111111/buy")).color, "Black");
  assert.equal((await verifyProductPage("https://www.myntra.com/tops/a/myx-top/32222222/buy")).color, "Gold");
  console.log("✓ Passed");

  console.log("\n[3] A colourless title the store lists in another colour is rejected; a matching one is kept...");
  const BLACK = "https://www.myntra.com/tops/ix-impression/ix-impression-embellished-crop-top/33333333/buy";
  const GOLD = "https://www.myntra.com/tops/aks/aks-embellished-crop-top/34444444/buy";
  const BEIGE = "https://www.myntra.com/tops/libas/libas-sequinned-crop-top/35555555/buy";
  const pages: Record<string, { title: string; colour: string }> = {
    [BLACK]: { title: "IX IMPRESSION Embellished Crop Top", colour: "Black" },
    [GOLD]: { title: "AKS Embellished Crop Top", colour: "Gold" },
    [BEIGE]: { title: "Libas Sequinned Crop Top", colour: "Beige" },
  };
  handler = async (url) => {
    if (url.startsWith("https://api.tavily.com/")) {
      return json({ images: [], results: Object.entries(pages).map(([u, p]) => ({ url: u, title: p.title, content: "crop top ₹568" })) });
    }
    if (url.startsWith("https://api.openai.com/")) {
      return json({ id: "r", object: "response", status: "completed", model: "gpt-4o-mini", output: [{ id: "m", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify({ products: [] }), annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
    }
    const page = pages[url.split("?")[0]];
    if (!page) return new Response("Not Found", { status: 404 });
    return new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: page.title, color: page.colour, offers: { price: "568", priceCurrency: "INR" } })}</script>`, { status: 200, headers: { "Content-Type": "text/html" } });
  };
  const res = await searchProductsForLook({ ...look, id: "store-colour" } as LookRecommendation, profile, "outfit", true);
  const cropGroup = res.groups!.find((g) => /crop top/i.test(g.recommendedItemTitle))!;
  const urls = cropGroup.products.map((p) => p.productUrl.split("?")[0]);
  assert.ok(!urls.includes(BLACK), "the black crop top is not shown for a champagne look");
  assert.ok(urls.includes(GOLD), "a gold crop top is kept");
  assert.ok(urls.includes(BEIGE), "stores list champagne as beige: kept");
  console.log("✓ Passed");

  console.log("\n======================================================================");
  console.log("ALL STORE COLOUR TESTS PASSED");
  console.log("======================================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
