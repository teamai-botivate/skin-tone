import assert from "node:assert/strict";
import { logger } from "../src/lib/logger";
import { clearLensCache } from "../src/lib/serpapi-lens";
import {
  isMissingValueLabel,
  LENS_CANDIDATES_PER_REQUIREMENT,
  lensMatchFitsRequirement,
  planRequirementSpecs,
  searchProductsForLook,
} from "../src/lib/product-search";
import { generateFallbackLooks } from "../src/features/recommendations/services/recommendation-engine";
import type { LookRecommendation, SkinTuneProfile } from "../src/lib/skintune-schemas";

console.log("======================================================================");
console.log("REGRESSION TEST SUITE: LENS REQUIREMENT SCREENING AND 'NONE' GARMENTS");
console.log("======================================================================");

const SECRET = "serpapi-SECRET-key-screening-0123456789";
process.env.SERPAPI_API_KEY = SECRET;
process.env.OPENAI_API_KEY = "sk-test-stub-key-not-real";
process.env.TAVILY_API_KEY = "tvly-test-stub-key-not-real";

const logs: Array<{ msg: string; obj: Record<string, unknown> }> = [];
for (const level of ["info", "warn", "error", "debug"] as const) {
  (logger as unknown as Record<string, unknown>)[level] = (obj: unknown, msg?: string) => {
    logs.push({ msg: typeof obj === "string" ? obj : msg ?? "", obj: typeof obj === "object" && obj ? (obj as Record<string, unknown>) : {} });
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
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const profile = {
  name: "A", pronouns: "she/her/women", gender: "female", ageGroup: "25–34", height: "", photoUrl: "", bodyPhotoUrl: "",
  appearance: { skinTone: "Medium", undertone: "Warm", confidence: 95, contrast: "High" }, bodyBuild: "", fit: "",
  style: ["Traditional"], colorsLove: ["Terracotta"], colorsAvoid: [], restrictions: [], occasion: "Diwali",
  impression: ["Festive"], budget: "₹3K–₹7K", customStyleNotes: "",
} as SkinTuneProfile;

const outfit = (itemTitle: string, itemSubcategory?: string) => ({ category: "outfit" as const, itemTitle, itemSubcategory });
const fits = (spec: Parameters<typeof lensMatchFitsRequirement>[0], title: string, url = "https://www.myntra.com/x/brand/slug/30000000/buy") =>
  lensMatchFitsRequirement(spec, title, url);

async function main() {
  // ------------------------------------------------------------------------------------------
  console.log("\n[1] Outfit: the product must BE the required garment (plurals and synonyms included)...");
  const saree = outfit("Dusty rose Kanjeevaram silk saree", "saree");
  for (const t of ["Kalini Woven Zari Kanjeevaram Saree", "Kanjeevaram Silk Sarees", "Dusty Rose Silk Sari with Blouse Piece", "Pure Silk Saris"]) {
    assert.equal(fits(saree, t).ok, true, `saree accepts "${t}"`);
  }
  // Title names no garment: the store's URL category decides (Myntra files sarees under /sarees/)
  assert.equal(fits(saree, "Women Dusty Rose Woven Design Kanjeevaram Silk Blend", "https://www.myntra.com/sarees/kalini/women-dusty-rose/32222222/buy").ok, true);
  assert.equal(fits(saree, "Embroidered Net Lehenga Choli Set").ok, false, "a lehenga is not a saree");
  const lehenga = outfit("Rust Flared Mirror-Work Chaniya Choli Lehenga Skirt", "lehenga");
  for (const t of ["Rust Mirror Work Flared Lehenga Skirt", "Rust Lehnga Choli Set", "Navratri Chaniya Choli", "Rust Ghagra"]) {
    assert.equal(fits(lehenga, t).ok, true, `lehenga accepts "${t}"`);
  }
  const lehengaVsSaree = fits(lehenga, "Kalini Rust Silk Sarees");
  assert.equal(lehengaVsSaree.ok, false);
  assert.equal(!lehengaVsSaree.ok && lehengaVsSaree.reason, "subcategory_mismatch");
  const dupatta = outfit("Embroidered sheer net dupatta", "dupatta");
  assert.equal(fits(dupatta, "Rust Embroidered Net Dupatta").ok, true);
  assert.equal(fits(dupatta, "Rust Chunni with Gota Border").ok, true, "chunni is a dupatta");
  assert.equal(fits(dupatta, "Rust Kurta with Palazzo and Dupatta").ok, false, "a set with a dupatta is not a dupatta");
  assert.equal(fits(dupatta, "Mehendi Green Gown With Net Dupatta").ok, false);
  const blouse = outfit("Embroidered gold traditional blouse", "inner_top");
  assert.equal(fits(blouse, "Soch Women Gold Embroidered Saree Blouse").ok, true, "a saree blouse is a blouse");
  assert.equal(fits(blouse, "Gold Embroidered Lehenga Choli Set").ok, false, "a lehenga set is not a blouse");
  assert.equal(fits(outfit("Men's Navy Cotton Dress Shirt", "shirt"), "Northweave Mens Navy Formal Shirt").ok, true, "a dress shirt is a shirt");
  const noGarment = fits(saree, "Rust Festive Wear", "https://www.myntra.com/x/brand/rust-festive-wear/31111111/buy");
  assert.equal(!noGarment.ok && noGarment.reason, "category_mismatch", "a product naming no garment is not trusted for an outfit");
  assert.equal(fits(outfit("Statement festive outfit"), "Rust Anarkali Kurta").ok, true, "a requirement naming no kind accepts any garment");
  console.log("✓ Passed");

  console.log("\n[2] Footwear: same footwear group; clothing is never footwear...");
  const heels = { category: "footwear" as const, itemTitle: "Nude block heels", itemSubcategory: "heels" };
  assert.equal(fits(heels, "Inc 5 Women Nude Block Heel Sandals").ok, true);
  assert.equal(fits(heels, "Nude Stilettos").ok, true);
  const juttiForHeels = fits(heels, "Gold Embroidered Flat Juttis");
  assert.equal(!juttiForHeels.ok && juttiForHeels.reason, "subcategory_mismatch");
  const sareeForHeels = fits(heels, "Kalini Rust Silk Saree");
  assert.equal(!sareeForHeels.ok && sareeForHeels.reason, "category_mismatch");
  assert.equal(fits({ category: "footwear", itemTitle: "Gold juttis", itemSubcategory: "mojaris" }, "Ta Chic Women Gold Mojaris").ok, true, "mojaris meet juttis");
  console.log("✓ Passed");

  console.log("\n[3] Jewellery: 'Pearl drop earrings' only accepts earrings (never sarees, lehengas or sets)...");
  const earrings = { category: "jewellery" as const, itemTitle: "Pearl drop earrings", itemSubcategory: "earrings" };
  assert.equal(fits(earrings, "Zaveri Pearls Gold-Toned Pearl Drop Earrings").ok, true);
  assert.equal(fits(earrings, "Gold Plated Kundan Jhumkas").ok, true, "jhumkas are earrings");
  for (const t of ["Kalini Woven Zari Kanjeevaram Saree", "Kanjeevaram Silk Sarees", "Dusty Rose Silk Sari with Blouse Piece", "Embroidered Net Lehenga Choli Set", "Rust Net Dupatta"]) {
    assert.equal(fits(earrings, t).ok, false, `earrings reject "${t}"`);
  }
  assert.equal(fits(earrings, "Zaveri Pearls Kundan & Pearls Jewellery Set").ok, false, "a jewellery set is not single earrings");
  assert.equal(fits(earrings, "Pearl Necklace").ok, false, "a necklace is not earrings");
  console.log("✓ Passed");

  console.log("\n[4] Planner: 'None' and other missing-value garment pieces create no requirement...");
  for (const label of ["None", "none", "null", "", "N/A", "n/a", "None needed", "-", "No layer", "Not applicable", "None."]) {
    assert.equal(isMissingValueLabel(label), true, `"${label}" means no item`);
  }
  for (const label of ["Black cropped denim jacket", "None-shoulder top", "Nonya kurta", "Notched lapel blazer"]) {
    assert.equal(isMissingValueLabel(label), false, `"${label}" is an item`);
  }
  const base = generateFallbackLooks(profile)[0];
  const sareePiece = { category: "Outfit", name: "Dusty rose Kanjeevaram silk saree", detail: "" };
  const blousePiece = { category: "Top", name: "Gold embroidered blouse", detail: "" };
  for (const none of ["None", "null", "", "N/A", "None needed"]) {
    const specs = planRequirementSpecs(
      { ...base, id: "none", outfit: "Dusty rose Kanjeevaram silk saree with gold embroidered blouse", pieces: [sareePiece, blousePiece, { category: "Layer", name: none, detail: "" }] } as LookRecommendation,
      profile, "woman", ["outfit"],
    );
    assert.ok(!specs.some((s) => s.itemSubcategory === "jacket" || /^(none|null|n\/a)/i.test(s.itemTitle.trim())), `Layer "${none}" makes no requirement`);
    assert.ok(specs.some((s) => s.itemSubcategory === "saree"), "the real saree requirement is kept");
  }
  const withJacket = planRequirementSpecs(
    { ...base, id: "jacket", outfit: "Black slip dress with cropped denim jacket", pieces: [{ category: "Outfit", name: "Black satin slip dress", detail: "" }, { category: "Layer", name: "Black cropped denim jacket", detail: "" }] } as LookRecommendation,
    profile, "woman", ["outfit"],
  );
  assert.ok(withJacket.some((s) => s.itemSubcategory === "jacket" && /denim jacket/i.test(s.itemTitle)), "a real jacket layer is still planned");
  console.log("✓ Passed");

  // ------------------------------------------------------------------------------------------
  console.log("\n[5] Pipeline: Lens matches reach only outfit/footwear; earrings get no saree; skips are logged...");
  const LEHENGA = (n: number) => `https://www.myntra.com/lehenga-choli/brand${n}/brand${n}-women-rust-flared-lehenga-skirt/3100000${n}/buy`;
  const SAREE_PLURAL = "https://www.myntra.com/sarees/kalini/kalini-rust-kanjeevaram-sarees/34444444/buy";
  const SARI = "https://www.amazon.in/Rust-Kanjivaram-Silk-Blouse-Piece/dp/B0SARI1234";
  const JUTTIS = "https://www.myntra.com/ethnic-shoes/tachic/ta-chic-women-gold-embroidered-juttis/36666666/buy";
  const EARRINGS = "https://www.myntra.com/earrings/zaveri/zaveri-pearls-pearl-drop-earrings/37777777/buy";
  const visual = [
    { position: 1, title: "Kalini Rust Kanjeevaram Sarees", link: SAREE_PLURAL, source: "Myntra" },
    { position: 2, title: "Rust Kanjivaram Silk Sari with Blouse Piece", link: SARI, source: "Amazon.in" },
    { position: 3, title: "Ta Chic Women Gold Embroidered Juttis", link: JUTTIS, source: "Myntra" },
    { position: 4, title: "Zaveri Pearls Pearl Drop Earrings", link: EARRINGS, source: "Myntra" },
    ...Array.from({ length: 8 }, (_, i) => ({ position: 5 + i, title: `Brand${i + 1} Women Rust Flared Lehenga Skirt`, link: LEHENGA(i + 1), source: "Myntra" })),
    // Same product name as the first lehenga under another URL: an identity duplicate
    { position: 13, title: "Brand1 Women Rust Flared Lehenga Skirt", link: "https://www.myntra.com/lehenga-choli/brand1/dup/39999999/buy", source: "Myntra" },
  ];
  const titles: Record<string, string> = {
    [SAREE_PLURAL]: "Kalini Rust Kanjeevaram Sarees", [SARI]: "Rust Kanjivaram Silk Sari with Blouse Piece",
    [JUTTIS]: "Ta Chic Women Gold Embroidered Juttis", [EARRINGS]: "Zaveri Pearls Pearl Drop Earrings",
  };
  for (let i = 1; i <= 8; i++) titles[LEHENGA(i)] = `Brand${i} Women Rust Flared Lehenga Skirt`;
  let uploads = 0;
  handler = async (url) => {
    if (url === "https://serpapi.com/image") {
      uploads++;
      return json({ image_id: `img_${uploads}` });
    }
    if (url.startsWith("https://serpapi.com/search.json")) return json({ visual_matches: visual });
    if (url.startsWith("https://api.tavily.com/")) return json({ images: [], results: [] });
    if (url.startsWith("https://api.openai.com/")) {
      return json({ id: "r", object: "response", status: "completed", model: "gpt-4o-mini", output: [{ id: "m", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify({ products: [] }), annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
    }
    const title = titles[url.split("?")[0]];
    if (!title) return new Response("Not Found", { status: 404 });
    return new Response(`<meta property="og:title" content="${title}"><meta property="og:image" content="https://assets.myntassets.com/p.jpg"><meta property="og:price:amount" content="1,999">`, { status: 200, headers: { "Content-Type": "text/html" } });
  };
  const tinyJpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const look = {
    ...base, id: "screen-1", imageUrl: tinyJpeg, pieces: [], accessories: "", makeup: "",
    jewellery: "Pearl drop earrings", footwear: "Gold juttis",
    outfit: "Terracotta embroidered straight kurta with matching palazzo", outfitColor: "Terracotta",
  } as LookRecommendation;
  clearLensCache();
  const res = await searchProductsForLook(look, profile, "all", true);
  const groupFor = (re: RegExp) => res.groups?.find((g) => re.test(g.recommendedItemTitle));
  const earringsGroup = groupFor(/earrings/i);
  assert.ok(earringsGroup, "the earrings requirement exists");
  assert.ok(earringsGroup!.products.every((p) => ![SAREE_PLURAL, SARI, EARRINGS].includes(p.productUrl.split("?")[0])), "no Lens product (saree or otherwise) under Pearl drop earrings");
  const screened = (re: RegExp) => logs.find((l) => l.msg === "Google Lens matches screened for requirement" && re.test(String(l.obj.item)))?.obj;
  const earringsLog = screened(/earrings/i);
  assert.deepEqual(earringsLog?.skipped, { category_not_routed: visual.length }, "jewellery is not offered Lens matches");
  assert.equal(earringsLog?.accepted, 0);

  const lehengaGroup = groupFor(/lehenga/i)!;
  const lehengaUrls = lehengaGroup.products.map((p) => p.productUrl.split("?")[0]);
  assert.ok(lehengaUrls.includes(LEHENGA(1)), "a valid Lens lehenga still passes");
  assert.ok(!lehengaUrls.includes(SAREE_PLURAL) && !lehengaUrls.includes(SARI), "sarees (plural, sari) are not lehengas");
  const lehengaLog = screened(/lehenga/i)!;
  const skipped = lehengaLog.skipped as Record<string, number>;
  assert.equal(lehengaLog.accepted, LENS_CANDIDATES_PER_REQUIREMENT);
  assert.ok(skipped.subcategory_mismatch >= 2, "sarees logged as subcategory mismatches");
  assert.ok(skipped.candidate_limit >= 1, "matches beyond the per-requirement limit are logged");
  assert.ok((skipped.category_mismatch ?? 0) >= 1, "juttis/earrings logged as category mismatches for an outfit");
  assert.ok((lehengaLog.examples as string[]).some((e) => e.startsWith("subcategory_mismatch: Kalini Rust Kanjeevaram Sarees")));

  const footwearGroup = groupFor(/jutti/i)!;
  assert.ok(footwearGroup.products.some((p) => p.productUrl.startsWith(JUTTIS)), "a valid Lens footwear match still passes");
  const footwearLog = screened(/jutti/i)!;
  assert.ok((footwearLog.skipped as Record<string, number>).category_mismatch >= 2, "garments are category mismatches for footwear");
  console.log("✓ Passed");

  console.log("\n[6] Duplicates are logged; a jewellery-only request spends no Lens upload...");
  // The duplicate (same name, other URL) only shows when the limit is not reached first: a blouse requirement sees none
  const dupLook = { ...look, id: "screen-dup" } as LookRecommendation;
  clearLensCache();
  logs.length = 0;
  const onlyLehengas = visual.filter((v) => v.position === 5 || v.position === 13);
  const savedVisual = [...visual];
  visual.length = 0;
  visual.push(...onlyLehengas);
  await searchProductsForLook(dupLook, profile, "outfit", true);
  const dupLog = screened(/lehenga/i)!;
  assert.equal((dupLog.skipped as Record<string, number>).duplicate, 1, "the same product under a second URL is logged as a duplicate");
  visual.length = 0;
  visual.push(...savedVisual);

  clearLensCache();
  uploads = 0;
  await searchProductsForLook({ ...look, id: "screen-jewellery" } as LookRecommendation, profile, "jewellery", true);
  assert.equal(uploads, 0, "no Lens upload when no outfit or footwear item is searched");
  console.log("✓ Passed");

  const everything = JSON.stringify(res) + JSON.stringify(logs);
  assert.ok(!everything.includes(SECRET), "no API key in responses or logs");

  console.log("\n======================================================================");
  console.log("ALL LENS SCREENING TESTS PASSED");
  console.log("======================================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
