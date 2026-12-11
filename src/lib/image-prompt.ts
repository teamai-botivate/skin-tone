import type { LookRecommendation, SkinTuneProfile } from "@/lib/skintune-schemas";
import { getStylingContext } from "@/lib/styling-context";

export type OccasionContext = { occasion: string; details: string };

// Look-piece categories (as defined by the recommendation schema) that are not clothing garments
const NON_GARMENT_PIECE_CATEGORY = /\b(shoe|footwear|jewel|accessor|bag|hair|makeup|finish)/i;

export type StylingAddendum = {
  expression: string;
  headAndCameraAngle: string;
  bodyLanguage: string;
  hairstyleRendering: string;
  fitNotes: string;
  environmentAndSetting: string;
  flatteringDirection: string;
};

/**
 * The reviewed styling brief behind a look, as one line of context for image generation.
 * Empty when the look carries none (looks from older sessions). It is deliberately framed as
 * background: the look's own outfit, garments, footwear, jewellery and accessories decide what
 * is rendered, and the intent may only help the render express the same aesthetic and occasion.
 */
export function formatStyleIntent(look: Pick<LookRecommendation, "styleIntent">): string {
  const intent = look.styleIntent;
  if (!intent) return "";
  const facts = [
    intent.effectiveOccasion ? `occasion: ${intent.effectiveOccasion}` : "",
    intent.themeOrAesthetic ? `aesthetic: ${intent.themeOrAesthetic}` : "",
    intent.styleDirection ? `style direction: ${intent.styleDirection}` : "",
    intent.mustInclude?.length ? `the person asked for: ${intent.mustInclude.join("; ")}` : "",
    intent.mustAvoid?.length ? `the person asked to avoid: ${intent.mustAvoid.join("; ")}` : "",
  ].filter(Boolean);
  if (!facts.length) return "";
  return `REVIEWED STYLING INTENT (background only — the outfit, garment breakdown, colour, footwear, jewellery and accessories stated above are authoritative and must be rendered exactly as given; use this only so the mood, posture and setting express the same aesthetic and occasion): ${facts.join(". ")}.`;
}

export function buildMinimalPoseFallback(): string {
  return "Compose this as one natural, well-lit, coherent photograph appropriate to the occasion and outfit.";
}

/**
 * How the person's BODY is decided. With a full-body photo it is the second reference image (the
 * selfie alone made the model invent a generic slim model body under the user's face, so the
 * face looked pasted on a stranger's body, often with a selfie-sized head). Without one, the body
 * must follow what the selfie shows: age, skin tone, and the build visible in face, neck and shoulders.
 */
export function buildBodyReferenceInstruction(hasBodyPhoto: boolean): string {
  return hasBodyPhoto
    ? "TWO REFERENCE PHOTOS OF THE SAME PERSON: the FIRST image is their face (identity, facial features, skin tone); the SECOND image is their own full-body photo. " +
        "Take their real body from the SECOND image: height and overall proportions, head-to-body ratio, shoulder width, bust, waist, hips, arm and leg length, body weight and build, and the skin tone of their neck, arms and hands. " +
        "Keep how they naturally carry themselves, as the SECOND image shows: shoulder set, spine and neck line, and natural stance. " +
        "The rendered body must be recognisably THIS person's body, at its real size and shape — exactly as they are: never heavier, wider, fuller-faced or broader, and never slimmer, taller, longer-legged, curvier, older, younger or more 'model-like'. When in doubt, follow the SECOND image, not a guess. " +
        "POSE: a natural, relaxed pose a real person of this body would hold for a photo (standing or walking naturally, weight on one leg, hands relaxed, at a pocket, holding the bag or touching the dupatta). " +
        "Never an exaggerated fashion-model pose that changes how the body looks: no mid-twirl spins, extreme hip pops, deep twists, crossed legs that lengthen the legs, or low camera angles that stretch the body. " +
        "Ignore only the second photo's clothes and background."
    : "BODY: only a face photo is available. Give the person a natural, believable body that clearly belongs to the face in the photo: the same age, the same skin tone on neck, arms and hands, and an average, healthy build in proportion with their neck and shoulders — never heavier or wider than the photo suggests, and not a generic slim fashion-model body either. A round or full face does not mean a heavy body. " +
        "Keep a realistic head-to-body proportion for their age (an adult is about seven to seven and a half head-heights tall); the head must not look enlarged or too small for the body.";
}

