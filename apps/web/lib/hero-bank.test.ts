import { beforeEach, describe, expect, it, vi } from "vitest";

const loadCataloguePage = vi.fn();
vi.mock("@/lib/catalogue-page", () => ({ loadCataloguePage }));

const { loadHeroBankCard } = await import("@/lib/hero-bank");

const item = (over: Record<string, unknown>) => ({
  annualFee: 500,
  rewardRate: { kind: "single" },
  registeredSiteUrls: ["https://www.alrajhibank.com.sa/en/Personal/Cards"],
  ...over,
});
const page = (items: unknown[]) => ({ catalogue: { items } });

describe("loadHeroBankCard", () => {
  beforeEach(() => loadCataloguePage.mockReset());

  it("never looks anything up in Arabic", async () => {
    expect(await loadHeroBankCard("ar")).toBeNull();
    expect(loadCataloguePage).not.toHaveBeenCalled();
  });

  it("searches for Al Rajhi in English and returns its first complete card", async () => {
    const card = item({ name: "Signature Cashback Plus" });
    loadCataloguePage.mockResolvedValue(
      page([
        item({ annualFee: null }),
        item({ registeredSiteUrls: ["https://www.sab.com/"] }),
        card,
      ]),
    );
    expect(await loadHeroBankCard("en")).toBe(card);
    expect(loadCataloguePage.mock.calls[0]?.[1]).toMatchObject({
      search: expect.stringMatching(/rajhi/i),
    });
  });

  it("returns null when no Al Rajhi card has a published fee and rate", async () => {
    loadCataloguePage.mockResolvedValue(page([item({ rewardRate: null })]));
    expect(await loadHeroBankCard("en")).toBeNull();
  });
});
