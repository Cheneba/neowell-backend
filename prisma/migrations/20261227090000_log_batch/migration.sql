-- CreateTable
CREATE TABLE "LogBatch" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "lines" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LogBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LogBatch_createdAt_idx" ON "LogBatch"("createdAt");

