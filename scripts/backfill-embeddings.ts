// RAG backfill: embed every audit entry that has no vector yet
// (entries from before this feature, or ones whose embedding failed at write time).
// Safe to run any time; already-embedded entries are skipped.
// Run: npx tsx --env-file=.env scripts/backfill-embeddings.ts
//
// --all re-embeds EVERY entry. Needed after switching embedding model or provider:
// vectors from different models (or even the same model on different hardware) must not be mixed,
// because distances are only meaningful between vectors made the same way.
import prisma from "../lib/db";
import { indexAuditEntry } from "../lib/rag/indexAuditEntry";

async function main() {
  const all = process.argv.includes("--all");
  const missing = all
    ? await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AuditLog" ORDER BY "createdAt"`
    : await prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AuditLog" WHERE "embedding" IS NULL ORDER BY "createdAt"
      `;
  console.log(`${missing.length} audit entries to embed${all ? " (--all: re-embedding everything)" : " (missing an embedding)"}.\n`);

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
