import { z } from "zod";
import {
  CAP_PERIODS,
  CARD_NETWORKS,
  CARD_REWARD_TYPES,
  FEE_FIELDS,
  RATE_UNITS,
  SPENDING_CATEGORIES,
  type CardFormInput,
} from "./card-form.js";

/**
 * The extraction contract (SFT-56 S-44, SFT-57 S-45). Defined ONCE, here:
 *
 * - `extractionJsonSchema()` turns it into the JSON Schema the model is prompted with and must
 *   answer in (structured output), so the prompt and the validator can never drift apart;
 * - `validateExtraction()` checks every model response against the same schema.
 *
 * One draft describes ONE card page in ONE language. An Arabic page fills the Arabic text and
 * is never translated into English (and vice versa): `language` says which. The administrator
 * fills in the other language during review (S-30).
 *
 * A value the page does not state is `null`. It is never guessed, never 0. A rate the model
 * cannot give as a number fails validation; it is never coerced (S-45).
 */

export const EXTRACTION_LANGUAGES = ["ar", "en"] as const;
export type ExtractionLanguage = (typeof EXTRACTION_LANGUAGES)[number];

const MAX_AMOUNT = 1_000_000_000;

/** A published figure: a finite, non-negative number, or null when the page does not state it. */
const figure = z.number().finite().min(0).max(MAX_AMOUNT).nullable();
/** Prose exactly as the page words it, in the page's language. */
const prose = z.string().max(4000).nullable();

export const extractedTierSchema = z
  .object({
    rewardType: z.enum(CARD_REWARD_TYPES),
    spendingCategory: z.enum(SPENDING_CATEGORIES),
    /** Must be a positive number: "up to 5%" is 5, "1.5x points" is 1.5. Never a string. */
    rate: z.number().finite().gt(0).max(1_000_000),
    rateUnit: z.enum(RATE_UNITS),
    cap: figure,
    capPeriod: z.enum(CAP_PERIODS).nullable(),
    minSpend: figure,
    /** What unlocks this tier, in the page's language; null when the page states none. */
    condition: prose,
  })
  .strict();

const feesSchema = z
  .object({
    annualFee: figure,
    issuanceFee: figure,
    supplementaryCardFee: figure,
    /** Percent of the transaction, e.g. 2.75. */
    fxMarkupPct: figure,
    cashAdvanceFee: figure,
    latePaymentFee: figure,
  })
  .strict();

export const extractedCardSchema = z
  .object({
    /** The language of the page, and therefore of every prose field below. */
    language: z.enum(EXTRACTION_LANGUAGES),
    /** False when the page turned out not to describe a single credit card. */
    isCardPage: z.boolean(),
    name: z.string().min(1).max(200).nullable(),
    bankName: z.string().max(200).nullable(),
    network: z.enum(CARD_NETWORKS).nullable(),
    /** The card's headline reward type. */
    rewardType: z.enum(CARD_REWARD_TYPES).nullable(),
    /** Only what the bank states. Null when the page does not say. */
    shariaCompliant: z.boolean().nullable(),
    /** SAR per month. */
    minMonthlyIncome: figure,
    fees: feesSchema,
    /** The seventh fee field: when the annual fee is waived, as prose. */
    feeWaiverCondition: prose,
    rewardTiers: z.array(extractedTierSchema).max(30),
    eligibility: prose,
    benefitsDescription: prose,
    rewardConditions: prose,
  })
  .strict()
  .superRefine((card, ctx) => {
    card.rewardTiers.forEach((tier, i) => {
      if (tier.capPeriod !== null && tier.cap === null) {
        ctx.addIssue({
          code: "custom",
          path: ["rewardTiers", i, "capPeriod"],
          message: "A cap period needs a cap",
        });
      }
    });
  });

export type ExtractedCard = z.output<typeof extractedCardSchema>;
export type ExtractedTier = z.output<typeof extractedTierSchema>;

/**
 * The JSON Schema sent to the model as its required response format: the card, plus the model's
 * own confidence in each field (SFT-69 S-33). The confidence sits beside the card, not in it:
 * `validateExtraction` lifts it out before the strict card check, so nothing downstream (diffs,
 * approval, the card form) ever sees it, and a provider that leaves it out still validates.
 */
