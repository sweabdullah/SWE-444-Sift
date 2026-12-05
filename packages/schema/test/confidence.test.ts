import { describe, expect, it } from "vitest";
import {
  EXTRACTED_SCALAR_FIELDS,
  assessConfidence,
  extractionJsonSchema,
  normaliseDigits,
  numberInText,
  orderByConfidence,
  pendingPayload,
  reviewKeys,
  undecidedKeys,
  validateExtraction,
  type ExtractedCard,
  type ReportedConfidence,
} from "../src/index";
import { loadExtractionFixture } from "./extraction-fixtures";

// SFT-69 (S-33): per-field extraction confidence.
const gold = () => loadExtractionFixture("en-gold-card") as Record<string, unknown>;
const allHigh = Object.fromEntries(
  [...EXTRACTED_SCALAR_FIELDS, "rewardTiers"].map((key) => [key, "high"]),
) as ReportedConfidence;

/** The page text the gold card was read from: every figure is on it. */
const goldPage = `Example Gold Cashback Card
Annual fee | SAR 350
Issuance fee | Free (SAR 0)
Supplementary card | SAR 100
Foreign currency transactions | 2.75%
Cash advance | SAR 75
Late payment | SAR 100
Minimum salary SAR 8,000
Dining cashback 1.5% up to SAR 200 a month; 0.5% on everything else.`;

const valid = (response: Record<string, unknown>) => {
  const result = validateExtraction(response);
  if (!result.ok) throw new Error(result.errors.join("; "));
  return result;
};

describe("the model is asked for a rating of every field", () => {
  it("adds a required, strict confidence object beside the card", () => {
    const schema = extractionJsonSchema() as {
      required: string[];
      properties: Record<string, { required?: string[]; additionalProperties?: boolean }>;
    };
    expect(schema.required).toContain("confidence");
    const confidence = schema.properties.confidence ?? {};
    expect(confidence.additionalProperties).toBe(false);
    expect(confidence.required?.sort()).toEqual([...EXTRACTED_SCALAR_FIELDS, "rewardTiers"].sort());
  });

  it("sends no tier limit to the model, but still refuses more than 30 tiers", () => {
    const schema = extractionJsonSchema() as { properties: { rewardTiers: object } };
    // Gemini refuses any array length limit as "too many states for serving".
    expect(schema.properties.rewardTiers).not.toHaveProperty("maxItems");
    const tiers = (gold().rewardTiers as unknown[]).slice(0, 1);
    const tooMany = { ...gold(), rewardTiers: Array.from({ length: 31 }, () => tiers[0]) };
    expect(validateExtraction(tooMany).ok).toBe(false);
  });

  it("lifts the ratings out, so the card itself stays strict", () => {
    const result = valid({ ...gold(), confidence: { ...allHigh, "fees.annualFee": "low" } });
    expect(result.reportedConfidence?.["fees.annualFee"]).toBe("low");
    expect(result.draft).not.toHaveProperty("confidence");
    // An unknown key in the card is still refused.
    expect(validateExtraction({ ...gold(), confidence: allHigh, extra: 1 }).ok).toBe(false);
  });

  it("never fails a draft over its ratings: missing or malformed ratings are just absent", () => {
    expect(valid(gold()).reportedConfidence).toEqual({});
    const odd = valid({
      ...gold(),
      confidence: { name: "certain", eligibility: "low", x: "high" },
    });
    expect(odd.reportedConfidence).toEqual({ eligibility: "low" });
    expect(valid({ ...gold(), confidence: "high" }).reportedConfidence).toEqual({});
  });
});

describe("grounding: digits are compared, not their spelling", () => {
  it("reads Arabic-Indic digits, the Arabic decimal point and thousands separators", () => {
    const text = normaliseDigits(
      "الرسوم السنوية ٣٥٠ ريال، الحد الأدنى للراتب ٨٬٠٠٠، الرسوم ٢٫٧٥٪ و 1,000,000",
    );
    for (const value of [350, 8000, 2.75, 1_000_000]) expect(numberInText(value, text)).toBe(true);
  });

  it("matches whole numbers only", () => {
    const text = normaliseDigits("SAR 350.00, 2.75%, 1500");
    expect(numberInText(350, text)).toBe(true);
    expect(numberInText(2.75, text)).toBe(true);
    expect(numberInText(50, text)).toBe(false); // not inside 350 or 1500
    expect(numberInText(2.7, text)).toBe(false); // not a prefix of 2.75
    expect(numberInText(1.5, text)).toBe(false);
  });
});

