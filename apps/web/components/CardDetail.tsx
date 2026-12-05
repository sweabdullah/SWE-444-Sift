import type { ReactNode } from "react";
import type { PublishedCardDetailRow } from "@sift/db";
import { CardFace } from "@/components/CardFace";
import { RewardTiers } from "@/components/RewardTiers";
import { Riyal } from "@/components/Riyal";
import { CardProvenance } from "@/components/CardProvenance";
import { FinancialDisclaimer } from "@/components/FinancialDisclaimer";
import { formatNumber } from "@/lib/format";
import { getTranslator, type Locale } from "@/lib/i18n";

/** Six numeric fees; the seventh is the translated fee-waiver condition. */
const FEE_FIELDS = [
  "annualFee",
  "issuanceFee",
  "supplementaryCardFee",
  "fxMarkupPct",
  "cashAdvanceFee",
  "latePaymentFee",
] as const;

export function CardDetail({
  card,
  locale,
  actions,
}: {
  card: PublishedCardDetailRow;
  locale: Locale;
  /** Compare and save, shown under the card's key facts. */
  actions?: ReactNode;
}) {
  const t = getTranslator(locale);
  const translation = card.translations[0];
  // The route rejects cards without a name in this locale; never fall back to another language.
  if (!translation) return null;
  const unpublished = t("catalogue.notPublished");
  const prose = (value: string | null) => (value?.trim() ? value : unpublished);
  const bankName = locale === "ar" ? card.bank.nameAr : card.bank.nameEn;
  const siteUrls = card.bank.entryUrls.map((entry) => entry.url);
  const annualFee = card.fee?.annualFee;
  const sections = [
    { id: "fees-heading", label: t("cardDetail.fees") },
    { id: "rewards", label: t("cardDetail.nav.rewards") },
    { id: "benefits-heading", label: t("cardDetail.benefits") },
    { id: "eligibility-heading", label: t("cardDetail.nav.eligibility") },
  ];
  const glance = [
    {
      label: t("catalogue.annualFee"),
      value:
        annualFee === null || annualFee === undefined ? (
          <span className="text-body font-normal text-platinum-deep">{unpublished}</span>
        ) : (
          <Riyal value={Number(annualFee.toString())} locale={locale} />
        ),
    },
    {
      label: t("cardDetail.minimumIncome"),
      value:
        card.minMonthlyIncome === null ? (
          <span className="text-body font-normal text-platinum-deep">{unpublished}</span>
        ) : (
          <Riyal value={Number(card.minMonthlyIncome.toString())} locale={locale} />
        ),
    },
    { label: t("catalogue.rewardTypeLabel"), value: t(`catalogue.rewardType.${card.rewardType}`) },
    {
      label: t("cardDetail.glance.sharia"),
      value:
        card.shariaCompliant === null ? (
          <span className="text-body font-normal text-platinum-deep">
            {t("cardDetail.glance.notStated")}
          </span>
        ) : card.shariaCompliant ? (
          t("cardDetail.glance.yes")
        ) : (
          t("cardDetail.glance.no")
        ),
    },
  ];

  return (
    <article className="flex min-w-0 flex-col gap-12 text-start">
      {/* The card and what most people decide on, before any detail. */}
      <header className="grid items-center gap-8 lg:grid-cols-[minmax(0,360px)_1fr] lg:gap-12">
        <div aria-hidden="true" className="mx-auto w-full max-w-[360px]">
          <CardFace
            name={translation.name}
            bankName={bankName}
            siteUrls={siteUrls}
            rewardType={card.rewardType}
            figures={[]}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <p className="text-platinum-deep">{bankName}</p>
            <h1 className="mt-1 text-title wrap-break-word">{translation.name}</h1>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5">
            {glance.map((item) => (
              <div key={item.label} className="flex min-w-0 flex-col gap-1">
                <dt className="text-label text-platinum-deep">{item.label}</dt>
                <dd className="text-h2 font-semibold wrap-break-word">{item.value}</dd>
              </div>
            ))}
          </dl>
          <CardProvenance
            sourceUrl={card.source.url}
            registeredSiteUrls={siteUrls}
            verifiedAt={card.verifiedAt}
            locale={locale}
            compact
          />
          {actions}
        </div>
      </header>

      <nav aria-label={t("cardDetail.nav.label")} className="-mb-4">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-label">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="text-platinum-deep underline decoration-line underline-offset-4 hover:text-graphite hover:decoration-graphite"
              >
                {section.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="fees-heading">
        <div className="mb-4 rounded-md border border-line bg-white p-4">
          <FinancialDisclaimer locale={locale} />
        </div>
        <h2 id="fees-heading" className="scroll-mt-6 text-h2">
          {t("cardDetail.fees")}
        </h2>
        <dl className="mt-4 divide-y divide-line rounded-md border border-line bg-white px-5">
          {FEE_FIELDS.map((field) => {
            const value = card.fee?.[field];
            return (
              <div key={field} className="grid gap-2 py-4 sm:grid-cols-2 sm:gap-6">
                <dt>{t(`cardDetail.fee.${field}`)}</dt>
                <dd className="min-w-0 font-semibold wrap-break-word sm:text-end">
                  {value === null || value === undefined ? (
                    <span className="font-normal text-platinum-deep">{unpublished}</span>
                  ) : field === "fxMarkupPct" ? (
                    t("catalogue.rate.percent", {
                      rate: formatNumber(Number(value.toString()), locale, {
                        maximumFractionDigits: 3,
                      }),
                    })
                  ) : (
                    <Riyal value={Number(value.toString())} locale={locale} />
                  )}
                </dd>
              </div>
            );
          })}
          <div className="grid gap-2 py-4 sm:grid-cols-2 sm:gap-6">
            <dt>{t("cardDetail.fee.waiverCondition")}</dt>
            <dd className="min-w-0 whitespace-pre-line wrap-break-word">
              {prose(translation.feeWaiverCondition)}
            </dd>
          </div>
        </dl>
      </section>

      <div className="flex scroll-mt-6 flex-col gap-6" id="rewards">
        <RewardTiers tiers={card.rewardTiers} locale={locale} />
        <section aria-labelledby="rewards-heading">
          <h3 id="rewards-heading" className="font-semibold">
            {t("cardDetail.rewardConditions")}
          </h3>
          <p className="mt-2 max-w-prose whitespace-pre-line wrap-break-word">
            {prose(translation.rewardConditions)}
          </p>
        </section>
      </div>

      <section aria-labelledby="benefits-heading">
        <h2 id="benefits-heading" className="scroll-mt-6 text-h2">
          {t("cardDetail.benefits")}
        </h2>
        <p className="mt-3 max-w-prose whitespace-pre-line wrap-break-word">
          {prose(translation.benefitsDescription)}
        </p>
      </section>

      <section aria-labelledby="eligibility-heading">
        <h2 id="eligibility-heading" className="scroll-mt-6 text-h2">
          {t("cardDetail.eligibility")}
        </h2>
        <p className="mt-3 max-w-prose whitespace-pre-line wrap-break-word">
          {prose(translation.eligibility)}
        </p>
        <dl className="mt-4">
          <dt className="text-label text-platinum-deep">{t("cardDetail.minimumIncome")}</dt>
          <dd className="mt-1">
            {card.minMonthlyIncome === null ? (
              unpublished
            ) : (
              <Riyal value={Number(card.minMonthlyIncome.toString())} locale={locale} />
            )}
          </dd>
        </dl>
      </section>
    </article>
  );
}
