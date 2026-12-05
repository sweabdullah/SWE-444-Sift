/**
 * SFT-68: the dashboard counts, and the lists behind them agree with them. Runs in a REPEATABLE
 * READ transaction that is rolled back, so other test files writing at the same time cannot
 * change the counts it compares. Skipped without DATABASE_URL.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";
import { countCrawlRuns, listCrawlRuns } from "../src/crawl-runs.js";
import { DASHBOARD_CYCLE_DAYS, loadAdminDashboard } from "../src/dashboard.js";
import { listPendingRequests } from "../src/pending-requests.js";

const skip = process.env.DATABASE_URL ? false : "DATABASE_URL not set (needs a migrated database)";
class Rollback extends Error {}

test("admin dashboard", { skip }, async () => {
  const db = new PrismaClient();
  // A date no other test uses (crawl-runs.test uses 2099), so only this test's runs fall in the
  // cycle. The run assertions below also look only at this test's own runs.
  const now = new Date("2187-03-01T12:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  try {
    await db
      .$transaction(
        async (tx) => {
          const before = await loadAdminDashboard(now, tx);
          const failedBefore = await countCrawlRuns(tx, { failedOnly: true });
          const tag = randomUUID().slice(0, 8);
          const host = `https://dash-${tag}.example`;
          const bank = await tx.bank.create({
            data: { slug: `dash-${tag}`, nameAr: "بنك", nameEn: `Dash ${tag}`, homepageUrl: host },
          });
          const source = (slug: string) =>
            tx.source.create({
              data: { bankId: bank.id, url: `${host}/${slug}`, sourceType: "html", fetchedAt: now },
            });
          const card = async (slug: string, status: "draft" | "published" | "archived") =>
            tx.card.create({
              data: {
                bankId: bank.id,
                sourceId: (await source(slug)).id,
                canonicalUrl: `${host}/${slug}`,
                normalisedName: `${slug} ${tag}`,
                rewardType: "cashback",
                status,
              },
            });
          const published = await card("a", "published");
          await card("b", "published");
          await card("c", "draft");
          await card("d", "archived");

          const run = (status: "succeeded" | "failed" | "aborted_guard", ageDays: number) =>
            tx.crawlRun.create({
              data: {
                bankId: bank.id,
                trigger: "scheduled",
                status,
                startedAt: new Date(now.getTime() - ageDays * day),
                finishedAt: new Date(now.getTime() - ageDays * day + 60_000),
              },
            });
          const failedRecent = await run("failed", 1);
          const suspectRecent = await run("aborted_guard", 2);
          await run("failed", DASHBOARD_CYCLE_DAYS + 1); // before this cycle: history only
          await run("succeeded", 0);

          const request = async (
            kind: "new_card" | "field_change" | "withdrawal",
            status: "pending" | "failed_validation" | "approved" | "rejected",
          ) =>
            tx.pendingRequest.create({
              data: {
                kind,
                status,
                bankId: bank.id,
                cardId: kind === "new_card" ? null : published.id,
                sourceId: (await source(`r-${randomUUID().slice(0, 6)}`)).id,
                payload: {},
              },
            });
          await request("new_card", "pending");
          await request("new_card", "failed_validation");
          await request("new_card", "rejected");
          await request("field_change", "pending");
          await request("withdrawal", "pending");
          await request("field_change", "approved");

          const after = await loadAdminDashboard(now, tx);
          assert.equal(
            after.publishedCards - before.publishedCards,
            2,
            "drafts and archived not counted",
          );
          assert.equal(
            after.newCardRequests - before.newCardRequests,
            2,
            "failed extractions count",
          );
          assert.equal(after.flaggedChanges - before.flaggedChanges, 2, "changes and withdrawals");
          assert.equal(
            after.failedRuns - before.failedRuns,
            2,
            "failed and suspect, this cycle only",
          );
          const mineRecent = after.recentFailedRuns.filter((r) =>
            [failedRecent.id, suspectRecent.id].includes(r.id),
          );
          assert.deepEqual(
            mineRecent.map((r) => r.id),
            [failedRecent.id, suspectRecent.id],
            "newest first",
          );
          assert.equal(mineRecent[1]?.status, "aborted_guard");

          // The lists behind the counts hold exactly the counted rows.
          const mine = <T extends { bank: { id: string } }>(rows: T[]) =>
            rows.filter((r) => r.bank.id === bank.id);
          const newList = mine(await listPendingRequests({ group: "new" }, tx));
          assert.deepEqual(
            newList.map((r) => r.kind),
            ["new_card", "new_card"],
          );
          const changeList = mine(await listPendingRequests({ group: "changes" }, tx));
          assert.deepEqual(changeList.map((r) => r.kind).sort(), ["field_change", "withdrawal"]);
          assert.equal(mine(await listPendingRequests({}, tx)).length, 4);

          // The failed-run list has every failed run, older cycles included.
          assert.equal((await countCrawlRuns(tx, { failedOnly: true })) - failedBefore, 3);
          const failedList = await listCrawlRuns({ offset: 0, limit: 500 }, tx, {
            failedOnly: true,
          });
          assert.ok(failedList.every((r) => r.status === "failed" || r.status === "aborted_guard"));
          assert.equal(failedList.filter((r) => r.bankId === bank.id).length, 3);
          throw new Rollback();
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 },
      )
      .catch((error: unknown) => {
        if (!(error instanceof Rollback)) throw error;
      });
  } finally {
    await db.$disconnect();
  }
});
