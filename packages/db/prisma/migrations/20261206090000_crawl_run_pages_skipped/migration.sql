-- SFT-75 (S-49): card pages the content-hash pre-check did not re-extract, per run.
ALTER TABLE "crawl_run" ADD COLUMN "pages_skipped" INTEGER NOT NULL DEFAULT 0;
