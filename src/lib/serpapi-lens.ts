/**
 * SerpAPI Google Lens: visually similar products for a look's GENERATED IMAGE.
 *
 * The generated image is a base64 data URL (never publicly hosted), so it is uploaded to
 * SerpAPI's Image API (`POST https://serpapi.com/image`, multipart, JPG/PNG/WebP, max 500 KB),
 * which returns an `image_id` valid for 10 minutes; Google Lens is then searched with that id
 * (`engine=google_lens`, `type=visual_matches`, `country=in`, `hl=en`).
 *
 * One Lens search runs per look image: results are cached by a hash of the image bytes, and the
 * short-lived `image_id` is never cached or reused. Results are only *candidates* — the caller
 * sends them through the same URL, consistency and product-page verification as every other
 * provider. Lens prices are not used. Any failure (no key, bad image, quota, timeout) returns
 * no matches and the other providers carry on.
 *
 * Privacy: the image sent is the generated look photo, which shows the customer's face. Nothing
 * here crops or analyses faces; see the integration notes for the consent question.
 */
import { createHash } from "node:crypto";
import { logger } from "./logger";
import { cleanUrl, getCanonicalProductUrl, getRetailerFromUrl, isValidProductUrl, determineUrlType } from "./retailer-urls";

if (typeof window !== "undefined") {
  throw new Error("serpapi-lens module can only be executed on the server.");
}

export const SERPAPI_IMAGE_URL = "https://serpapi.com/image";
export const SERPAPI_SEARCH_URL = "https://serpapi.com/search.json";
/** SerpAPI's Image API limit is 500 KB; a margin keeps multipart overhead out of the question. */
export const LENS_UPLOAD_MAX_BYTES = 480 * 1024;
const UPLOAD_TIMEOUT_MS = 20_000;
const SEARCH_TIMEOUT_MS = 30_000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_LIMIT = 100;

/** One Google Lens visual match that points at an approved Indian retailer's product page. */
export type LensMatch = {
  /** Title as Lens shows it (the store's page title); never used as a verified product name. */
  title: string;
  /** Canonical product page URL on an approved retailer. */
  url: string;
  /** Retailer derived from the URL itself (falls back to Lens's `source` label). */
  retailer: string;
  /** Product image Lens shows for the page (full image, else thumbnail); a hint, not verified. */
  imageUrl?: string;
  /** Lens's visual rank (1 = most similar). */
  position: number;
};

export type LensFailure = {
  status: "missing_key" | "invalid_key" | "rate_limited" | "timeout" | "error";
  message: string;
};

export type LensSearchResult = { matches: LensMatch[]; failure?: LensFailure };

