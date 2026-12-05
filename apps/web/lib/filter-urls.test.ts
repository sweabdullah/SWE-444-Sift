import { describe, expect, it } from "vitest";
import {
  activeFilterKinds,
  catalogueHref,
  parseFilters,
  withoutFilter,
  type CatalogueFilters,
  type SearchParams,
} from "./filters";
import { parseSort, SORT_ORDERS } from "./sort";

/** Read a catalogue href back the way the page does: Next.js hands it the query as a record. */
function readBack(href: string) {
  const url = new URL(href, "https://sift.example");
  const params: SearchParams = {};
  for (const name of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(name);
    params[name] = all.length > 1 ? all : all[0];
  }
  return { path: url.pathname, filters: parseFilters(params), sort: parseSort(params) };
}

const none: CatalogueFilters = {
  search: "",
  rewardTypes: [],
  feeMin: null,
  feeMax: null,
  income: null,
  sharia: false,
};

const every: CatalogueFilters = {
  search: "الراجحي platinum",
  rewardTypes: ["cashback", "miles"],
  feeMin: 0,
  feeMax: 499.5,
  income: 8000,
  sharia: true,
};

describe("SFT-34: a filtered view is a shareable URL", () => {
  for (const sort of SORT_ORDERS) {
    const views: [string, CatalogueFilters][] = [
      ["no filters", none],
      ["every filter", every],
      ["only free cards", { ...none, feeMax: 0 }],
      ["one reward type", { ...none, rewardTypes: ["points"] }],
    ];
    for (const [name, filters] of views) {
      it(`reads back ${name} with sort ${sort}, in both locales`, () => {
        for (const locale of ["ar", "en"]) {
          const back = readBack(catalogueHref(locale, filters, sort));
          expect(back.path).toBe(`/${locale}`);
          expect(back.filters).toEqual(filters);
          expect(back.sort).toBe(sort);
        }
      });
    }
  }

  it("gives equal views one URL: unset filters and the default sort are left out", () => {
    expect(catalogueHref("en", none, "default")).toBe("/en");
    expect(catalogueHref("ar", { ...none, sharia: true }, "fee")).toBe("/ar?sharia=1&sort=fee");
  });

  it("uses the same parameter names the filter form submits", () => {
    expect(catalogueHref("en", every, "rate")).toBe(
      "/en?q=%D8%A7%D9%84%D8%B1%D8%A7%D8%AC%D8%AD%D9%8A+platinum&reward=cashback&reward=miles&feeMin=0&feeMax=499.5&income=8000&sharia=1&sort=rate",
    );
  });

  it("never carries a page number, so a shared view starts at page 1", () => {
    expect(catalogueHref("en", every, "fee")).not.toContain("page=");
  });
});

describe("SFT-24: clear one filter, keep the others", () => {
  it("lists the active filters in form order", () => {
    expect(activeFilterKinds(none)).toEqual([]);
    expect(activeFilterKinds(every)).toEqual(["search", "reward", "fee", "income", "sharia"]);
    expect(activeFilterKinds({ ...none, feeMin: 10 })).toEqual(["fee"]);
  });

  it("removes exactly one filter", () => {
    for (const kind of activeFilterKinds(every)) {
      const rest = withoutFilter(every, kind);
      expect(activeFilterKinds(rest)).toEqual(activeFilterKinds(every).filter((k) => k !== kind));
    }
    expect(withoutFilter(every, "fee")).toEqual({ ...every, feeMin: null, feeMax: null });
  });

  it("keeps the sort when a filter is removed", () => {
    const back = readBack(catalogueHref("en", withoutFilter(every, "income"), "rate"));
    expect(back.sort).toBe("rate");
    expect(back.filters).toEqual({ ...every, income: null });
  });
});
