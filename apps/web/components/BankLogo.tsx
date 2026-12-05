/**
 * A bank's own icon beside its card name. The icons are static files in public/banks, copied
 * from each bank's website, matched by the bank's registered site. A bank without one gets its
 * initial on the brand's platinum chip, so a new bank never shows a broken image.
 */
const LOGOS: Array<[host: string, file: string]> = [
  ["riyadbank.com", "/banks/riyadbank.ico"],
  ["alahli.com", "/banks/alahli.ico"],
  ["sab.com", "/banks/sab.ico"],
  ["emiratesnbd.com.sa", "/banks/emiratesnbd.png"],
  ["alrajhibank.com.sa", "/banks/alrajhibank.ico"],
];

export function bankLogoFor(siteUrls: readonly string[]): string | null {
  for (const url of siteUrls) {
    let host: string;
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }
    const match = LOGOS.find(([known]) => host === known || host.endsWith(`.${known}`));
    if (match) return match[1];
  }
  return null;
}

export function BankLogo({
  bankName,
  siteUrls,
  size = 40,
}: {
  bankName: string;
  siteUrls: readonly string[];
  size?: number;
}) {
  const src = bankLogoFor(siteUrls);
  const box = { width: size, height: size };
  if (src) {
    return (
      <span
        style={box}
        className="flex shrink-0 items-center justify-center rounded-sm border border-line bg-white p-1.5"
      >
        {/* The bank name is written beside it, so the image itself is decorative. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="h-full w-full object-contain" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...box, background: "var(--sift-sheen-light)" }}
      className="flex shrink-0 items-center justify-center rounded-sm text-label font-semibold text-white"
    >
      {bankName.trim().charAt(0)}
    </span>
  );
}
