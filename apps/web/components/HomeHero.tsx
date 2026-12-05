import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { BankLogo } from "@/components/BankLogo";
import { ScrollStage } from "@/components/ScrollStage";
import type { Locale, Translator } from "@/lib/i18n";

/** A real published card, already formatted by the page, that the hero walks through. */
export interface HeroCard {
  name: string;
  bankName: string;
  siteUrls: readonly string[];
  rewardType: string;
  annualFee: ReactNode;
  reward: ReactNode;
  sourceHost: string | null;
  verified: string | null;
}

/** Fades and lifts an element in once the scroll progress passes `start`. */
function reveal(start: number): CSSProperties {
  const t = `clamp(0, calc((var(--p) - ${start}) * 6), 1)`;
  return { opacity: t, transform: `translateY(calc((1 - ${t}) * 14px))` };
}

/**
 * The home page's first screen: dark, full width, as tall as the window. While the visitor
 * scrolls through it, one real card from the catalogue turns to face them and its figures appear
 * one by one, each with the bank page it came from. That is the product in one screen.
 */
export function HomeHero({
  locale,
  t,
  publishedCount,
  card,
}: {
  locale: Locale;
  t: Translator;
  publishedCount: number;
  card: HeroCard | null;
}) {
  const sign = locale === "ar" ? 1 : -1;
  const figures = card
    ? [
        { label: t("catalogue.annualFee"), value: card.annualFee, start: 0.18 },
        { label: t("catalogue.rewardRate"), value: card.reward, start: 0.38 },
        { label: t("catalogue.rewardTypeLabel"), value: card.rewardType, start: 0.58 },
      ]
    : [];

  return (
    <ScrollStage className={`bg-graphite text-mist ${card ? "h-[260vh]" : ""}`}>
      <div className="sticky top-0 flex min-h-dvh items-center overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(70% 60% at 75% 30%, color-mix(in srgb, var(--sift-ice-dark) 45%, transparent), transparent 70%)",
          }}
        />
        <div className="relative mx-auto grid w-full max-w-page items-center gap-12 px-6 py-16 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col items-start gap-7">
            <h1 className="max-w-2xl font-display text-h1 text-start sm:text-display lg:text-[52px] lg:leading-[1.05]">
              {t("home.hero.headline", { count: publishedCount })}{" "}
              <mark
                className="text-mist"
                style={{
                  background: "var(--sift-highlight-dark)",
                  padding: "0 .1em",
                  margin: "0 -.1em",
                  boxDecorationBreak: "clone",
                  WebkitBoxDecorationBreak: "clone",
                }}
              >
                {t("home.hero.headlineHighlight")}
              </mark>
            </h1>
            <p className="max-w-lg text-start text-muted-dark">{t("home.tagline")}</p>
            <div className="flex flex-wrap gap-3">
              <a
                href="#catalogue-heading"
                className="rounded-md bg-button-dark px-5 py-3 font-semibold text-graphite transition-colors hover:bg-white"
              >
                {t("home.hero.browse")}
              </a>
              <Link
                href={`/${locale}/compare`}
                className="rounded-md px-2 py-3 font-semibold text-mist underline decoration-line-dark underline-offset-8 transition-colors hover:decoration-mist"
              >
                {t("home.hero.compare")}
              </Link>
            </div>
            {card && (
              <p
                className="text-label text-muted-dark"
                style={{ opacity: "clamp(0, calc(1 - var(--p) * 5), 1)" }}
              >
                {t("home.hero.scrollHint")} ↓
              </p>
            )}
          </div>

          {card && (
            <div className="flex flex-col items-center gap-8 lg:items-start">
              {/* The card turns from a tilt to face the visitor as the page scrolls. */}
              <div
                className="w-full max-w-sm"
                style={{
                  transform: `perspective(1200px) rotateX(calc((1 - var(--p)) * 22deg)) rotateZ(calc((1 - var(--p)) * ${sign * 9}deg)) translateY(calc((1 - var(--p)) * 30px))`,
                }}
              >
                <div className="relative aspect-[1.586] rounded-lg border border-line-dark bg-surface p-5 shadow-float-lg">
                  <div className="flex items-start justify-between gap-3">
                    <BankLogo bankName={card.bankName} siteUrls={card.siteUrls} size={36} />
                    <span className="text-label text-muted-dark">{card.bankName}</span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="mt-5 block h-9 w-12 rounded-sm"
                    style={{ background: "var(--sift-sheen-dark)" }}
                  />
                  <p className="absolute inset-x-5 bottom-5 text-start font-semibold leading-snug text-mist">
                    {card.name}
                  </p>
                </div>
              </div>

              <dl className="flex w-full max-w-sm flex-col">
                {figures.map((f) => (
                  <div
                    key={f.label}
                    style={reveal(f.start)}
                    className="flex items-baseline justify-between gap-4 border-b border-line-dark py-3"
                  >
                    <dt className="text-label text-muted-dark">{f.label}</dt>
                    <dd className="text-end font-semibold text-mist">{f.value}</dd>
                  </div>
                ))}
                {(card.sourceHost || card.verified) && (
                  <div style={reveal(0.76)} className="pt-3 text-label text-muted-dark">
                    <dt className="sr-only">{t("provenance.source")}</dt>
                    <dd>
                      {card.sourceHost && (
                        <bdi dir="ltr" className="text-mist">
                          {card.sourceHost}
                        </bdi>
                      )}
                      {card.sourceHost && card.verified && " · "}
                      {card.verified && t("home.hero.checked", { date: card.verified })}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </div>
      </div>
    </ScrollStage>
  );
}