export function extractionJsonSchema(): Record<string, unknown> {
  const card = z.toJSONSchema(extractedCardSchema, {
    target: "draft-2020-12",
    unrepresentable: "any",
  }) as { properties: Record<string, unknown>; required: string[] };
  const { $schema: _ignored, ...confidence } = z.toJSONSchema(reportedConfidenceSchema, {
    target: "draft-2020-12",
  }) as Record<string, unknown>;
  // The tier limit stays in the Zod check, not in what the model is sent: Gemini's structured
  // output expands every allowed array length into decoding states and refuses the schema
  // ("too many states for serving") with any limit. A longer answer still fails validation.
  const { maxItems: _limit, ...rewardTiers } = card.properties.rewardTiers as Record<
    string,
    unknown
  >;
  return {
    ...card,
    properties: { ...card.properties, rewardTiers, confidence },
    required: [...card.required, "confidence"],
  };
}

/**
 * Fields a card needs before it can be published. When the page did not state one of them the
 * draft is still stored, but flagged for manual completion with these names (S-45).
 */
export const REQUIRED_FOR_PUBLICATION = ["name", "rewardType", "fees.annualFee"] as const;

/** Every field the review screen shows, as a dotted path into `ExtractedCard`. */
export const EXTRACTED_SCALAR_FIELDS = [
  "name",
  "bankName",
  "network",
  "rewardType",
  "shariaCompliant",
  "minMonthlyIncome",
  ...FEE_FIELDS.map((field) => `fees.${field}` as const),
  "feeWaiverCondition",
  "eligibility",
  "benefitsDescription",
  "rewardConditions",
] as const;
export type ExtractedScalarField = (typeof EXTRACTED_SCALAR_FIELDS)[number];

/** Read one dotted field from a draft. */
export function draftField(draft: ExtractedCard, field: ExtractedScalarField): unknown {
  if (field.startsWith("fees.")) {
    return draft.fees[field.slice(5) as keyof ExtractedCard["fees"]];
  }
  return draft[field as Exclude<ExtractedScalarField, `fees.${string}`>];
}

// ─── Confidence (SFT-69 S-33) ───────────────────────────────────────────────

export const CONFIDENCE_LEVELS = ["low", "medium", "high"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

/** What the model rates: every scalar field, and its reward tiers as a whole. */
export type ConfidenceKey = ExtractedScalarField | "rewardTiers";

/**
 * The model's rating of each field: how sure it is that the value (or the null) is what the page
 * states. Advisory only. It orders the administrator's review and never approves anything.
 */
export const reportedConfidenceSchema = z
  .object(
    Object.fromEntries(
      [...EXTRACTED_SCALAR_FIELDS, "rewardTiers"].map((key) => [key, z.enum(CONFIDENCE_LEVELS)]),
    ) as Record<ConfidenceKey, z.ZodEnum<{ low: "low"; medium: "medium"; high: "high" }>>,
  )
  .strict();

export type ReportedConfidence = Partial<Record<ConfidenceKey, ConfidenceLevel>>;

/**
 * Read the model's ratings leniently: a rating that is missing or not one of the three levels is
 * simply absent. A bad rating never fails an otherwise valid draft.
 */
export function readReportedConfidence(value: unknown): ReportedConfidence {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const ratings: ReportedConfidence = {};
  for (const key of [...EXTRACTED_SCALAR_FIELDS, "rewardTiers"] as ConfidenceKey[]) {
    const level = (value as Record<string, unknown>)[key];
    if ((CONFIDENCE_LEVELS as readonly unknown[]).includes(level))
      ratings[key] = level as ConfidenceLevel;
  }
  return ratings;
}

export type ExtractionValidation =
  | {
      ok: true;
      draft: ExtractedCard;
      /** REQUIRED_FOR_PUBLICATION fields the page did not state: complete by hand. */
      missingFields: string[];
      /** The model's own rating of each field (S-33); empty when it gave none. */
      reportedConfidence?: ReportedConfidence;
    }
  | {
      ok: false;
      /** One line per problem, "path: message", for the administrator and the logs. */
      errors: string[];
    };

/**
 * Validate one model response (S-45). Accepts the raw text or already-parsed JSON. Anything that
 * is not exactly the schema fails: nothing is repaired, coerced or guessed. The caller keeps the
 * raw response either way, so a failure can be diagnosed.
 */
export function validateExtraction(raw: unknown): ExtractionValidation {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(stripCodeFence(raw));
    } catch (error) {
      return { ok: false, errors: [`(root): not valid JSON (${(error as Error).message})`] };
    }
  }
  // The confidence ratings sit beside the card (S-33): lift them out before the strict check.
  let reportedConfidence: ReportedConfidence = {};
  if (value && typeof value === "object" && !Array.isArray(value) && "confidence" in value) {
    const { confidence, ...card } = value as Record<string, unknown>;
    reportedConfidence = readReportedConfidence(confidence);
    value = card;
  }
  const result = extractedCardSchema.safeParse(value);
  if (!result.success) {
    return {
      ok: false,
      errors: result.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      ),
    };
  }
  const draft = result.data;
  if (!draft.isCardPage) return { ok: false, errors: ["(root): the page is not a card page"] };
  const missingFields = REQUIRED_FOR_PUBLICATION.filter(
    (field) => draftField(draft, field) === null,
  );
  return { ok: true, draft, missingFields: [...missingFields], reportedConfidence };
}

