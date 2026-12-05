/**
 * The part of a fetched page that the content-hash pre-check compares (SFT-75 S-49). A page whose
 * terms did not change should hash the same on every visit, so content that changes on its own
 * is removed first: build stamps in comments, inline scripts, CSP nonces, CSRF and session tokens,
 * session and cache-buster query parameters, and timestamps that carry a time of day.
 *
 * Everything a visitor can read stays. A date on its own ("valid until 31/12/2026") is a term and
 * is kept; only a date with a time ("2026-12-05T10:41:07Z", "10:41:07") is treated as a stamp.
 * Structured data (`<script type="application/ld+json">`) is kept: it can carry card terms.
 *
 * When in doubt, keep: a kept volatile value costs one extra extraction, which then finds no
 * semantic change (SFT-66); a removed term would hide a real change.
 */

/** Query parameters that identify a session or bust a cache, never a page's content. */
const VOLATILE_PARAMS =
  /^(?:jsessionid|phpsessid|aspsessionid\w*|sid|sessionid|session_id|session|token|csrf\w*|_csrf|nonce|_|t|ts|timestamp|time|cb|cachebuster|cache_buster|nocache|rnd|rand|random|v|ver|version|build|_ga|_gl|gclid|fbclid|utm_\w+)$/i;

/** Hidden form fields and meta tags whose value is a per-visit token. */
const TOKEN_NAME =
  /csrf|xsrf|token|nonce|session|viewstate|eventvalidation|requestverification|__requestdigest|request-id|build|generated|timestamp/i;

/** A date with a time of day, ISO-like or with a space: 2026-12-05T10:41:07.123Z, 2026-12-05 10:41. */
const DATE_TIME =
  /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
/** A time of day with seconds (10:41:07): a clock reading, not a published opening hour. */
const CLOCK = /\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g;

function stripVolatileParams(url: string): string {
  const query = url.indexOf("?");
  const hash = url.indexOf("#", query < 0 ? 0 : query);
  const pathEnd = query >= 0 ? query : hash >= 0 ? hash : url.length;
  // ;jsessionid=… path parameters, in the path only.
  const path = url.slice(0, pathEnd).replace(/;(?:jsessionid|phpsessid|sid)=[^;/?#]*/gi, "");
  if (query < 0) return path + url.slice(pathEnd);
  const end = hash < 0 ? url.length : hash;
  const kept = url
    .slice(query + 1, end)
    .split(/&amp;|&/)
    .filter((pair) => pair && !VOLATILE_PARAMS.test(decodeName(pair.split("=")[0] ?? "")));
  return path + (kept.length ? `?${kept.join("&amp;")}` : "") + url.slice(end);
}

function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** The value of the first of `names` (an alternation) on an HTML tag, or "". */
function attribute(tag: string, names: string): string {
  const pattern = new RegExp(
    String.raw`\s(?:${names})\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))`,
    "i",
  );
  const match = tag.match(pattern);
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

/** The page with its volatile content removed and its whitespace collapsed. */
export function stableContent(html: string): string {
  return (
    html
      // Comments: build stamps, cache keys, server timings.
      .replace(/<!--[\s\S]*?-->/g, "")
      // Inline and external scripts, except structured data (kept: it can carry card terms).
      .replace(/<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi, (whole, attrs: string) =>
        /type\s*=\s*["']?application\/ld\+json/i.test(attrs) ? whole : "",
      )
      // Meta tags that carry a token or a generation time.
      .replace(/<meta\b[^>]*>/gi, (tag) =>
        TOKEN_NAME.test(attribute(tag, "name|property|http-equiv")) ? "" : tag,
      )
      // Hidden inputs that carry a token: keep the field, drop its value.
      .replace(/<input\b[^>]*>/gi, (tag) =>
        attribute(tag, "type").toLowerCase() === "hidden" &&
        TOKEN_NAME.test(attribute(tag, "name|id"))
          ? tag.replace(/\svalue\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/i, "")
          : tag,
      )
      // CSP nonces and per-build integrity hashes.
      .replace(/\s(?:nonce|integrity)\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, "")
      // Session and cache-buster parameters in any URL attribute.
      .replace(
        /(\s(?:href|src|action|srcset|data-src|poster|content)\s*=\s*)("[^"]*"|'[^']*')/gi,
        (_whole, prefix: string, quoted: string) =>
          prefix + quoted[0] + stripVolatileParams(quoted.slice(1, -1)) + quoted[0],
      )
      .replace(DATE_TIME, "")
      .replace(CLOCK, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}
