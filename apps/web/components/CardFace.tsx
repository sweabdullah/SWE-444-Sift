import type { ReactNode } from "react";
import Link from "next/link";
import { BankLogo } from "@/components/BankLogo";

/**
 * A catalogue entry drawn as the card itself: credit-card proportions (ISO 7810, 85.6 x 54 mm),
 * the bank's logo and name across the top, the chip, then the card's name and its three
 * essentials along the bottom, where a real card carries its number. The whole face links to
 * the card's page. The colour follows the reward type, from the brand palette only, so a page of
 * cards is not one tile repeated.
 */
const FACE: Record<string, { background: string; muted: string }> = {
  cashback: { background: "var(--sift-graphite)", muted: "var(--sift-muted-dark)" },
  miles: { background: "var(--sift-ice-dark)", muted: "#C9D6E3" },
  points: { background: "var(--sift-platinum-deep)", muted: "#E1E5EA" },
};
const DEFAULT_FACE = { background: "var(--sift-graphite-deep)", muted: "var(--sift-muted-dark)" };

export function CardFace({
  href,
  name,
  bankName,
  siteUrls,
  rewardType,
  figures,
}: {
  /** Omit for a picture of the card (the detail page), not a link to it. */
  href?: string;
  name: string;
  bankName: string;
  siteUrls: readonly string[];
  rewardType: string;
  figures: Array<{ label: string; value: ReactNode }>;
}) {
  const face = FACE[rewardType] ?? DEFAULT_FACE;
  return (
    <div
      className="relative flex aspect-[1.586] flex-col rounded-[14px] p-4 text-mist shadow-[0_1px_2px_rgb(20_23_27/0.25)] transition-transform duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] focus-within:-translate-y-0.5 hover:-translate-y-0.5"
      style={{ background: face.background }}
    >
      <span className="truncate text-label" style={{ color: face.muted }}>
        {bankName}
      </span>
      {/* The chip on the start side and the bank's logo, large, in the middle of the end side. */}
      <div className="flex flex-1 items-center justify-between gap-3 py-2">
        <span
          aria-hidden="true"
          className="block h-7 w-10 rounded-[5px]"
          style={{ background: "var(--sift-sheen-dark)" }}
        />
        <BankLogo bankName={bankName} siteUrls={siteUrls} size={56} />
      </div>
      <h3 className="text-start font-semibold leading-snug">
        {/* The link covers the whole face, so the card itself is the target. */}
        {href ? (
          <Link
            href={href}
            className="line-clamp-2 after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-graphite"
          >
            {name}
          </Link>
        ) : (
          <span className="line-clamp-2">{name}</span>
        )}
      </h3>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-[12px] leading-tight">
        {figures.map((f) => (
          <div key={f.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="truncate" style={{ color: face.muted }}>
              {f.label}
            </dt>
            <dd className="font-semibold">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
