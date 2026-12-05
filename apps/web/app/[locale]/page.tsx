import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocaleSwitch } from "@/components/LocaleSwitch";
import { CatalogueFiltersForm } from "@/components/CatalogueFilters";
import { CataloguePagination } from "@/components/CataloguePagination";
import { RewardRateValue } from "@/components/RewardRateValue";
import { CardProvenance } from "@/components/CardProvenance";
import { CardActions } from "@/components/CardActions";
import { CompareTray } from "@/components/CompareTray";
import { Riyal } from "@/components/Riyal";
import { BankLogo } from "@/components/BankLogo";
import { HomeHero, type HeroCard } from "@/components/HomeHero";
import { formatDate } from "@/lib/format";
import { cardHref } from "@/lib/catalogue";
import { findFilterRecoveries, loadCataloguePage } from "@/lib/catalogue-page";
import {
  catalogueHref,
  hasActiveFilters,
  parseFilters,
  withoutFilter,
  type SearchParams,
} from "@/lib/filters";
import { getTranslator, isLocale } from "@/lib/i18n";
import { parsePage } from "@/lib/pagination";
import { clearFiltersHref, parseSort } from "@/lib/sort";
import { currentPath } from "@/lib/compare";
import { loadSelectionState } from "@/lib/selection-state";

// Read the published cards from the database on every request, so a change an administrator
// publishes or archives shows up at once (the admin actions do not revalidate a cache), and
// builds never need a database. Every request is a few indexed queries for one page (SFT-47).
export const dynamic = "force-dynamic";

/**
 * Home page: the public card catalogue (SFT-18). Anyone can browse it; nothing here asks the
 * visitor to sign in. Only published cards are read (the query forces `status = published`), then
 * narrowed by the search and filters in the query string (SFT-28 reward type, SFT-29 annual fee,
 * SFT-30 minimum income, SFT-31 Sharia-compliant), ordered by the visitor's sort (SFT-33) and cut
 * into pages (`?page=`, lib/pagination.ts). Each card shows its name, bank, headline reward type,
 * annual fee and reward rate.
 *
 * All of that happens in the database (lib/catalogue-page.ts, SFT-47): only the requested page of
 * cards is read, however many cards the catalogue holds. The filter form has no `page` field, so
 * applying a filter or a sort always starts at page 1.
 *
 * Each card can be added to the comparison (SFT-35); the tray
 * above the list shows the current comparison selection.
 */
