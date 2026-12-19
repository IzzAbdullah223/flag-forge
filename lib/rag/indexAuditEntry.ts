import prisma from "@/lib/db";
import { embedDocument } from "@/lib/ai/embeddings";
import { EMBEDDING_MODEL_ID } from "@/lib/ai/models";
import { describeAuditEntry } from "./describeAuditEntry";

// RAG indexing for ONE audit entry: build the chunk text, embed it, store both on the row.
// Throws on failure; callers decide whether that matters (the flag update must never break).
export async function indexAuditEntry(auditLogId: string): Promise<string> {
  const entry = await prisma.auditLog.findUnique({
    where: { id: auditLogId },
    include: { user: true },
  });
  if (!entry) throw new Error(`AuditLog ${auditLogId} not found`);

  // The environment isn't a column on AuditLog; it's inside the flag state snapshot.
  const snapshot = (entry.after ?? entry.before ?? {}) as { environmentId?: string };
  const environment = snapshot.environmentId
    ? await prisma.environment.findUnique({ where: { id: snapshot.environmentId } })
    : null;

  const chunkText = describeAuditEntry({
    createdAt: entry.createdAt,
    flagKey: entry.targetType,
    environmentName: environment?.name ?? null,
    userName: entry.user.name || entry.user.email,
    before: entry.before,
    after: entry.after,
    reason: entry.reason,
  });

  const embedding = await embedDocument(chunkText);

  // Prisma can't write the vector type, so raw SQL. The ${} values are sent as
  // parameters (not pasted into the SQL), so this is safe from SQL injection.
  // pgvector accepts the text form '[0.1,0.2,...]' cast to ::vector.
  await prisma.$executeRaw`
    UPDATE "AuditLog"
    SET "chunkText" = ${chunkText},
        "embedding" = ${toVectorLiteral(embedding)}::vector,
        "embeddingModel" = ${EMBEDDING_MODEL_ID}
    WHERE "id" = ${auditLogId}
  `;

  return chunkText;
}

export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}