const cleanEnv = (val?: string) => (val ?? "").trim().replace(/^["']|["']$/g, "").trim();

export function getSerpApiKeyDiagnostics() {
  const key = cleanEnv(process.env.SERPAPI_API_KEY);
  return { isConfigured: Boolean(key), keyName: "SERPAPI_API_KEY" as const };
}

/** Removes the API key from any text before it is logged or returned. */
function redact(text: string): string {
  const key = cleanEnv(process.env.SERPAPI_API_KEY);
  let out = text;
  if (key) out = out.split(key).join("[redacted]");
  return out.replace(/api_key=[^&\s"']+/gi, "api_key=[redacted]");
}

export class SerpApiError extends Error {
  constructor(public readonly status: number, detail: string) {
    super(redact(`SerpAPI request failed with status ${status}${detail ? `: ${detail.slice(0, 200)}` : ""}`));
    this.name = "SerpApiError";
  }
}

// ---- Image handling ---------------------------------------------------------------------

const DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([a-z0-9+/=\s]+)$/i;

/**
 * True for a generated look image Lens can use: a base64 JPEG/PNG/WebP data URL. Empty values,
 * placeholders ("/replace-with-generated/…", "pending") and other formats are skipped.
 */
export function isUsableLookImage(imageUrl: string | undefined | null): imageUrl is string {
  if (!imageUrl || /replace-with-generated|pending/i.test(imageUrl)) return false;
  return DATA_URL_RE.test(imageUrl.slice(0, 64)) && DATA_URL_RE.test(imageUrl);
}

/** The raw bytes of a base64 image data URL, or null when it is not one. */
export function decodeImageDataUrl(imageUrl: string): { mime: string; buffer: Buffer } | null {
  const m = DATA_URL_RE.exec(imageUrl);
  if (!m) return null;
  const buffer = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (buffer.length === 0) return null;
  return { mime: m[1].toLowerCase().replace("jpg", "jpeg"), buffer };
}

type SharpFactory = (input: Buffer) => {
  rotate: () => ReturnType<SharpFactory>;
  resize: (opts: { width: number; height: number; fit: "inside"; withoutEnlargement: boolean }) => ReturnType<SharpFactory>;
  jpeg: (opts: { quality: number; mozjpeg?: boolean }) => ReturnType<SharpFactory>;
  toBuffer: () => Promise<Buffer>;
};

/** sharp ships with Next.js (optional dependency); null if it isn't installed. */
async function loadSharp(): Promise<SharpFactory | null> {
  try {
    const mod = (await import("sharp")) as unknown as { default?: SharpFactory };
    return (mod.default ?? (mod as unknown as SharpFactory)) || null;
  } catch {
    return null;
  }
}

/**
 * The image as a JPEG under the upload limit: downscaled and recompressed step by step. An image
 * already small enough is still re-encoded (normalising PNG/WebP). Null when it can't be made
 * small enough (or sharp is unavailable and the original is too big).
 */
export async function prepareLensUpload(
  buffer: Buffer,
  mime: string,
  maxBytes = LENS_UPLOAD_MAX_BYTES,
): Promise<{ bytes: Buffer; mime: string } | null> {
  const sharp = await loadSharp();
  if (!sharp) {
    return buffer.length <= maxBytes ? { bytes: buffer, mime } : null;
  }
  const steps: Array<{ side: number; quality: number }> = [
    { side: 1024, quality: 82 },
    { side: 1024, quality: 70 },
    { side: 900, quality: 65 },
    { side: 768, quality: 60 },
    { side: 640, quality: 55 },
    { side: 512, quality: 50 },
  ];
  for (const { side, quality } of steps) {
    const out = await sharp(buffer)
      .rotate()
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (out.length <= maxBytes) return { bytes: out, mime: "image/jpeg" };
  }
  return null;
}

// ---- SerpAPI calls ----------------------------------------------------------------------

/** Uploads the image to SerpAPI's Image API and returns its short-lived `image_id`. */
export async function uploadLensImage(bytes: Buffer, mime: string, apiKey: string): Promise<string> {
  const form = new FormData();
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  form.append("image", new Blob([new Uint8Array(bytes)], { type: mime }), `look.${ext}`);
  form.append("api_key", apiKey);
  const res = await fetch(SERPAPI_IMAGE_URL, { method: "POST", body: form, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
  const text = await res.text().catch(() => "");
  if (!res.ok) throw new SerpApiError(res.status, text);
  let data: { image_id?: unknown; error?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    throw new SerpApiError(res.status, "Image upload returned invalid JSON");
  }
  if (typeof data.error === "string" && data.error) throw new SerpApiError(res.status, data.error);
  if (typeof data.image_id !== "string" || !data.image_id) throw new SerpApiError(res.status, "Image upload returned no image_id");
  return data.image_id;
}

type RawVisualMatch = {
  position?: unknown;
  title?: unknown;
  link?: unknown;
  source?: unknown;
  thumbnail?: unknown;
  image?: unknown;
};

/** Runs Google Lens (visual matches, India) for an uploaded image id. */
export async function searchLensVisualMatches(imageId: string, apiKey: string): Promise<RawVisualMatch[]> {
  const params = new URLSearchParams({
    engine: "google_lens",
    image_id: imageId,
    type: "visual_matches",
    country: "in",
    hl: "en",
    api_key: apiKey,
  });
  const res = await fetch(`${SERPAPI_SEARCH_URL}?${params.toString()}`, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
  const text = await res.text().catch(() => "");
  if (!res.ok) throw new SerpApiError(res.status, text);
  let data: { visual_matches?: unknown; error?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    throw new SerpApiError(res.status, "Google Lens returned invalid JSON");
  }
  // SerpAPI reports "no results" as an error string with HTTP 200: that is an empty result
  if (typeof data.error === "string" && data.error && !/hasn't returned any results/i.test(data.error)) {
    throw new SerpApiError(res.status, data.error);
  }
  return Array.isArray(data.visual_matches) ? (data.visual_matches as RawVisualMatch[]) : [];
}

/** Storefronts Lens returns that sell outside India (other currencies / no Indian delivery). */
const FOREIGN_STOREFRONT_RE = /^https?:\/\/(?:[a-z0-9-]+\.)*etsy\.com\//i;

const httpUrl = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v) ? v : undefined);

/**
 * Keeps only matches whose link is an individual product page on an approved Indian retailer;
 * listing/search pages, foreign storefronts, social sites and malformed entries are dropped.
 * Retailer comes from the URL. No price, brand or availability is taken from Lens.
 */
export function normalizeLensMatches(raw: RawVisualMatch[]): LensMatch[] {
  const seen = new Set<string>();
  const out: LensMatch[] = [];
  raw.forEach((m, i) => {
    const link = httpUrl(m?.link);
    const title = typeof m?.title === "string" ? m.title.replace(/\s+/g, " ").trim() : "";
    if (!link || !title || FOREIGN_STOREFRONT_RE.test(link)) return;
    const clean = cleanUrl(link);
    if (!clean || !isValidProductUrl(clean)) return;
    const url = getCanonicalProductUrl(clean);
    if (determineUrlType(url) !== "exact_product" || seen.has(url)) return;
    seen.add(url);
    const source = typeof m?.source === "string" ? m.source.trim() : "";
    out.push({
      title,
      url,
      retailer: getRetailerFromUrl(url) || source || "Store",
      imageUrl: httpUrl(m?.image) ?? httpUrl(m?.thumbnail),
      position: typeof m?.position === "number" ? m.position : i + 1,
    });
  });
  return out;
}

function describeFailure(err: unknown): LensFailure {
  if (err instanceof SerpApiError) {
    if (err.status === 401 || err.status === 403) return { status: "invalid_key", message: err.message };
    if (err.status === 429 || /run out of searches|plan|quota|limit/i.test(err.message)) return { status: "rate_limited", message: err.message };
    return { status: "error", message: err.message };
  }
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return { status: "timeout", message: "SerpAPI request timed out" };
  }
  return { status: "error", message: redact(err instanceof Error ? err.message : String(err)).slice(0, 200) };
}

// ---- Once per look image ----------------------------------------------------------------

type CacheEntry = { expiresAt: number; promise: Promise<LensSearchResult> };
const lensCache = new Map<string, CacheEntry>();

/** Test hook: clears cached Lens results. */
export function clearLensCache(): void {
  lensCache.clear();
}

async function runLensSearch(buffer: Buffer, mime: string, apiKey: string, hash: string): Promise<LensSearchResult> {
  const startedAt = Date.now();
  const upload = await prepareLensUpload(buffer, mime);
  if (!upload) {
    return { matches: [], failure: { status: "error", message: "Look image could not be reduced under SerpAPI's 500 KB upload limit" } };
  }
  const imageId = await uploadLensImage(upload.bytes, upload.mime, apiKey);
  const raw = await searchLensVisualMatches(imageId, apiKey);
  const matches = normalizeLensMatches(raw);
  // Counts and timings only: never the image, its id, or the key
  logger.info(
    { imageHash: hash.slice(0, 12), uploadBytes: upload.bytes.length, visualMatches: raw.length, retailerMatches: matches.length, ms: Date.now() - startedAt },
    "Google Lens (SerpAPI) search complete",
  );
  return { matches };
}

/**
 * Google Lens product matches for the look's generated image — one search per distinct image,
 * shared by every requirement of the look and cached by image hash. Never throws.
 */
export function findLensMatchesForLook(imageUrl: string | undefined): Promise<LensSearchResult> {
  const apiKey = cleanEnv(process.env.SERPAPI_API_KEY);
  if (!apiKey || !isUsableLookImage(imageUrl)) return Promise.resolve({ matches: [] });
  const decoded = decodeImageDataUrl(imageUrl);
  if (!decoded) return Promise.resolve({ matches: [] });

  const hash = createHash("sha256").update(decoded.buffer).digest("hex");
  const cached = lensCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = runLensSearch(decoded.buffer, decoded.mime, apiKey, hash).catch((err: unknown): LensSearchResult => {
    const failure = describeFailure(err);
    logger.warn({ imageHash: hash.slice(0, 12), status: failure.status, message: failure.message }, "Google Lens (SerpAPI) search failed; other providers continue");
    // A failure is not cached, so the next request can try again
    lensCache.delete(hash);
    return { matches: [], failure };
  });
  if (lensCache.size >= CACHE_LIMIT) lensCache.delete(lensCache.keys().next().value!);
  lensCache.set(hash, { expiresAt: Date.now() + CACHE_TTL_MS, promise });
  return promise;
}