export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getTranslator(locale);
  const query = await searchParams;
  const filters = parseFilters(query);
  const sort = parseSort(query);
  const requestedPage = parsePage(query);
  const filtered = hasActiveFilters(filters);
  const [{ catalogue, unknownFeeCount, unknownIncomeCount, unknownShariaCount }, selection] =
    await Promise.all([
      loadCataloguePage(locale, filters, sort, requestedPage),
      loadSelectionState(locale),
    ]);
  // Nothing matched: find which filter to name and offer to remove (SFT-24).
  const recoveries =
    filtered && catalogue.total === 0 ? await findFilterRecoveries(locale, filters) : [];
  const returnTo = currentPath(`/${locale}`, query);
  const cards = catalogue.items;
  // The hero walks through one real card: the first on this page with a published fee and rate.
  const featured = cards.find((c) => c.annualFee !== null && c.rewardRate !== null) ?? null;
  const heroCard: HeroCard | null = featured && {
    name: featured.name,
    bankName: featured.bankName,
    siteUrls: featured.registeredSiteUrls,
    rewardType: t(`catalogue.rewardType.${featured.rewardType}`),
    annualFee: featured.annualFee !== null && <Riyal value={featured.annualFee} locale={locale} />,
    reward: featured.rewardRate && (
      <RewardRateValue t={t} locale={locale} rate={featured.rewardRate} />
    ),
    sourceHost: hostOf(featured.sourceUrl),
    verified: featured.verifiedAt ? formatDate(featured.verifiedAt, locale) : null,
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-page items-center justify-between gap-4 px-6 py-6">
        <Image
          src={`/sift-lockup-${locale}-on-light.svg`}
          alt={t("common.logoAlt")}
          width={160}
          height={48}
          className="h-10 w-auto"
          unoptimized
          priority
        />
        <LocaleSwitch
          locale={locale}
          label={t("localeSwitch.label")}
          ariaLabel={t("localeSwitch.ariaLabel")}
        />
      </header>
      <HomeHero locale={locale} t={t} publishedCount={catalogue.total} card={heroCard} />
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-12 px-6 pt-12 pb-16">
        <section aria-labelledby="catalogue-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="catalogue-heading" className="text-h2 text-start">
              {t("catalogue.heading")}
            </h2>
            <p className="text-label text-platinum-deep" aria-live="polite">
              {filtered
                ? t("catalogue.filters.matchCount", { count: catalogue.total })
                : t("catalogue.count", { count: catalogue.total })}
            </p>
          </div>
          <p className="text-label text-start text-platinum-deep">
            {t(`catalogue.sortNote.${sort}`)}
          </p>

          {/* Keyed by the view it shows, so Back and Forward (client-side navigations) remount the
              form with that view's values instead of keeping what was typed before (SFT-34). */}
          <CatalogueFiltersForm
            key={catalogueHref(locale, filters, sort)}
            locale={locale}
            filters={filters}
            sort={sort}
          />

          <CompareTray locale={locale} t={t} compared={selection.compared} returnTo={returnTo} />

          {unknownFeeCount > 0 && (
            <p className="text-label text-start text-platinum-deep">
              {t("catalogue.filters.unknownFee", { count: unknownFeeCount })}
            </p>
          )}
          {unknownIncomeCount > 0 && (
            <p className="text-label text-start text-platinum-deep">
              {t("catalogue.filters.unknownIncome", { count: unknownIncomeCount })}
            </p>
          )}
          {unknownShariaCount > 0 && (
            <p className="text-label text-start text-platinum-deep">
              {t("catalogue.filters.unknownSharia", { count: unknownShariaCount })}
            </p>
          )}

          {cards.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-md border border-line bg-white p-6">
              <p className="text-start">
                {filtered ? t("catalogue.filters.noMatch") : t("catalogue.empty")}
              </p>
              {recoveries[0] && recoveries[0].count > 0 && (
                <p className="text-start">
                  {t("catalogue.filters.noMatchCause", {
                    filter: t(`catalogue.filters.kind.${recoveries[0].kind}`),
                  })}
                </p>
              )}
              {recoveries.length > 0 && recoveries.every((r) => r.count === 0) && (
                <p className="text-start text-platinum-deep">
                  {t("catalogue.filters.noMatchCombined")}
                </p>
              )}
              {recoveries.some((r) => r.count > 0) && (
                <ul className="flex flex-col items-start gap-2">
                  {recoveries
                    .filter((r) => r.count > 0)
                    .map((r) => (
                      <li key={r.kind}>
                        <Link
                          href={catalogueHref(locale, withoutFilter(filters, r.kind), sort)}
                          className="text-start underline underline-offset-4"
                        >
                          {t("catalogue.filters.removeOne", {
                            filter: t(`catalogue.filters.kind.${r.kind}`),
                            count: r.count,
                          })}
                        </Link>
                      </li>
                    ))}
                </ul>
              )}
              {filtered && (
                <Link
                  href={clearFiltersHref(locale, sort)}
                  className="text-start underline underline-offset-4"
                >
                  {t("catalogue.filters.clear")}
                </Link>
              )}
            </div>
          ) : (
            <>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cards.map((card) => (
                  <li
                    key={card.id}
                    className="group flex flex-col gap-3 rounded-md border border-line bg-white p-4 transition-shadow hover:shadow-[0_8px_24px_rgb(28_31_36/0.08)]"
                  >
                    <div className="flex items-center gap-3">
                      <BankLogo bankName={card.bankName} siteUrls={card.registeredSiteUrls} />
                      <div className="flex min-w-0 flex-col">
                        <h3 className="text-start font-semibold leading-snug">
                          <Link
                            href={cardHref(locale, card.id)}
                            className="decoration-ice decoration-2 underline-offset-4 hover:underline"
                          >
                            {card.name}
                          </Link>
                        </h3>
                        <p className="truncate text-label text-start text-platinum-deep">
                          {card.bankName}
                        </p>
                      </div>
                    </div>
                    {/* The essentials, small: reward type, annual fee, reward rate. */}
                    <dl className="grid grid-cols-3 gap-2 rounded-sm bg-mist p-2.5 text-label">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <dt className="text-platinum-deep">{t("catalogue.rewardTypeLabel")}</dt>
                        <dd className="font-semibold">
                          {t(`catalogue.rewardType.${card.rewardType}`)}
                        </dd>
                      </div>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <dt className="text-platinum-deep">{t("catalogue.annualFee")}</dt>
                        <dd className="font-semibold">
                          {card.annualFee === null ? (
                            <span className="font-normal text-platinum-deep">
                              {t("catalogue.notPublished")}
                            </span>
                          ) : (
                            <Riyal value={card.annualFee} locale={locale} />
                          )}
                        </dd>
                      </div>
                      {/* Always the "up to" figure beside the base rate, whatever the sort. */}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <dt className="text-platinum-deep">{t("catalogue.rewardRate")}</dt>
                        <dd>
                          {card.rewardRate === null ? (
                            <span className="text-platinum-deep">
                              {t("catalogue.rate.notPublished")}
                            </span>
                          ) : (
                            <span className="font-semibold">
                              <RewardRateValue t={t} locale={locale} rate={card.rewardRate} />
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                    <CardProvenance
                      sourceUrl={card.sourceUrl}
                      registeredSiteUrls={card.registeredSiteUrls}
                      verifiedAt={card.verifiedAt}
                      locale={locale}
                      compact
                    />
                    <CardActions
                      locale={locale}
                      t={t}
                      cardId={card.id}
                      cardName={card.name}
                      returnTo={returnTo}
                      selection={selection}
                    />
                  </li>
                ))}
              </ul>
              <CataloguePagination locale={locale} t={t} params={query} page={catalogue} />
            </>
          )}
        </section>
      </main>
    </div>
  );
}

/** The source page's site, without "www.", for the hero's one-line provenance. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