/** Some models wrap JSON in a ```json fence even when asked not to. That is not a repair. */
function stripCodeFence(text: string): string {
  const fenced = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/i.exec(text);
  return fenced?.[1] ?? text;
}

/**
 * A draft as the admin card form's input (S-30 review, S-32 fallback). The page's language is
 * filled; the other language is left empty for the administrator. Unknown figures stay "".
 */
export function draftToCardFormInput(
  draft: Partial<ExtractedCard> & { language: ExtractionLanguage },
  context: { bankId: string; sourceUrl: string },
): CardFormInput {
  const text = (lang: ExtractionLanguage) =>
    lang === draft.language
      ? {
          name: draft.name ?? "",
          benefitsDescription: draft.benefitsDescription ?? "",
          rewardConditions: draft.rewardConditions ?? "",
          eligibility: draft.eligibility ?? "",
          feeWaiverCondition: draft.feeWaiverCondition ?? "",
        }
      : {
          name: "",
          benefitsDescription: "",
          rewardConditions: "",
          eligibility: "",
          feeWaiverCondition: "",
        };
  const amount = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : String(value);
  const fees = draft.fees;
  return {
    bankId: context.bankId,
    sourceUrl: context.sourceUrl,
    rewardType: draft.rewardType ?? "cashback",
    network: draft.network ?? "",
    shariaCompliant:
      draft.shariaCompliant === true ? "yes" : draft.shariaCompliant === false ? "no" : "unknown",
    minMonthlyIncome: amount(draft.minMonthlyIncome),
    fees: {
      annualFee: amount(fees?.annualFee),
      issuanceFee: amount(fees?.issuanceFee),
      supplementaryCardFee: amount(fees?.supplementaryCardFee),
      fxMarkupPct: amount(fees?.fxMarkupPct),
      cashAdvanceFee: amount(fees?.cashAdvanceFee),
      latePaymentFee: amount(fees?.latePaymentFee),
    },
    text: { ar: text("ar"), en: text("en") },
    tiers: (draft.rewardTiers ?? []).map((tier) => ({
      rewardType: tier.rewardType,
      spendingCategory: tier.spendingCategory,
      rate: String(tier.rate),
      rateUnit: tier.rateUnit,
      cap: amount(tier.cap),
      capPeriod: tier.capPeriod ?? "",
      minSpend: amount(tier.minSpend),
      condition: {
        ar: draft.language === "ar" ? (tier.condition ?? "") : "",
        en: draft.language === "en" ? (tier.condition ?? "") : "",
      },
    })),
  };
}
