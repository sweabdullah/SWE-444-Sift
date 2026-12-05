import Link from "next/link";
import type { Locale, Translator } from "@/lib/i18n";

/**
 * The landing hero above the catalogue: a graphite panel with one highlighted phrase (the brand's
 * ice highlighter, used once per headline), two actions, three facts and a floating sample card.
 * Presentation only: the one figure it shows is the catalogue total the page already loaded.
 */
export function HomeHero({
  locale,
  t,
  publishedCount,
}: {
  locale: Locale;
  t: Translator;
  publishedCount: number;
}) {
  const number = (n: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA").format(n);
  const stats = [
    { figure: number(publishedCount), label: t("home.hero.statCards") },
    { figure: number(4), label: t("home.hero.statCompare") },
    { figure: number(2), label: t("home.hero.statLanguages") },
  ];
  const points = ["source", "compare", "neutral"] as const;

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="home-title"
        className="relative overflow-hidden rounded-lg bg-graphite px-6 py-12 text-mist sm:px-10 lg:py-16"
      >
        {/* Soft depth behind the copy: the brand's deep graphite and ice, never a new colour. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 80% at 85% 20%, color-mix(in srgb, var(--sift-ice-dark) 55%, transparent), transparent 70%), radial-gradient(50% 70% at 0% 100%, var(--sift-graphite-deep), transparent 70%)",
          }}
        />
        <div className="relative grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col items-start gap-6">
            <p className="rounded-full border border-line-dark px-3 py-1 text-label text-muted-dark">
              {t("home.hero.eyebrow")}
            </p>
            <h1 id="home-title" className="font-display text-h1 text-start sm:text-display">
              {t("home.hero.headlineStart")}{" "}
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
              {t("home.hero.headlineEnd")}
            </h1>
            <p className="max-w-xl text-start text-muted-dark">{t("home.tagline")}</p>
            <div className="flex flex-wrap gap-3">
              <a
                href="#catalogue-heading"
                className="rounded-md bg-button-dark px-5 py-3 font-semibold text-graphite transition-colors hover:bg-white"
              >
                {t("home.hero.browse")}
              </a>
              <Link
                href={`/${locale}/compare`}
                className="rounded-md border border-line-dark px-5 py-3 font-semibold text-mist transition-colors hover:bg-surface"
              >
                {t("home.hero.compare")}
              </Link>
            </div>
            <dl className="grid w-full max-w-lg grid-cols-3 gap-4 border-t border-line-dark pt-6">
              {stats.map((s) => (
                <div key={s.label} className="flex flex-col gap-1">
                  <dt className="order-2 text-label text-muted-dark">{s.label}</dt>
                  <dd className="order-1 text-figure font-figure text-mist">{s.figure}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* A sample card, tilted, floating over the graphite. Decorative. */}
          <div aria-hidden="true" className="hidden justify-center lg:flex">
            <div className="relative h-56 w-88 rotate-[-6deg] rounded-lg border border-line-dark bg-surface p-6 shadow-float-lg rtl:rotate-[6deg]">
              <div className="flex items-start justify-between">
                <span className="text-label text-muted-dark">{t("home.hero.sampleCard")}</span>
                <span className="font-display text-h2 text-mist">Sift</span>
              </div>
              <span
                className="mt-6 block h-10 w-14 rounded-sm"
                style={{ background: "var(--sift-sheen-dark)" }}
              />
              <div className="absolute inset-x-6 bottom-6 flex items-end justify-between">
                <span className="font-mono text-label tracking-[0.2em] text-muted-dark" dir="ltr">
                  •••• •••• •••• 2026
                </span>
                <span className="text-label font-semibold text-mist">VISA</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        {points.map((key, i) => (
          <div key={key} className="flex flex-col gap-2 rounded-md border border-line bg-white p-5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ice text-label font-semibold text-graphite">
              {number(i + 1)}
            </span>
            <h2 className="text-start font-semibold">{t(`home.hero.points.${key}.title`)}</h2>
            <p className="text-label text-start text-platinum-deep">
              {t(`home.hero.points.${key}.body`)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
