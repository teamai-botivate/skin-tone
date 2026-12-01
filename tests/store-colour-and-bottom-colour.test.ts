import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import {
  checkProductConsistency,
  isOutfitColorMismatch,
  planRequirementSpecs,
  readableStoreTitle,
  searchProductsForLook,
  verifyProductPage,
} from "../src/lib/product-search";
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
  // This look (crop top + dhoti + jacket) is one indo-western co-ord set, in the look's colour
  const specs = planRequirementSpecs(look, profile, "woman", ["outfit"]);
  assert.deepEqual(specs.map((s) => s.itemSubcategory), ["co_ord_set"]);
  assert.equal(specs[0].dominantColor, "Champagne");
  assert.match(specs[0].searchQuery, /champagne crop top set with dhoti pants and jacket/i);
  // A standalone ethnic bottom (worn with a shirt, not part of a set) takes the look's colour…
  const shirtLook = { ...look, id: "shirt", pieces: [{ category: "Top", name: "Silk Shirt", detail: "Champagne gold silk" }, { category: "Bottom", name: "Dhoti Pants", detail: "Soft fabric with draping details" }] } as LookRecommendation;
  const dhoti = planRequirementSpecs(shirtLook, profile, "woman", ["outfit"]).find((s) => s.itemSubcategory === "ethnic_bottom")!;
  assert.equal(dhoti.dominantColor, "Champagne", `dhoti colour: ${dhoti.dominantColor}`);
  assert.match(dhoti.searchQuery, /champagne dhoti/i);
  // …while its own colour still wins
  const own = planRequirementSpecs({ ...shirtLook, id: "own", pieces: [shirtLook.pieces[0], { category: "Bottom", name: "Ivory Dhoti Pants", detail: "" }] } as LookRecommendation, profile, "woman", ["outfit"]);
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
    [BLACK]: { title: "IX IMPRESSION Embellished Crop Top with Dhoti Pants and Jacket Set", colour: "Black" },
    [GOLD]: { title: "AKS Embellished Crop Top with Dhoti Pants and Jacket Set", colour: "Gold" },
    [BEIGE]: { title: "Libas Sequinned Crop Top with Dhoti Pants and Shrug Set", colour: "Beige" },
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
    return new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: page.title, color: page.colour, image: ["https://assets.myntassets.com/p.jpg"], offers: { price: "568", priceCurrency: "INR" } })}</script>`, { status: 200, headers: { "Content-Type": "text/html" } });
  };
  const res = await searchProductsForLook({ ...look, id: "store-colour" } as LookRecommendation, profile, "outfit", true);
  const cropGroup = res.groups!.find((g) => /crop top/i.test(g.recommendedItemTitle))!;
  const urls = cropGroup.products.map((p) => p.productUrl.split("?")[0]);
  assert.ok(!urls.includes(BLACK), "the black crop top is not shown for a champagne look");
  assert.ok(urls.includes(GOLD), "a gold crop top is kept");
  assert.ok(urls.includes(BEIGE), "stores list champagne as beige: kept");
  console.log("✓ Passed");

  console.log("\n[4] Berry is a colour: mustard/peach/black tops are not shown for a berry top...");
  assert.ok(isOutfitColorMismatch("Berrylush Women Stylish Mustard Floral Asymmetrical Top", "Berry"));
  assert.ok(isOutfitColorMismatch("BRINNS Peach-Coloured High-Low Longline Top", "Berry"));
  assert.ok(isOutfitColorMismatch("Berrylush Black Floral High-Low Trapeze Top", "Berry"));
  // Stores list berry as plum, maroon/wine or magenta; the brand "Berrylush" is not a colour
  for (const ok of ["Dark Plum Drape Top", "Maroon One Shoulder Top", "Magenta Asymmetric Top", "Berrylush Women Asymmetric Top"]) {
    assert.ok(!isOutfitColorMismatch(ok, "Berry"), ok);
  }
  assert.ok(!isOutfitColorMismatch("Berry Wrap Top", "Maroon"), "a berry top suits a maroon look");
  console.log("✓ Passed");

  console.log("\n[5] AJIO's category title is replaced by the product's own name from its URL...");
  assert.equal(
    readableStoreTitle("Black Trousers & Pants for Women by H&M Online", "https://www.ajio.com/h-m-women-tailored-turn-up-trousers/p/700416805015"),
    "H&M Women Black Tailored Turn Up Trousers",
  );
  assert.equal(
    readableStoreTitle("Burgundy Tops for Women by Shein Online", "https://www.ajio.com/shein-shein-one-shoulder-ruched-extended-drape-detail-crop-top/p/443396288005"),
    "Shein Burgundy One Shoulder Ruched Extended Drape Detail Crop Top",
  );
  // A real product name, or a non-AJIO page, is kept as it is
  assert.equal(readableStoreTitle("MINT STREET Women Black Tailored Trousers", "https://www.myntra.com/trousers/mintstreet/x/25043406/buy"), "MINT STREET Women Black Tailored Trousers");
  console.log("✓ Passed");

  console.log("\n[6] A pant-style saree is not trousers...");
  const trouserCheck = (name: string) =>
    checkProductConsistency(name, "Brand", "outfit", "https://www.nykaafashion.com/x/p/4493999", undefined, "woman", "trousers", "Black", undefined, 2000, "Party", undefined, "women", "Tailored Black Trousers").isConsistent;
  assert.equal(trouserCheck("Swtantra Pre draped Dawn to Dusk Pant style Saree with Belt"), false);
  assert.equal(trouserCheck("RAREISM Women Black Tailored Fit Plain Trouser"), true);
  console.log("✓ Passed");

  console.log("\n[7] A long/flowing top (high-low, longline, tunic, asymmetric) is never met by a crop top...");
  const topCheck = (name: string, url: string, required: string) =>
    checkProductConsistency(name, "Brand", "outfit", url, undefined, "woman", "top", "Rust", undefined, 999, "Party", undefined, "women", required).isConsistent;
  const AJIO_CROP = "https://www.ajio.com/sakshi-trader-women-rust-ribbed-regular-fit-crop-top/p/700000000001";
  assert.equal(topCheck("SAKSHI TRADER Women Rust Ribbed Regular Fit Crop Top", AJIO_CROP, "Terracotta High-Low Top"), false);
  // The URL slug alone reveals a crop top when the store's title does not
  assert.equal(topCheck("Rust Tops for Women by SAKSHI TRADER Online", AJIO_CROP, "Terracotta High-Low Top"), false);
  assert.equal(topCheck("Women Rust Bralette", "https://www.myntra.com/tops/x/y/31111111/buy", "Rust Longline Tunic"), false);
  assert.equal(topCheck("Women Rust Georgette High-Low Top", "https://www.myntra.com/tops/x/y/32222222/buy", "Terracotta High-Low Top"), true);
  assert.equal(topCheck("Women Rust Asymmetric Hem Layered Top", "https://www.myntra.com/tops/x/y/33333333/buy", "Terracotta High-Low Top"), true);
  console.log("✓ Passed");

  console.log("\n[8] A women's piece filed under 'Outfit' but named a top is planned as a top, not a dress...");
  const topLook = {
    ...look, id: "outfit-top", title: "Terracotta Twist", outfit: "Terracotta high-low top with white palazzo pants", outfitColor: "Terracotta",
    pieces: [{ category: "Outfit", name: "Top", detail: "Terracotta high-low hem top" }, { category: "Bottom", name: "Trousers", detail: "Tailored white palazzo pants" }],
  } as LookRecommendation;
  const topSpecs = planRequirementSpecs(topLook, profile, "woman", ["outfit"]);
  assert.equal(topSpecs.find((s) => /top/i.test(s.itemTitle))?.itemSubcategory, "top", topSpecs.map((s) => `${s.itemTitle}:${s.itemSubcategory}`).join(" | "));
  // A real one-piece under "Outfit" is still a dress
  const dressSpecs = planRequirementSpecs({ ...topLook, id: "outfit-dress", outfit: "Terracotta midi dress", pieces: [{ category: "Outfit", name: "Terracotta Midi Dress", detail: "" }] } as LookRecommendation, profile, "woman", ["outfit"]);
  assert.equal(dressSpecs.length, 1, dressSpecs.map((s) => `${s.itemTitle}:${s.itemSubcategory}`).join(" | "));
  assert.equal(dressSpecs[0].itemSubcategory, "dress");
  console.log("✓ Passed");

  console.log("\n[9] A bright-print maxi dress: one clean title, and pale/monochrome, kaftan or ethnic dresses are not shown...");
  const maxiLook = {
    ...look, id: "maxi", title: "Vibrant Printed Maxi Dress", outfit: "Brightly printed maxi dress", outfitColor: "Bright Print",
    pieces: [{ category: "Outfit", name: "Maxi Dress", detail: "Brightly printed maxi dress featuring shades of orange and teal." }],
  } as LookRecommendation;
  const [maxi] = planRequirementSpecs(maxiLook, profile, "woman", ["outfit"]);
  assert.equal(maxi.itemTitle, "Brightly printed maxi dress", "the look title is not appended to the dress");
  assert.equal(maxi.dominantColor, "Multicolour");
  const dressCheck = (name: string) =>
    checkProductConsistency(name, "B", "outfit", "https://www.myntra.com/dresses/x/y/31111111/buy", undefined, "woman", "dress", maxi.dominantColor, undefined, 1999, "Party", undefined, "women", maxi.itemTitle).isConsistent;
  for (const bad of [
    "Styli Lilac Polka Dot Ruffles Layered Maxi Dress",
    "AMYDUS Black & White Tropical Leaf Stripe Printed Maxi Dress",
    "Rajoria Instyle Graphic Printed Kaftan Maxi Dress",
    "saree.com Printed Ethnic Dress",
    "Floral Printed Midi Dress for Women | Spaghetti Strap",
    "Bride Gown Dresses for Wedding Engagement Gown Dress for Women",
  ]) assert.equal(dressCheck(bad), false, bad);
  for (const good of ["SZN Print Ruffled Maxi Dress", "Orange Teal Tropical Print Maxi Dress", "Multicolour Floral Maxi Dress"]) assert.equal(dressCheck(good), true, good);
  // The store's colour field: a monochrome listing is not a bright print
  assert.ok(isOutfitColorMismatch("Black White", "Multicolour"));
  assert.ok(!isOutfitColorMismatch("Multi", "Multicolour"));
  console.log("✓ Passed");

  console.log("\n[10] A cape top is a top (with palazzo: one set), never a cape/shrug jacket...");
  const capeLook = {
    ...look, id: "cape", title: "Berry Cape Top with Palazzo Pants", outfit: "Berry silk cape top with matching palazzo pants", outfitColor: "Berry",
    pieces: [{ category: "Outfit", name: "Cape Top", detail: "Berry silk cape top with intricate gold embroidery." }, { category: "Bottom", name: "Palazzo Pants", detail: "Matching berry silk palazzo pants." }],
  } as LookRecommendation;
  const capeSpecs = planRequirementSpecs(capeLook, profile, "woman", ["outfit"]);
  assert.deepEqual(capeSpecs.map((s) => s.itemSubcategory), ["co_ord_set"], capeSpecs.map((s) => `${s.itemTitle}:${s.itemSubcategory}`).join(" | "));
  assert.match(capeSpecs[0].searchQuery, /cape top set with palazzo/i);
  assert.doesNotMatch(capeSpecs[0].searchQuery, /shrug|jacket/i);
  const setCheck = (name: string) =>
    checkProductConsistency(name, "B", "outfit", "https://www.myntra.com/sets/x/y/31111111/buy", undefined, "woman", "co_ord_set", "Berry", undefined, 1999, "Party", undefined, "women", capeSpecs[0].itemTitle).isConsistent;
  assert.equal(setCheck("Tommy Hilfiger Women Cape Jacket with Embroidered"), false);
  assert.equal(setCheck("Wine Thread Work Cape Set With Palazzo"), true);
  // A "Dhoti Top" with matching dhoti pants is one dhoti set, not a top and a dhoti apart
  const dhotiSetLook = {
    ...look, id: "dhoti-set", title: "Sage Green Dhoti Set", outfit: "Sage green asymmetric dhoti set", outfitColor: "Sage Green",
    pieces: [{ category: "Outfit", name: "Dhoti Top", detail: "Sage green asymmetric top with gold accents." }, { category: "Bottom", name: "Dhoti Pants", detail: "Matching sage green dhoti pants." }],
  } as LookRecommendation;
  const dhotiSpecs = planRequirementSpecs(dhotiSetLook, profile, "woman", ["outfit"]);
  assert.deepEqual(dhotiSpecs.map((s) => s.itemSubcategory), ["co_ord_set"], dhotiSpecs.map((s) => `${s.itemTitle}:${s.itemSubcategory}`).join(" | "));
  assert.equal((dhotiSpecs[0].searchQuery.match(/\bset with\b/gi) ?? []).length, 1, dhotiSpecs[0].searchQuery);
  // …and its sets must have a dhoti: skirt or palazzo sets are other outfits
  const dhotiSetCheck = (name: string) =>
    checkProductConsistency(name, "B", "outfit", "https://www.nykaafashion.com/x/p/4493999", undefined, "woman", "co_ord_set", "Sage Green", undefined, 4999, "Party", undefined, "women", dhotiSpecs[0].itemTitle).isConsistent;
  assert.equal(dhotiSetCheck("FLAMINGO THE LABEL Esha Sage Green Drape Skirt with Blouse (Set of 2)"), false);
  assert.equal(dhotiSetCheck("indo street Green Embellished Top with Palazzos Set"), false);
  assert.equal(dhotiSetCheck("KALKI FASHION Pista Green Peplum Top & Dhoti With Abla Work (Set of 3)"), true);
  assert.equal(dhotiSetCheck("Sage Green Embroidered 2 Piece Co-ord Set"), true, "a co-ord naming no bottom is kept");
  // A top over a palazzo of another colour stays two pieces
  const twoPiece = planRequirementSpecs(
    { ...dhotiSetLook, id: "two-piece", outfit: "Terracotta top with white palazzo pants", outfitColor: "Terracotta", pieces: [{ category: "Top", name: "Terracotta Top", detail: "" }, { category: "Bottom", name: "White Palazzo Pants", detail: "" }] } as LookRecommendation,
    profile, "woman", ["outfit"],
  );
  assert.ok(!twoPiece.some((s) => s.itemSubcategory === "co_ord_set"), twoPiece.map((s) => `${s.itemTitle}:${s.itemSubcategory}`).join(" | "));
  // A cape worn as a layer is still a shrug
  const layerLook = { ...capeLook, id: "cape-layer", outfit: "Berry crepe kurta with a sheer net cape", pieces: [{ category: "Layer", name: "Sheer Net Cape", detail: "" }] } as LookRecommendation;
  assert.ok(planRequirementSpecs(layerLook, profile, "woman", ["outfit"]).some((s) => s.itemSubcategory === "shrug"));
  console.log("✓ Passed");

  console.log("\n======================================================================");
  console.log("ALL STORE COLOUR TESTS PASSED");
  console.log("======================================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