describe("assessConfidence", () => {
  const draft = () => valid(gold()).draft;

  it("is high where the model is sure and the page states the figure", () => {
    const c = assessConfidence(draft(), allHigh, goldPage);
    expect(c["fees.annualFee"]).toEqual({ level: "high", reasons: [] });
    expect(c["rewardTiers.0"]).toEqual({ level: "high", reasons: [] });
    // Every review key carries a value.
    expect(Object.keys(c).sort()).toEqual([...reviewKeys(draft())].sort());
  });

  it("marks a figure that is not on the page low, however sure the model is", () => {
    const changed: ExtractedCard = { ...draft(), fees: { ...draft().fees, annualFee: 450 } };
    expect(assessConfidence(changed, allHigh, goldPage)["fees.annualFee"]).toEqual({
      level: "low",
      reasons: ["notInPage"],
    });
  });

  it("marks a reward tier whose rate or cap is not on the page low", () => {
    const tiers = draft().rewardTiers.map((t, i) => (i === 1 ? { ...t, rate: 0.75 } : t));
    const c = assessConfidence({ ...draft(), rewardTiers: tiers }, allHigh, goldPage);
    expect(c["rewardTiers.0"]?.level).toBe("high");
    expect(c["rewardTiers.1"]).toEqual({ level: "low", reasons: ["notInPage"] });
  });

  it("keeps the model's rating, with its reason, where grounding has nothing to check", () => {
    const c = assessConfidence(draft(), { ...allHigh, eligibility: "medium" }, goldPage);
    expect(c.eligibility).toEqual({ level: "medium", reasons: ["modelUnsure"] });
    // A field the page does not state (null) is not "missing from the page".
    const none = assessConfidence(
      { ...draft(), fees: { ...draft().fees, cashAdvanceFee: null } },
      allHigh,
      goldPage,
    );
    expect(none["fees.cashAdvanceFee"]?.level).toBe("high");
  });

  it("treats an unrated field as medium, never high", () => {
    expect(assessConfidence(draft(), {}, goldPage).network).toEqual({
      level: "medium",
      reasons: ["notRated"],
    });
  });

  it("caps a card name that is not on the page at medium", () => {
    const c = assessConfidence({ ...draft(), name: "Example Platinum Card" }, allHigh, goldPage);
    expect(c.name).toEqual({ level: "medium", reasons: ["nameNotInPage"] });
  });
});

describe("the review order", () => {
  it("puts low first, then medium, then high, keeping the usual order within a level", () => {
    const keys = ["name", "network", "fees.annualFee", "eligibility", "rewardTiers.0"] as const;
    const ordered = orderByConfidence(keys, {
      name: { level: "high", reasons: [] },
      network: { level: "medium", reasons: ["notRated"] },
      "fees.annualFee": { level: "low", reasons: ["notInPage"] },
      eligibility: { level: "medium", reasons: ["modelUnsure"] },
      "rewardTiers.0": { level: "low", reasons: ["notInPage"] },
    });
    expect(ordered).toEqual(["fees.annualFee", "rewardTiers.0", "network", "eligibility", "name"]);
  });

  it("leaves a draft from before S-33 in the usual order", () => {
    expect(orderByConfidence(["name", "network"], undefined)).toEqual(["name", "network"]);
  });
});

describe("stored with the request, and never a decision", () => {
  const payload = (response: unknown) =>
    pendingPayload({
      extractor: "test",
      language: "en",
      extractedAt: new Date("2026-12-05T00:00:00Z"),
      raw: JSON.stringify(response),
      validation: validateExtraction(response),
      pageText: goldPage,
    });

  it("stores a confidence for every field of a valid draft, none for a failed one", () => {
    const stored = payload({ ...gold(), confidence: allHigh });
    expect(stored.draft).not.toBeNull();
    expect(Object.keys(stored.confidence ?? {}).sort()).toEqual(
      [...reviewKeys(stored.draft ?? { rewardTiers: [] })].sort(),
    );
    expect(payload({ ...gold(), rewardType: "gold" }).confidence).toBeUndefined();
  });

  it("leaves every field undecided, even when every field is high", () => {
    const stored = payload({ ...gold(), confidence: allHigh });
    expect(stored.draft).not.toBeNull();
    expect(Object.values(stored.confidence ?? {}).every((c) => c.level === "high")).toBe(true);
    expect(undecidedKeys(stored.draft ?? { rewardTiers: [] }, {})).toEqual(
      reviewKeys(stored.draft ?? { rewardTiers: [] }),
    );
    expect(stored.review).toBeUndefined();
  });
});