/**
 * The jewellery to render: exactly the pieces the look names (the same pieces the shopping
 * section finds), drawn as current fashion jewellery rather than a generic or dated set.
 */
export function buildJewelleryInstruction(look: Pick<LookRecommendation, "jewellery" | "pieces">): string {
  const text = (look.jewellery || "").replace(/[.\s]+$/, "").trim();
  const pieceNames = (look.pieces || [])
    .filter((p) => /jewel/i.test(p.category || ""))
    .map((p) => [p.name, p.detail].filter(Boolean).join(" — "))
    .filter((p) => p && !text.toLowerCase().includes(p.toLowerCase()));
  if (!text || /^(none|no jewell?e?ry)\b/i.test(text)) {
    return pieceNames.length ? `Jewellery: ${pieceNames.join("; ")}.` : "Jewellery: none — the person wears no jewellery in this look.";
  }
  return [
    `Jewellery: ${text}${pieceNames.length ? ` (pieces: ${pieceNames.join("; ")})` : ""}.`,
    "Render exactly these pieces and no others: each with the type, design, size, metal and finish named, crafted like current designer fashion jewellery (crisp modern shapes and a realistic metal shine), never a generic, dated or costume-looking set.",
    "Every piece must be clearly visible in the photo: any earrings show clearly (hair styled so it does not hide them), and any necklace, bracelet, ring or watch sits naturally on the neck and wrist at a believable real-life scale.",
  ].join(" ");
}

/**
 * The face is lit from the front whatever the setting: a sunset or backlit scene left the face in
 * shadow and the person looked darker than they are.
 */
export const FACE_LIGHTING_INSTRUCTION =
  "SKIN TONE & FACE LIGHT: their skin tone must match the reference photo exactly — never darker, duller or greyer, and never lightened or whitened. " +
  "Light the face like a professional portrait: a soft, even key light from the front (bounce or reflector), so the face is bright, clear and evenly lit, with catchlights in the eyes. " +
  "Whatever the setting (sunset, evening, indoor or night), the background may be moody or backlit but the face and body are never in shadow, silhouetted or underexposed. " +
  "Shoot with a portrait lens from a slight distance at chest-to-eye height (no wide-angle distortion, no high or low angle that widens the face or body).";

/**
 * The look's makeup, applied visibly. A bare "Makeup: …" line next to "no beauty filter" came out
 * as no makeup at all.
 */
export function buildMakeupInstruction(makeup: string | undefined): string {
  const text = (makeup || "").replace(/[.s]+$/, "").trim();
  if (!text || /^(none|no makeup)/i.test(text)) return "Makeup: none — natural, clean, well-groomed skin.";
  if (/^(clean|natural)s+(naturals+)?grooming/i.test(text)) return `Grooming: ${text}.`;
  return [
    `MAKEUP (must be clearly applied and visible on the face): ${text}.`,
    "Do it like a professional makeup artist for this occasion: an even, radiant base in their own exact shade, defined and groomed brows, the eye makeup described, soft blush and contour that suit their face, and the lip colour described.",
    "It must read as a finished, polished makeup look in the photo — never a bare, unmade face — while their features and skin tone stay exactly their own.",
  ].join(" ");
}

