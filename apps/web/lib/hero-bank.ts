import { loadCataloguePage } from "@/lib/catalogue-page";
import { FILTER_PARAMS, parseFilters } from "@/lib/filters";
import type { Locale } from "@/lib/i18n";

/** The bank the English home page's hero features: its registered site and its English name. */
export const HERO_BANK_HOST = "alrajhibank.com.sa";
const HERO_BANK_SEARCH_EN = "Al Rajhi";

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

type CatalogueItem = Awaited<ReturnType<typeof loadCataloguePage>>["catalogue"]["items"][number];

/**
 * The English hero's card: a published Al Rajhi Bank card with a published fee and reward rate,
 * or null when there is none yet (the page then features the first such card on the page).
 * Arabic keeps the page's own card, so this is English only.
 */
export async function loadHeroBankCard(locale: Locale): Promise<CatalogueItem | null> {
  if (locale !== "en") return null;
  const { catalogue } = await loadCataloguePage(
    locale,
    parseFilters({ [FILTER_PARAMS.search]: HERO_BANK_SEARCH_EN }),
    "fee",
    1,
  );
  return (
    catalogue.items.find(
      (c) =>
        c.annualFee !== null &&
        c.rewardRate !== null &&
        c.registeredSiteUrls.some((url) => hostOf(url) === HERO_BANK_HOST),
    ) ?? null
  );
}
