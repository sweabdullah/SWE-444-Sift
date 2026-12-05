import { isOfficialSourceUrl, normalizeSourceUrl, type Locale } from "@sift/schema";
import { formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n";

/** Stored provenance only. Never infer a date from publication, fetching, or today's clock. */
export function CardProvenance({
  sourceUrl,
  registeredSiteUrls,
  verifiedAt,
  locale,
  compact = false,
}: {
  sourceUrl: string;
  registeredSiteUrls: readonly string[];
  verifiedAt: Date | null;
  locale: Locale;
  /** One small line for the catalogue card: the source's site name, linked, and the date. */
  compact?: boolean;
}) {
  const t = getTranslator(locale);
  const normalized = normalizeSourceUrl(sourceUrl);
  const validDate = verifiedAt !== null && Number.isFinite(verifiedAt.getTime());
  const official = normalized !== null && isOfficialSourceUrl(normalized, registeredSiteUrls);
  if (compact) {
    return (
      <dl className="mt-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-label text-platinum-deep">
        <div className="flex min-w-0 items-center gap-1">
          <dt className="sr-only">{t("provenance.source")}</dt>
          <dd className="min-w-0 truncate">
            {official && normalized ? (
              <a
                href={normalized}
                title={normalized}
                className="text-graphite underline decoration-line underline-offset-4 hover:decoration-graphite"
              >
                <bdi dir="ltr">{new URL(normalized).hostname.replace(/^www\./, "")}</bdi>
                <span aria-hidden="true"> ↗</span>
              </a>
            ) : (
              t("provenance.sourceUnavailable")
            )}
          </dd>
        </div>
        <div className="flex items-center gap-1">
          <dt>{t("provenance.verified")}</dt>
          <dd>
            {validDate ? (
              <time dateTime={verifiedAt.toISOString()}>{formatDate(verifiedAt, locale)}</time>
            ) : (
              t("provenance.dateUnavailable")
            )}
          </dd>
        </div>
      </dl>
    );
  }
  return (
    <dl className="flex min-w-0 flex-col gap-3 text-label text-start">
      <div>
        <dt className="text-platinum-deep">{t("provenance.source")}</dt>
        <dd className="mt-1">
          {official && normalized ? (
            <a href={normalized} className="underline underline-offset-4 [overflow-wrap:anywhere]">
              <bdi dir="ltr">{normalized}</bdi>
            </a>
          ) : (
            t("provenance.sourceUnavailable")
          )}
        </dd>
      </div>
      <div>
        <dt className="text-platinum-deep">{t("provenance.verified")}</dt>
        <dd className="mt-1">
          {validDate ? (
            <time dateTime={verifiedAt.toISOString()}>{formatDate(verifiedAt, locale)}</time>
          ) : (
            t("provenance.dateUnavailable")
          )}
        </dd>
      </div>
    </dl>
  );
}