export function buildLookEditPrompt(
  look: LookRecommendation,
  profile: SkinTuneProfile,
  context: OccasionContext,
  addendum: StylingAddendum | null,
  options: { hasBodyPhoto?: boolean } = {},
): string {
  const ctx = getStylingContext(profile);
  // Occasion-specific rendering rules follow the generated look itself (which the styling model
  // derived from the user's full brief), not the raw selected occasion, which may be stale or
  // superseded by the user's custom styling notes.
  const occText = `${look.note || ""} ${look.title || ""} ${look.outfit || ""}`.toLowerCase();
  const isGarba = occText.includes("garba") || occText.includes("navratri") || occText.includes("dandiya");
  // The reviewed brief's direction for this batch ("" for looks from older sessions)
  const styleDirection = look.styleIntent?.styleDirection || "";
  // A vacation setting is read from the look's occasion (the reviewed brief's effective occasion,
  // else the look's own title and note) — never from seasonal words such as "summer" or
  // "holiday", and never from a garment name like "resort shirt".
  const occasionText = (look.styleIntent?.effectiveOccasion || `${look.title || ""} ${look.note || ""}`).toLowerCase();
  const isVacationOrResort = /\b(vacation|resort|beach|goa)\b/.test(occasionText);
  // Ethnic wear is only ruled out for an explicitly western look; a traditional, fusion or mixed
  // direction keeps whatever garments the look names.
  const excludesEthnicWear = styleDirection === "western";
  // Each piece with its own description: "Top" alone let the model draw a kurta for a
  // "sleeveless top with lace detailing", and a matching dupatta for a cream mirror-work one
  const garmentBreakdown = (look.pieces || [])
    .filter((p) => !NON_GARMENT_PIECE_CATEGORY.test(p.category))
    .map((p) => {
      const name = (p.name || "").trim();
      const detail = (p.detail || "").trim().replace(/[.\s]+$/, "");
      if (!detail || detail.toLowerCase().includes(name.toLowerCase()) && detail.length > name.length + 8) return detail || name;
      return `${name} (${detail})`;
    })
    .filter(Boolean);

  const demographicInstruction = ctx.isBoy
    ? `DEMOGRAPHIC & GENDER INTEGRITY: The subject is a young BOY child (age: ${profile.ageGroup || "child"}). The generated photo MUST depict an age-appropriate young boy in boys' kidswear. Do NOT change their gender presentation to a girl. Strictly NO dresses, skirts, chaniya choli, lehenga, adult women's kurtis, high heels, or makeup. The child must be dressed strictly in boys' clothing matching the requested outfit: ${look.outfit}.`
    : ctx.isGirl
      ? `DEMOGRAPHIC & GENDER INTEGRITY: The subject is a young GIRL child (age: ${profile.ageGroup || "child"}). The generated photo MUST depict an age-appropriate young girl in girls' clothing. Strictly NO adult women's mature styling or high heels.`
      : ctx.isKids
        ? `DEMOGRAPHIC INTEGRITY: The subject is a young child (age: ${profile.ageGroup || "child"}). The generated photo MUST depict an age-appropriate child in comfortable kidswear. Strictly NO adult clothing or mature styling.`
        : ctx.isMan
          ? `DEMOGRAPHIC INTEGRITY: The subject is an adult man. Style in sophisticated, well-proportioned menswear. Strictly masculine tailoring, natural masculine grooming, correct shoulder posture, and authentic garment drape (proper sleeve length, natural chest drape, and clean trouser break at the footwear). Strictly NO women's clothing, NO feminine silhouettes, and NO feminine jewellery or accessories.`
          : `DEMOGRAPHIC INTEGRITY: The subject is an adult woman. Style in women's fashion.`;

  const garbaInstruction = isGarba
    ? ctx.isBoy
      ? `CULTURAL OCCASION AUTHENTICITY: This is a traditional Garba / Navratri festival celebration for a young boy. The outfit MUST be an authentic Indian festive boys' outfit (such as a boys' embroidered kurta-pyjama or kurta-dhoti set with festive Nehru jacket and mojaris). Do NOT render women's or girls' clothing, dresses, or skirts.`
      : ctx.isMan
        ? `CULTURAL OCCASION AUTHENTICITY: This is a traditional Garba / Navratri festival celebration for a man. The outfit MUST be an authentic Indian festive men's outfit (such as an embroidered kurta-dhoti or kurta-pyjama set with mojaris).`
        : `CULTURAL OCCASION AUTHENTICITY: This is a traditional Garba / Navratri festival celebration. The outfit MUST be an authentic Indian festive outfit (such as a flared mirror-work chaniya choli or lehenga) with traditional festive jewellery (such as oxidised silver jhumkas) and festive accessories (potli bag). Do NOT render western casual dresses, office blazers, modern western midi dresses, or corporate work totes.`
    : "";

  const vacationInstruction = !isVacationOrResort
    ? ""
    : !excludesEthnicWear
      ? `OCCASION SETTING: This look is for a relaxed vacation / resort occasion. Render the outfit exactly as described — ${look.outfit} — keeping every garment as named (including any traditional or ethnic pieces) with light, breathable, comfortable styling, in a sunny, pleasant outdoor vacation environment.`
      : ctx.isBoy
      ? `OCCASION & RESORT CASUAL AUTHENTICITY: This is a casual vacation / resort setting (e.g. Goa vacation) for a young boy. The outfit MUST be age-appropriate casual resort wear matching the recommended outfit: ${look.outfit} (such as a breathable linen or cotton shirt, relaxed shorts, casual resort co-ord, with casual sandals or sneakers). Strictly DO NOT render traditional Indian ethnic wear (NO kurta, NO pyjama, NO dhoti, NO sherwani) and NO formal suits. The setting MUST be a sunny, pleasant coastal resort / vacation outdoor environment.`
      : ctx.isKids
        ? `OCCASION & RESORT CASUAL AUTHENTICITY: This is a casual vacation / resort setting for a child. The outfit MUST be age-appropriate casual resort wear matching the recommended outfit: ${look.outfit} (breathable linen/cotton, shorts, tees, co-ord set, sandals). Strictly DO NOT render traditional ethnic wear (no kurta, pyjama, lehenga) or formal suits.`
        : ctx.isMan
          ? `OCCASION & RESORT CASUAL AUTHENTICITY: This is a casual vacation / resort setting. The outfit MUST be relaxed resort wear: ${look.outfit} (linen shirt, resort shorts/chinos, loafers/sandals). Strictly DO NOT render traditional ethnic kurta/sherwani or corporate suits.`
          : `OCCASION & RESORT CASUAL AUTHENTICITY: This is a casual vacation / resort setting. The outfit MUST be relaxed resort wear: ${look.outfit} (breezy resort dress, linen co-ord, sandals). Strictly DO NOT render heavy traditional ethnic wear (no heavy sarees, no bridal lehengas) or corporate office suits.`;

  // Fusion is decided per look: by the brief's direction for the batch, or by this look's own
  // title, note and outfit — never by "Indo-Western" appearing anywhere in the profile, which
  // would push fusion tailoring onto the traditional looks of the same batch.
  const namesFusion = /\bindo[- ]western\b|\bfusion\b/.test(occText);
  const fusionGarmentCue =
    occText.includes("pant-saree") ||
    occText.includes("pre-draped") ||
    occText.includes("dhoti-pant") ||
    occText.includes("tuxedo bandhgala") ||
    occText.includes("asymmetric") ||
    occText.includes("cowl kurta");
  const isIndoWestern =
    styleDirection === "fusion" ||
    namesFusion ||
    // A traditional look may use these cuts too; only call it fusion when it says so
    (styleDirection !== "traditional" && fusionGarmentCue);

  const indoWesternInstruction = isIndoWestern
    ? ctx.isBoy
      ? `INDO-WESTERN FUSION VISUAL FIDELITY: The outfit is a modern, age-appropriate boys' Indo-Western fusion set (such as an asymmetric cut kurta with tailored stretch chino trousers, or a printed bundi waistcoat over a short kurta set). The garments must look sharp, stylish, and comfortable for a young boy with no bulky, uncomfortable layers.`
      : ctx.isGirl
        ? `INDO-WESTERN FUSION VISUAL FIDELITY: The outfit is a modern, age-appropriate girls' Indo-Western fusion set (such as a crop top with ruffled palazzo pants and an attached sheer flutter cape, or an elasticated pre-stitched pant-saree jumpsuit). It must be stylish, comfortable, and completely free of loose falling dupattas.`
        : ctx.isKids
          ? `INDO-WESTERN FUSION VISUAL FIDELITY: The outfit is an age-appropriate children's Indo-Western fusion set with clean lines, comfortable stretch bottoms, and modern tailored touches.`
          : ctx.isMan
            ? `INDO-WESTERN FUSION VISUAL FIDELITY: The outfit is contemporary menswear Indo-Western fusion (such as an asymmetric high-low kurta with diagonal placket paired with sharp tailored cigarette trousers, a tuxedo-style bandhgala with satin lapel detailing, or an open-front long achkan over a cowl-draped kurta). The bottoms MUST be crisp, tailored modern trousers (STRICTLY NO loose baggy traditional salwars or pyjamas). Footwear must be leather dress loafers or monk straps.`
            : `INDO-WESTERN FUSION VISUAL FIDELITY: The outfit is cutting-edge, high-fashion contemporary women's Indo-Western fusion (such as a pre-draped saree with a structured blazer or sculpted corset blouse and metallic belt, an embellished bustier with draped dhoti pants or tiered ruffle shararas and a flowing floor-length sheer cape jacket, a belted saree jumpsuit, an asymmetric embroidered peplum short kurti with cowl pants, or a brocade ball-skirt with a crisp tailored shirt). Visually render the exact latest fusion silhouette described in the outfit — sharp modern tailoring seamlessly blended with rich Indian textiles, perfectly fitted with clean structural lines and no messy loose wraps.`
    : "";

  // Contemporary saree detection (for women):
  const isSareeLook =
    /\b(saree|saris?)\b/i.test(look.outfit) ||
    (look.pieces || []).some((p) => /\b(saree|saris?)\b/i.test(p.name));
  const isContemporarySaree =
    isSareeLook &&
    !ctx.isBoy &&
    !ctx.isMan &&
    (look.styleIntent?.sareeAesthetic === "contemporary" ||
      look.styleIntent?.sareeAesthetic === "traditional_with_modern_touch" ||
      /\b(pre-draped|ready-to-wear|pre-stitched|pant-style|pant-saree|dhoti-style|dhoti-saree|cowl|ruffle|concept|belted|corset|bustier|cape|blazer|tissue|organza|metallic)\b/i.test(
        occText,
      ) ||
      /\b(latest|new fashion|trendy|designer|modern)\b/i.test(
        look.styleIntent?.mustInclude?.join(" ") || "",
      ));

  const contemporarySareeInstruction = isContemporarySaree
    ? `CONTEMPORARY & LATEST SAREE VISUAL FIDELITY: This is a high-fashion, latest contemporary saree ensemble (${look.outfit}). Visually render modern designer construction: crisp, impeccably pre-draped or concept silhouette, sleek pleated lines, modern designer blouse (${look.pieces?.find((p) => p.category === "Top")?.name || "corset, sculpted bustier, or tailored cropped blazer blouse"}), modern styling (such as a sleek metallic belt or structured layer if specified), and luxurious contemporary fabric texture (such as liquid metallic sheen, fluid satin crepe, or translucent organza). The drape must look effortlessly chic, modern, and structured — NOT a bulky, messy, or plain traditional drape.`
    : "";

  // Cocktail / mocktail / party occasion detection:
  const isCocktailOrParty =
    /\b(cocktail|mocktail|party|soiree|soirée|night out|evening celebration|afterparty|club)\b/i.test(occText) ||
    /\b(cocktail|mocktail|party|soiree|soirée)\b/i.test(occasionText);

  const cocktailPartyInstruction = isCocktailOrParty && !ctx.isBoy && !ctx.isKids
    ? `COCKTAIL & PARTY OCCASION ATMOSPHERE: This look is styled for a high-glam cocktail, mocktail, or evening party occasion. Visually render sophisticated evening glamour: the subject in a chic, confident, poised posture with polished high-fashion grooming (${look.hairstyle}, ${look.makeup}). The setting and ambient lighting MUST reflect an upscale evening party or cocktail lounge — such as an elegant rooftop terrace, chic moody cocktail bar with warm bokeh ambient lighting, or modern luxury evening venue. Strictly avoid daylight office, outdoor picnic, or casual domestic settings.`
    : "";

  const menEthnicIntegrity = (ctx.isMan || ctx.isBoy)
    ? `MASCULINE STYLING & ETHNIC WEAR INTEGRITY (CRITICAL): For men and boys wearing Indian traditional, ethnic, or festive attire (such as kurtas, sherwanis, bandhgalas, kurta-pyjama, dhoti-kurta): 1) WAIST BELTS ARE STRICTLY FORBIDDEN OVER ETHNIC TUNICS: NEVER render a belt strapped, buckled, or worn over the outside waist of a kurta or sherwani! Kurtas are tunic garments that MUST drape freely, straight, and naturally over the bottoms without any external waist belt cinching them. 2) STRICTLY NO FEMININE JEWELLERY: NEVER render women's jewellery on men — strictly NO gold temple necklaces, NO dangling pendants, NO choker necklaces, NO jhumkas, and NO feminine chains hanging over the chest/collar. Men's traditional accessories must be strictly masculine (e.g. an analog watch, metallic kada bracelet, royal sherwani brooch/sarpech, or multi-strand royal pearl groom mala only for wedding grooms). 3) STRICTLY NO WOMEN'S ACCESSORIES: NEVER render women's accessories on men — strictly NO potli bags, clutches, or women's purses.`
    : "";

  const parts = [
    options.hasBodyPhoto
      ? `This is a real specific person. Two things must never change: WHO this person is (their face, facial structure, facial features and skin tone stay recognizably this exact same person) and THEIR REAL BODY (the size, shape, proportions and build shown in their full-body photo). Hairstyle, expression, clothing, makeup and background are yours to change; the pose changes only within the natural-pose rule below. You are re-styling this person for a new shoot, not lightly editing their photo.`
      : `This is a photo of a real specific person. The ONLY thing that must never change is WHO this person is: their face, facial structure, facial features, and skin tone must stay recognizably this exact same person. Everything else — hairstyle, expression, pose, body language, clothing, makeup, background — is yours to change as much as needed to produce the best possible result. Preserving identity is not the same as preserving the original photo; you are re-styling this person for a new shoot, not lightly editing their selfie.`,
    demographicInstruction,
    buildBodyReferenceInstruction(Boolean(options.hasBodyPhoto)),
    "The face must be seamlessly and naturally part of the new photo, at the same angle and perspective as the body. It must never look like a face cut out and pasted onto a different body or pose; the neck, jaw, hairline, and shoulders must blend continuously into the body below with consistent lighting and perspective, as if this is one single photograph taken in one moment, not a composite.",
    // Head-to-toe full-length framing mandate
    "COMPOSITION & FRAMING: Strictly compose this as a full-length, head-to-toe fashion editorial photograph. The entire subject must be completely visible from the crown of their head all the way down to their feet and footwear, grounded naturally in the environment. Do NOT crop at the waist, hips, thighs, or knees; the complete outfit, bottoms, and styled footwear must be fully visible in the image.",
    "The head and face must be sized correctly and naturally for a full-length photograph — proportional to the rest of the body the way a real full-body editorial photo actually looks, not enlarged or close-up-sized like a selfie.",
    context.details
      ? `Re-dress and re-style this exact person for the occasion and setting described in the user's own styling request ("${context.details}"), which takes precedence over the selected occasion ("${context.occasion || "everyday"}") wherever they differ.`
      : `Re-dress and re-style this exact person for a ${context.occasion || "everyday"} setting.`,
    addendum ? "" : buildMinimalPoseFallback(),
    `New outfit: ${look.outfit}`,
    garmentBreakdown.length
      ? `Garment breakdown — render exactly these clothing pieces together as this one outfit, with no substitutions: ${garmentBreakdown.join("; ")}. Each piece's description is binding: its sleeves, neckline, length, colour, fabric and work must look exactly as described. Never swap a piece for a more common one (a top is not a kurta, a crop top is not a kurti), and a piece described in a contrasting colour keeps that colour instead of matching the main outfit.`
      : "",
    `Colour direction: ${look.outfitColor}`,
    formatStyleIntent(look),
    `Footwear: ${look.footwear}. Render exactly this footwear type in exactly this colour (white stays white, gold stays gold; never swap it for brown leather or another style). The footwear must be fully and clearly visible on their feet grounded in this head-to-toe shot.`,
    buildJewelleryInstruction(look),
    `Accessories: ${look.accessories}`,
    garbaInstruction,
    vacationInstruction,
    indoWesternInstruction,
    contemporarySareeInstruction,
    cocktailPartyInstruction,
    menEthnicIntegrity,
    `New hairstyle: ${look.hairstyle}. This hairstyle MUST be visibly and clearly restyled to match this description — do not leave the hair looking like the input photo. A different look calls for a different hairstyle; rendering the same hair across every look is a failure. Changing hairstyle does NOT change who this person is, so restyle it with confidence.`,
    buildMakeupInstruction(look.makeup),
    FACE_LIGHTING_INSTRUCTION,
    profile.bodyBuild ? `Preserve their natural build (${profile.bodyBuild}) — do not alter body shape.` : "",
    `The outfit must fit this exact person correctly: the garments should drape, sit, and follow their actual body shape and proportions as if properly tailored for them — correct shoulder line, sleeve and hem length, and natural fabric fall for their build. It should never look pasted on, stretched, floating away from the body, or cut for a different body shape. This should read as clothing that genuinely suits and flatters this specific person, not a generic outfit overlaid on them.`,
    context.details ? `Context: ${context.details}` : "",
    addendum
      ? `Pose, expression, hairstyle rendering, setting, and body language for this specific person and this specific look (decided by analyzing their actual photo, and deliberately different from this person's other looks in this same shoot): Facial expression: ${addendum.expression} Head and camera angle: ${addendum.headAndCameraAngle} Body language and pose: ${addendum.bodyLanguage} How the new hairstyle should actually render on this person's head/face shape: ${addendum.hairstyleRendering} Background/setting: ${addendum.environmentAndSetting} What will make this specific person look genuinely great in this look: ${addendum.flatteringDirection} ${addendum.fitNotes}`
      : "",
    "Flattering, natural-looking light (no heavy smoothing or plastic-looking skin; skin texture stays real), no visible text or watermark. Professional editorial photo quality, the kind of natural, well-composed photo you'd see in a stylish social-media outfit post — not a stiff studio ID photo.",
    options.hasBodyPhoto
      ? "Reminder: keep the same face and identity as the FIRST photo and the same real body (size, shape, proportions, build) as the SECOND photo, seamlessly integrated into the new scene (not pasted-looking) — full-length head-to-toe framing with the complete outfit and footwear fully visible, in a natural pose, with hairstyle, expression and clothing changed as directed above."
      : "Reminder: keep the same face and identity as the input photo, seamlessly integrated into the new scene (not pasted-looking) — full-length head-to-toe framing with the complete outfit and footwear fully visible, hairstyle, expression, pose, and clothing all changed as directed above.",
  ];
  return parts.filter(Boolean).join(" ");
}
