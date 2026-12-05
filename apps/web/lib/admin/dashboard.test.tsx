import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminDashboardPage from "@/app/[locale]/admin/(area)/page";
import CrawlRunsPage from "@/app/[locale]/admin/(area)/crawl-runs/page";

// SFT-68: the admin dashboard of what needs attention.
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  loadAdminDashboard: vi.fn(),
  countCrawlRuns: vi.fn(),
  listCrawlRuns: vi.fn(),
  DASHBOARD_CYCLE_DAYS: 7,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/server", () => ({ auth: mocks.auth }));
vi.mock("@sift/db", () => mocks);
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));

const quiet = {
  publishedCards: 12,
  newCardRequests: 3,
  flaggedChanges: 2,
  failedRuns: 0,
  recentFailedRuns: [],
  since: new Date("2026-11-28T12:00:00Z"),
};
const failed = (id: string, status: "failed" | "aborted_guard") => ({
  id,
  status,
  startedAt: new Date("2026-12-04T09:00:00Z"),
  errorCount: 4,
  bank: { nameAr: "بنك الاختبار", nameEn: "Test Bank" },
});

const render = async (locale: "ar" | "en") =>
  renderToStaticMarkup(await AdminDashboardPage({ params: Promise.resolve({ locale }) }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "admin", role: "admin" } });
});

describe("admin dashboard", () => {
  for (const locale of ["ar", "en"] as const) {
    it(`shows the four counts, each linking to its filtered list, in ${locale}`, async () => {
      mocks.loadAdminDashboard.mockResolvedValue(quiet);
      const html = await render(locale);
      const tile = (key: string, href: string, count: string) => {
        const start = html.indexOf(`href="/${locale}/admin/${href}"`);
        expect(start, href).toBeGreaterThan(-1);
        expect(html.slice(start)).toMatch(
          new RegExp(`^[^>]*>(?:(?!</a>).)*data-testid="count-${key}">${count}<`),
        );
      };
      tile("published", "cards?status=published", "12");
      tile("new", "requests?group=new", "3");
      tile("changes", "requests?group=changes", "2");
      tile("failed", "crawl-runs?status=failed", "0");
      expect(html).not.toContain('role="alert"');
    });
  }

  it("puts failed runs from the last cycle first, as an alert", async () => {
    mocks.loadAdminDashboard.mockResolvedValue({
      ...quiet,
      failedRuns: 6,
      recentFailedRuns: [
        failed("run-a", "failed"),
        failed("run-b", "aborted_guard"),
        failed("run-c", "failed"),
        failed("run-d", "failed"),
        failed("run-e", "failed"),
      ],
    });
    const html = await render("en");
    const alert = html.indexOf('role="alert"');
    expect(alert).toBeGreaterThan(-1);
    expect(alert).toBeLessThan(html.indexOf('data-testid="count-published"'));
    expect(html).toContain("Crawl runs failed in the last 7 days");
    expect(html).toContain('href="/en/admin/crawl-runs/run-a"');
    expect(html).toContain("Aborted by guard");
    expect(html).toContain("Showing the newest 5 of 6.");
    expect(html).toContain('data-testid="count-failed">6<');
  });
});

describe("the failed-run list behind the count", () => {
  it("lists only failed and suspect runs, and keeps the filter across pages", async () => {
    mocks.countCrawlRuns.mockResolvedValue(45);
    mocks.listCrawlRuns.mockResolvedValue([]);
    const html = renderToStaticMarkup(
      await CrawlRunsPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ status: "failed", page: "2" }),
      }),
    );
    expect(mocks.countCrawlRuns).toHaveBeenCalledWith(undefined, { failedOnly: true });
    expect(mocks.listCrawlRuns).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 20, limit: 20 }),
      undefined,
      { failedOnly: true },
    );
    expect(html).toContain("Showing only: failed and suspect runs");
    expect(html).toContain('href="/en/admin/crawl-runs?status=failed"');
    expect(html).toContain('href="/en/admin/crawl-runs?status=failed&amp;page=3"');
  });
});
