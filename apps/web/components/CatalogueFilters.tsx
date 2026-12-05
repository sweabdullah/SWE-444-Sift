import Link from "next/link";
import type { ReactNode } from "react";
import { FilterSteps } from "@/components/FilterSteps";
import { FILTER_PARAMS, FILTER_REWARD_TYPES, type CatalogueFilters } from "@/lib/filters";
import { getTranslator, type Locale } from "@/lib/i18n";
import { SORT_ORDERS, SORT_PARAM, clearFiltersHref, type CatalogueSort } from "@/lib/sort";

type Props = { locale: Locale; filters: CatalogueFilters; sort: CatalogueSort };

/**
 * The catalogue filter panel. A plain GET form: the filters become the page's query string, so
 * they work without JavaScript and a filtered view can be bookmarked or shared. Server component.
 * The sort order is a field of the same form, so applying a filter keeps it (SFT-33).
 */
const FEE_PRESETS = [0, 300, 1000] as const;

/** One answer shown as a tappable pill. The input stays a real radio or checkbox. */
function Choice({
  type,
  name,
  value,
  checked,
  children,
}: {
  type: "radio" | "checkbox";
  name: string;
  value: string;
  checked: boolean;
  children: ReactNode;
}) {
  return (
    <label className="cursor-pointer">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={checked}
        className="peer sr-only"
      />
      <span className="flex min-h-11 items-center rounded-md border border-line bg-white px-4 text-graphite transition-colors peer-checked:border-graphite peer-checked:bg-graphite peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-graphite hover:border-platinum-deep">
        {children}
      </span>
    </label>
  );
}

