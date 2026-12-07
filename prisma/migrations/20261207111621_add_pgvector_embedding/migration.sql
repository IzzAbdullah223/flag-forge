-- Enable pgvector (added by hand: Prisma doesn't manage extensions).
CREATE EXTENSION IF NOT EXISTS vector;

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "embedding" vector(1024);

-- CreateIndex
CREATE INDEX "AuditLog_projectId_idx" ON "AuditLog"("projectId");
