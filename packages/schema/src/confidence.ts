/**
 * Per-field extraction confidence (SFT-69 S-33): which fields of a draft the administrator should
 * check first. Two signals, combined to the lower of the two:
 *
 * 1. The model's own rating (`reportedConfidence`, asked for in the response schema).
 * 2. A grounding check against the page text the model read: a figure the draft states must
 *    appear in that text, and so must the card's name. A model can be confidently wrong; a fee
 *    that is nowhere on the page is never "high".
 *
 * Confidence only orders and marks the review. It never approves, accepts or skips a field:
 * every field still needs the administrator's decision (`undecidedKeys`).
 */
import {
  CONFIDENCE_LEVELS,
  EXTRACTED_SCALAR_FIELDS,
  draftField,
  type ConfidenceLevel,
  type ExtractedCard,
  type ExtractedScalarField,
  type ReportedConfidence,
} from "./extraction.js";

/** Why a field has the level it has, for the review screen. */
export type ConfidenceReason =
  /** The model rated it below high. */
  | "modelUnsure"
  /** The model gave no rating for it. */
  | "notRated"
  /** A stated figure that does not appear in the page text. */
  | "notInPage"
  /** The card name does not appear in the page text. */
  | "nameNotInPage";

/** A type, not an interface, so a stored payload stays assignable to Prisma's JSON type. */
export type FieldConfidence = {
  level: ConfidenceLevel;
  reasons: ConfidenceReason[];
};

/** A review key: a scalar field or one reward tier. */
export type ConfidenceTarget = ExtractedScalarField | `rewardTiers.${number}`;

export type DraftConfidence = Partial<Record<ConfidenceTarget, FieldConfidence>>;

const FIGURES = new Set<ExtractedScalarField>(
  EXTRACTED_SCALAR_FIELDS.filter((f) => f === "minMonthlyIncome" || f.startsWith("fees.")),
);

const rank = (level: ConfidenceLevel) => CONFIDENCE_LEVELS.indexOf(level);
const lower = (a: ConfidenceLevel, b: ConfidenceLevel) => (rank(a) <= rank(b) ? a : b);

/**
 * The page text with digits made comparable: Arabic-Indic and Persian digits as 0-9, the Arabic
 * decimal separator as ".", and thousands separators between digits removed ("1,000" → "1000").
 */
export function normaliseDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/(\d)٫(\d)/g, "$1.$2")
    .replace(/(\d)[,٬](?=\d{3}(?!\d))/g, "$1");
}

/** Whether a number is written in the text: 500 matches "500", "500.00" and "SAR 500". */
export function numberInText(value: number, normalisedText: string): boolean {
  const [whole, fraction = ""] = String(value).split(".");
  const decimals = fraction ? `\\.${fraction}0*` : "(?:\\.0+)?";
  return new RegExp(`(?<![\\d.])${whole}${decimals}(?![\\d]|\\.\\d)`).test(normalisedText);
}

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Each review key's confidence for a valid draft. Every key gets a value: a key the model did not
 * rate is "medium" (unknown), never "high".
 */
export function assessConfidence(
  draft: ExtractedCard,
  reported: ReportedConfidence,
  pageText: string,
): DraftConfidence {
  const digits = normaliseDigits(pageText);
  const text = squash(pageText);
  const fromModel = (key: ExtractedScalarField | "rewardTiers"): FieldConfidence => {
    const level = reported[key];
    if (!level) return { level: "medium", reasons: ["notRated"] };
    return { level, reasons: level === "high" ? [] : ["modelUnsure"] };
  };
  const cap = (c: FieldConfidence, level: ConfidenceLevel, reason: ConfidenceReason) => ({
    level: lower(c.level, level),
    reasons: [...c.reasons, reason],
  });

  const result: DraftConfidence = {};
  for (const key of EXTRACTED_SCALAR_FIELDS) {
    let c = fromModel(key);
    const value = draftField(draft, key);
    if (FIGURES.has(key) && typeof value === "number" && !numberInText(value, digits))
      c = cap(c, "low", "notInPage");
    if (key === "name" && typeof value === "string" && !text.includes(squash(value)))
      c = cap(c, "medium", "nameNotInPage");
    result[key] = c;
  }
  draft.rewardTiers.forEach((tier, i) => {
    let c = fromModel("rewardTiers");
    const figures = [tier.rate, tier.cap, tier.minSpend].filter((v): v is number => v !== null);
    if (figures.some((v) => !numberInText(v, digits))) c = cap(c, "low", "notInPage");
    result[`rewardTiers.${i}`] = c;
  });
  return result;
}

/**
 * The review order (S-33): low confidence first, then medium, then high; keys with no confidence
 * (drafts extracted before S-33) last. Within a level the screen's usual order is kept.
 */
export function orderByConfidence<K extends ConfidenceTarget>(
  keys: readonly K[],
  confidence: DraftConfidence | undefined,
): K[] {
  if (!confidence) return [...keys];
  const position = (key: K) => {
    const level = confidence[key]?.level;
    return level ? rank(level) : CONFIDENCE_LEVELS.length;
  };
  return keys
    .map((key, index) => ({ key, index }))
    .sort((a, b) => position(a.key) - position(b.key) || a.index - b.index)
    .map(({ key }) => key);
}
