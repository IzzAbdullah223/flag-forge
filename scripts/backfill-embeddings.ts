// RAG backfill: embed every audit entry that search can't see:
// no vector yet (older than this feature, or embedding failed at write time),
// or a vector from a different embedding model (after switching model or provider).
// Safe to run any time; up-to-date entries are skipped.
// Run: npx tsx --env-file=.env scripts/backfill-embeddings.ts
//
// --all re-embeds EVERY entry. Needed after changing the chunk text (describeAuditEntry.ts).
import prisma from "../lib/db";
import { EMBEDDING_MODEL_ID } from "../lib/ai/models";
import { indexAuditEntry } from "../lib/rag/indexAuditEntry";

async function main() {
  const all = process.argv.includes("--all");
  const missing = all
    ? await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AuditLog" ORDER BY "createdAt"`
    : await prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AuditLog"
        WHERE "embedding" IS NULL OR "embeddingModel" IS DISTINCT FROM ${EMBEDDING_MODEL_ID}
        ORDER BY "createdAt"
      `;
  console.log(`${missing.length} audit entries to embed${all ? " (--all: re-embedding everything)" : " (no vector, or from another model)"}. Model: ${EMBEDDING_MODEL_ID}\n`);

  let ok = 0;
  for (const { id } of missing) {
    try {
      const text = await indexAuditEntry(id);
      ok++;
      console.log(`✓ ${text}`);
    } catch (err) {
      console.error(`✗ ${id}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`\nDone: ${ok}/${missing.length} embedded.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
