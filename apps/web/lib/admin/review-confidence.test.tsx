import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXTRACTED_SCALAR_FIELDS,
  pendingPayload,
  validateExtraction,
  type PendingPayload,
} from "@sift/schema";
import ReviewRequestPage from "@/app/[locale]/admin/(area)/requests/[requestId]/page";

// SFT-69 (S-33): the review screen shows the shakiest fields first and marks them.
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findPendingRequest: vi.fn(),
  findWithdrawalRequest: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ auth: mocks.auth }));
vi.mock("@/lib/admin/requests", () => ({
  findPendingRequest: mocks.findPendingRequest,
  findWithdrawalRequest: mocks.findWithdrawalRequest,
}));
vi.mock("@/app/[locale]/admin/(area)/requests/actions", () => ({
  rejectRequestAction: async () => {},
  saveReviewAction: async () => {},
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));

const card = {
  language: "en",
  isCardPage: true,
  name: "Example Gold Card",
  bankName: "Example Bank",
  network: "visa",
  rewardType: "cashback",
  shariaCompliant: null,
  minMonthlyIncome: 8000,
  fees: {
    annualFee: 450, // the page says 350: not in the page text
    issuanceFee: 0,
    supplementaryCardFee: null,
    fxMarkupPct: 2.75,
    cashAdvanceFee: null,
    latePaymentFee: 100,
  },
  feeWaiverCondition: null,
  rewardTiers: [
    {
      rewardType: "cashback",
      spendingCategory: "general",
      rate: 0.5,
      rateUnit: "percent",
      cap: null,
      capPeriod: null,
      minSpend: null,
      condition: null,
    },
  ],
  eligibility: "Residents aged 21 and over.",
  benefitsDescription: null,
  rewardConditions: null,
};
const pageText =
  "Example Gold Card\nAnnual fee SAR 350\nIssuance free (0)\nFX 2.75%\nLate payment SAR 100\nMinimum salary 8,000\n0.5% cashback";

function request(payload: PendingPayload) {
  return {
    id: "req-1",
    kind: "new_card",
    status: "pending",
    createdAt: new Date("2026-12-05T10:00:00Z"),
    payload,
    validationErrors: [],
    reviewedAt: null,
    reviewNote: null,
    cardId: null,
    bankId: "bank-1",
    bank: { nameAr: "بنك", nameEn: "Example Bank" },
    source: { id: "src-1", url: "https://bank.example/cards/gold", fetchedAt: new Date() },
    crawlRun: null,
  };
}

const payload = (confidence: Record<string, string> | null) => {
  const response = confidence ? { ...card, confidence } : card;
  return pendingPayload({
    extractor: "test",
    language: "en",
    extractedAt: new Date("2026-12-05T10:00:00Z"),
    raw: JSON.stringify(response),
    validation: validateExtraction(response),
    pageText,
  });
};

const render = async () =>
  renderToStaticMarkup(
    await ReviewRequestPage({
      params: Promise.resolve({ locale: "en", requestId: "req-1" }),
      searchParams: Promise.resolve({}),
    }),
  );

/** The review keys in the order the form lists them. */
const order = (html: string) =>
  [...html.matchAll(/name="decision:([^"]+)" value="accept"/g)].map((m) => m[1]);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "admin", role: "admin" } });
});

describe("review order by confidence", () => {
  it("lists low-confidence fields first and marks them, with the reason", async () => {
    const ratings = Object.fromEntries(
      [...EXTRACTED_SCALAR_FIELDS, "rewardTiers"].map((key) => [key, "high"]),
    );
    mocks.findPendingRequest.mockResolvedValue(
      request(payload({ ...ratings, eligibility: "low", network: "medium" })),
    );
    const html = await render();
    const keys = order(html);
    // Low: the fee not on the page, and eligibility the model rated low (form order kept).
    expect(keys.slice(0, 2)).toEqual(["fees.annualFee", "eligibility"]);
    expect(keys[2]).toBe("network");
    // Every field is still there, the tier included.
    expect(keys).toHaveLength(EXTRACTED_SCALAR_FIELDS.length + 1);
    expect(keys).toContain("rewardTiers.0");
    expect(html).toContain("Low confidence · this figure is not in the page text");
    expect(html).toContain("Low confidence · the model was unsure");
    expect(html).toContain("2 low-confidence fields are listed first.");
  });

  it("decides nothing: no field is pre-selected, however confident", async () => {
    const ratings = Object.fromEntries(
      [...EXTRACTED_SCALAR_FIELDS, "rewardTiers"].map((key) => [key, "high"]),
    );
    mocks.findPendingRequest.mockResolvedValue(request(payload(ratings)));
    const html = await render();
    expect(html).not.toMatch(/name="decision:[^"]+"[^>]*checked/);
    expect(html).toContain(`0 of ${EXTRACTED_SCALAR_FIELDS.length + 1} fields decided`);
  });

  it("keeps the usual order for a draft extracted before S-33", async () => {
    const old = payload(null);
    delete old.confidence;
    mocks.findPendingRequest.mockResolvedValue(request(old));
    const html = await render();
    expect(order(html)).toEqual([...EXTRACTED_SCALAR_FIELDS, "rewardTiers.0"]);
    expect(html).not.toContain("data-confidence");
  });
});
