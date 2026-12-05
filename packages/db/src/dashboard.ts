/**
 * The administrator dashboard (SFT-68 S-34): what needs attention, counted in one place. Every
 * count has a list behind it, filtered the same way (see the `where` objects exported here, which
 * the lists use too, so a count and its list can never disagree).
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./client.js";

type Db = PrismaClient | Prisma.TransactionClient;

/** One crawl cycle: the default `bank.crawl_cadence_days`. Failed runs older than this are history. */
export const DASHBOARD_CYCLE_DAYS = 7;

/** Requests still waiting for an administrator, failed extractions included. */
const OPEN = {
  in: ["pending", "failed_validation"],
} satisfies Prisma.EnumPendingRequestStatusFilter;

/** The request groups an administrator filters the queue by. */
export type RequestGroup = "new" | "changes";

/** New cards; and changes to published cards, withdrawals included ("flagged changes"). */
export function requestGroupWhere(group: RequestGroup): Prisma.PendingRequestWhereInput {
  return group === "new" ? { kind: "new_card" } : { kind: { in: ["field_change", "withdrawal"] } };
}

/** A run that did not finish its job: failed, or stopped by the collapse guard. */
export const FAILED_RUN_WHERE = {
  status: { in: ["failed", "aborted_guard"] },
} satisfies Prisma.CrawlRunWhereInput;

export interface AdminDashboard {
  publishedCards: number;
  /** New cards waiting for review, failed extractions included. */
  newCardRequests: number;
  /** Changes and withdrawals of published cards waiting for review. */
  flaggedChanges: number;
  /** Failed or suspect runs started in the last cycle. */
  failedRuns: number;
  /** The newest of those, for the alert at the top of the dashboard. */
  recentFailedRuns: {
    id: string;
    status: "failed" | "aborted_guard";
    startedAt: Date;
    errorCount: number;
    bank: { nameAr: string; nameEn: string };
  }[];
  since: Date;
}

export async function loadAdminDashboard(
  now: Date = new Date(),
  db: Db = prisma,
): Promise<AdminDashboard> {
  const since = new Date(now.getTime() - DASHBOARD_CYCLE_DAYS * 24 * 60 * 60 * 1000);
  const failedSince = { ...FAILED_RUN_WHERE, startedAt: { gte: since } };
  const [publishedCards, newCardRequests, flaggedChanges, failedRuns, recentFailedRuns] =
    await Promise.all([
      db.card.count({ where: { status: "published" } }),
      db.pendingRequest.count({ where: { status: OPEN, ...requestGroupWhere("new") } }),
      db.pendingRequest.count({ where: { status: OPEN, ...requestGroupWhere("changes") } }),
      db.crawlRun.count({ where: failedSince }),
      db.crawlRun.findMany({
        where: failedSince,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: 5,
        select: {
          id: true,
          status: true,
          startedAt: true,
          errorCount: true,
          bank: { select: { nameAr: true, nameEn: true } },
        },
      }),
    ]);
  return {
    publishedCards,
    newCardRequests,
    flaggedChanges,
    failedRuns,
    recentFailedRuns: recentFailedRuns.map((run) => ({
      ...run,
      status: run.status === "aborted_guard" ? "aborted_guard" : "failed",
    })),
    since,
  };
}
