import Link from "next/link";
import { notFound } from "next/navigation";
import { DASHBOARD_CYCLE_DAYS, loadAdminDashboard } from "@sift/db";
import { textLink } from "@/components/auth/styles";
import { requireAdminPage } from "@/lib/admin/access";
import { formatDate, formatNumber } from "@/lib/format";
import { getMessages, isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const WHEN = {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
} as const;

/**
 * The admin dashboard (SFT-68 S-34): the landing page after an administrator signs in. Four
 * counts of what needs attention, each linking to the list it counts. Crawl runs that failed in
 * the last cycle are shown first, above the counts, so they are not missed.
 */
export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requireAdminPage(locale);
  const admin = getMessages(locale).admin;
  const copy = admin.overview;
  const data = await loadAdminDashboard();
  const days = formatNumber(DASHBOARD_CYCLE_DAYS, locale);
  const base = `/${locale}/admin`;
  const tiles = [
    {
      key: "published",
      label: copy.published,
      hint: copy.publishedHint,
      count: data.publishedCards,
      href: `${base}/cards?status=published`,
      alert: false,
    },
    {
      key: "new",
      label: copy.newRequests,
      hint: copy.newRequestsHint,
      count: data.newCardRequests,
      href: `${base}/requests?group=new`,
      alert: false,
    },
    {
      key: "changes",
      label: copy.changes,
      hint: copy.changesHint,
      count: data.flaggedChanges,
      href: `${base}/requests?group=changes`,
      alert: false,
    },
    {
      key: "failed",
      label: copy.failedRuns,
      hint: copy.failedRunsHint.replace("{days}", days),
      count: data.failedRuns,
      href: `${base}/crawl-runs?status=failed`,
      alert: data.failedRuns > 0,
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="admin-heading" className="flex flex-col gap-3">
        <p className="text-label font-medium text-platinum-deep">{admin.eyebrow}</p>
        <h1 id="admin-heading" className="text-title font-bold text-start">
          {admin.dashboardTitle}
        </h1>
        <p className="max-w-2xl text-start text-platinum-deep">{admin.dashboardDescription}</p>
      </section>

      {data.recentFailedRuns.length > 0 && (
        <section
          role="alert"
          aria-labelledby="failed-runs-heading"
          className="flex flex-col gap-3 rounded-md border-2 border-graphite bg-white p-5"
        >
          <h2 id="failed-runs-heading" className="text-start font-bold">
            {copy.failedAlert.replace("{days}", days)}
          </h2>
          <ul className="flex flex-col gap-2">
            {data.recentFailedRuns.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold">
                  <bdi>{locale === "ar" ? run.bank.nameAr : run.bank.nameEn}</bdi>
                </span>
                <span className="rounded-sm border border-line px-2 py-1 text-label">
                  {admin.crawlRuns.status[run.status]}
                </span>
                <time dateTime={run.startedAt.toISOString()} className="text-label">
                  {formatDate(run.startedAt, locale, WHEN)}
                </time>
                <span className="text-label text-platinum-deep">
                  {copy.errors.replace("{count}", formatNumber(run.errorCount, locale))}
                </span>
                <Link
                  className={textLink}
                  href={`${base}/crawl-runs/${encodeURIComponent(run.id)}`}
                >
                  {copy.inspect}
                </Link>
              </li>
            ))}
          </ul>
          {data.failedRuns > data.recentFailedRuns.length && (
            <p className="text-start text-label text-platinum-deep">
              {copy.failedAlertMore
                .replace("{shown}", formatNumber(data.recentFailedRuns.length, locale))
                .replace("{total}", formatNumber(data.failedRuns, locale))}
            </p>
          )}
          <Link className={textLink} href={`${base}/crawl-runs?status=failed`}>
            {copy.allFailed}
          </Link>
        </section>
      )}

      <section aria-labelledby="attention-heading" className="flex flex-col gap-3">
        <h2 id="attention-heading" className="text-start font-bold">
          {copy.heading}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((tile) => (
            <li key={tile.key}>
              <Link
                href={tile.href}
                className={`flex h-full flex-col gap-1 rounded-md bg-white p-5 hover:border-graphite ${
                  tile.alert ? "border-2 border-graphite" : "border border-line"
                }`}
              >
                <span className="text-start text-label font-semibold">{tile.label}</span>
                <span className="text-start text-title font-bold" data-testid={`count-${tile.key}`}>
                  {formatNumber(tile.count, locale)}
                </span>
                <span className="text-start text-label text-platinum-deep">{tile.hint}</span>
                <span className="mt-auto pt-2 text-start text-label underline underline-offset-4">
                  {copy.open}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