export function CatalogueFiltersForm({ locale, filters, sort }: Props) {
  const t = getTranslator(locale);
  const amount = (n: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA").format(n);
  const feeLabel = (n: number) =>
    n === 0
      ? t("catalogue.finder.fee.free")
      : t("catalogue.finder.fee.upTo", { amount: amount(n) });
  // A fee cap from a shared link that is not one of the presets is still offered, and selected.
  const presets: number[] =
    filters.feeMax !== null && !FEE_PRESETS.some((n) => n === filters.feeMax)
      ? [...FEE_PRESETS, filters.feeMax].sort((a, b) => a - b)
      : [...FEE_PRESETS];
  const total = 4;

  const steps = [
    {
      id: "reward",
      title: t("catalogue.finder.reward.title"),
      answer:
        filters.rewardTypes.length > 0
          ? filters.rewardTypes
              .map((type) => t(`catalogue.filters.reward.${type}`))
              .join(locale === "ar" ? "، " : ", ")
          : null,
      body: (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-start font-semibold">
            {t("catalogue.finder.reward.question")}
          </legend>
          <p className="text-start text-label text-platinum-deep">
            {t("catalogue.filters.rewardHint")}
          </p>
          <div className="flex flex-wrap gap-2">
            {FILTER_REWARD_TYPES.map((type) => (
              <Choice
                key={type}
                type="checkbox"
                name={FILTER_PARAMS.reward}
                value={type}
                checked={filters.rewardTypes.includes(type)}
              >
                {t(`catalogue.filters.reward.${type}`)}
              </Choice>
            ))}
          </div>
        </fieldset>
      ),
    },
    {
      id: "fee",
      title: t("catalogue.finder.fee.title"),
      answer: filters.feeMax !== null ? feeLabel(filters.feeMax) : null,
      body: (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-start font-semibold">{t("catalogue.finder.fee.question")}</legend>
          <div className="flex flex-wrap gap-2">
            <Choice
              type="radio"
              name={FILTER_PARAMS.feeMax}
              value=""
              checked={filters.feeMax === null}
            >
              {t("catalogue.finder.any")}
            </Choice>
            {presets.map((n) => (
              <Choice
                key={n}
                type="radio"
                name={FILTER_PARAMS.feeMax}
                value={String(n)}
                checked={filters.feeMax === n}
              >
                {feeLabel(n)}
              </Choice>
            ))}
          </div>
          {/* A lower bound from a shared link is kept, though the questions do not ask for one. */}
          {filters.feeMin !== null && (
            <input type="hidden" name={FILTER_PARAMS.feeMin} value={filters.feeMin} />
          )}
        </fieldset>
      ),
    },
    {
      id: "income",
      title: t("catalogue.finder.income.title"),
      answer: filters.income !== null ? amount(filters.income) : null,
      body: (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-start font-semibold">
              {t("catalogue.finder.income.question")}
            </span>
            <span className="text-start text-label text-platinum-deep">
              {t("catalogue.filters.incomeHint")}
            </span>
            <span className="flex items-center gap-2">
              <input
                type="number"
                name={FILTER_PARAMS.income}
                min={0}
                step="any"
                inputMode="decimal"
                dir="ltr"
                defaultValue={filters.income ?? ""}
                placeholder="15000"
                className="min-h-11 w-40 rounded-md border border-line bg-white ps-3 pe-3 text-start"
              />
              <span className="text-label text-platinum-deep">
                {t("catalogue.finder.income.unit")}
              </span>
            </span>
          </label>
        </div>
      ),
    },
    {
      id: "sharia",
      title: t("catalogue.finder.sharia.title"),
      answer: filters.sharia ? t("catalogue.finder.sharia.yes") : null,
      body: (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-start font-semibold">
            {t("catalogue.finder.sharia.question")}
          </legend>
          <p className="text-start text-label text-platinum-deep">
            {t("catalogue.filters.shariaHint")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Choice type="radio" name={FILTER_PARAMS.sharia} value="1" checked={filters.sharia}>
              {t("catalogue.finder.sharia.yes")}
            </Choice>
            <Choice type="radio" name={FILTER_PARAMS.sharia} value="" checked={!filters.sharia}>
              {t("catalogue.finder.any")}
            </Choice>
          </div>
        </fieldset>
      ),
    },
  ];

  return (
    <form
      method="get"
      action={`/${locale}`}
      // The fields always show the view in the URL. Without this, Back restores whatever was
      // typed before the last submit, so the form disagrees with the results (SFT-34).
      autoComplete="off"
      aria-labelledby="filters-heading"
      className="flex flex-col gap-6 rounded-md border border-line bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1">
          <span className="text-start text-label font-semibold">
            {t("catalogue.filters.searchLabel")}
          </span>
          <input
            type="search"
            name={FILTER_PARAMS.search}
            defaultValue={filters.search}
            placeholder={t("catalogue.filters.searchPlaceholder")}
            dir="auto"
            className="min-h-11 rounded-md border border-line bg-white ps-3 pe-3 text-start"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-start text-label font-semibold">{t("catalogue.sort.label")}</span>
          <select
            name={SORT_PARAM}
            defaultValue={sort}
            className="min-h-11 rounded-md border border-line bg-white ps-3 pe-3 text-start"
          >
            {SORT_ORDERS.map((order) => (
              <option key={order} value={order}>
                {t(`catalogue.sort.${order}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-4 border-t border-line pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="filters-heading" className="text-start font-semibold">
            {t("catalogue.finder.heading")}
          </h2>
          <Link
            href={clearFiltersHref(locale, sort)}
            className="text-label text-platinum-deep underline underline-offset-4 hover:text-graphite"
          >
            {t("catalogue.filters.clear")}
          </Link>
        </div>
        <p className="-mt-2 text-start text-label text-platinum-deep">
          {t("catalogue.finder.intro")}
        </p>
        <FilterSteps
          steps={steps}
          labels={{
            step: steps.map((_, i) => t("catalogue.finder.step", { n: i + 1, total })),
            back: t("catalogue.finder.back"),
            next: t("catalogue.finder.next"),
            show: t("catalogue.filters.apply"),
          }}
        />
      </div>
    </form>
  );
}
