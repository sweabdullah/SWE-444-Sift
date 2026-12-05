import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { stableContent } from "../src/stable-content.js";

// SFT-75 (S-49): a page whose terms did not change hashes the same; a changed term does not.
const hash = (html: string) => createHash("sha256").update(stableContent(html)).digest("hex");

/** A card page as a bank's CMS serves it, with every per-visit value as a parameter. */
function page(v: {
  stamp?: string;
  token?: string;
  nonce?: string;
  session?: string;
  cache?: string;
  clock?: string;
  fee?: string;
  validUntil?: string;
  hours?: string;
  jsonLdFee?: string;
}) {
  return `<!DOCTYPE html>
<html lang="ar"><head>
  <!-- rendered ${v.stamp ?? "2026-12-05T10:41:07Z"} by node-7 -->
  <meta name="csrf-token" content="${v.token ?? "a1b2c3"}">
  <meta name="description" content="بطاقة الراجحي البلاتينية">
  <link rel="stylesheet" href="/assets/site.css?v=${v.cache ?? "1733394067"}" integrity="sha384-${v.cache ?? "x"}">
  <script nonce="${v.nonce ?? "n0nce"}">window.__STATE__={"session":"${v.session ?? "s1"}","t":${v.cache ?? "1"}}</script>
  <script type="application/ld+json">{"@type":"Product","offers":{"price":"${v.jsonLdFee ?? "500"}"}}</script>
</head><body>
  <a href="/ar/cards/platinum;jsessionid=${v.session ?? "s1"}?tab=fees&amp;sid=${v.session ?? "s1"}">الرسوم</a>
  <form action="/apply?token=${v.token ?? "a1b2c3"}"><input type="hidden" name="__RequestVerificationToken" value="${v.token ?? "a1b2c3"}"><input type="hidden" name="product" value="platinum"></form>
  <h1>Platinum card</h1>
  <p>Annual fee: SAR ${v.fee ?? "500"}</p>
  <p>Offer valid until ${v.validUntil ?? "31/12/2026"}</p>
  <p>Call centre hours: ${v.hours ?? "08:00"} to 17:00</p>
  <footer>Page generated at ${v.clock ?? "10:41:07"} on 2026-12-05 10:41</footer>
</body></html>`;
}

describe("stableContent", () => {
  it("hashes the same page the same across visits", () => {
    const first = page({});
    const second = page({
      stamp: "2026-12-06T03:12:55.120+03:00",
      token: "zz99yy",
      nonce: "other",
      session: "s2",
      cache: "1733480000",
      clock: "03:12:55",
    });
    expect(first).not.toBe(second);
    expect(hash(second)).toBe(hash(first));
  });

  it("ignores whitespace and line-ending differences", () => {
    expect(hash(page({}).replace(/\n/g, "\r\n  "))).toBe(hash(page({})));
  });

  for (const [what, change] of [
    ["a fee", { fee: "600" }],
    ["a date on its own (a term, not a stamp)", { validUntil: "31/01/2027" }],
    ["an hour without seconds (a published time)", { hours: "09:00" }],
    ["structured data", { jsonLdFee: "600" }],
  ] as const) {
    it(`sees a change to ${what}`, () => {
      expect(hash(page(change))).not.toBe(hash(page({})));
    });
  }

  it("keeps the non-volatile parts of URLs, fields and meta tags", () => {
    const out = stableContent(page({}));
    expect(out).toContain('href="/ar/cards/platinum?tab=fees"');
    expect(out).toContain('action="/apply"');
    expect(out).toContain('name="product" value="platinum"');
    expect(out).toContain('<input type="hidden" name="__RequestVerificationToken">');
    expect(out).toContain('content="بطاقة الراجحي البلاتينية"');
    expect(out).toContain('href="/assets/site.css"');
    expect(out).not.toMatch(/a1b2c3|n0nce|s1\b|1733394067|10:41/);
  });

  it("leaves a page with nothing volatile as it is, apart from whitespace", () => {
    expect(stableContent("<p>Fee:   SAR 0</p>\n<p>Cashback 1%</p>")).toBe(
      "<p>Fee: SAR 0</p> <p>Cashback 1%</p>",
    );
  });
});
