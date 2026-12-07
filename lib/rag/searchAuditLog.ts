import prisma from "@/lib/db";
import { embedQuery } from "@/lib/ai/embeddings";
import { toVectorLiteral } from "./indexAuditEntry";

export type RetrievedEntry = {
  id: string;
  chunkText: string;
  createdAt: Date;
  distance: number; // cosine distance: 0 = same meaning, bigger = less related
};

// RAG retrieval: the k audit entries of ONE project closest in meaning to the question.
//
// SECURITY: the caller must check the user is a member of projectId BEFORE calling this.
// The WHERE "projectId" filter is what keeps one project's history out of another's answers:
// it's part of the same SQL query as the vector search, so other projects' rows are never even looked at.
export async function searchAuditLog(
  projectId: string,
  question: string,
  k = 5
): Promise<RetrievedEntry[]> {
  const queryVector = toVectorLiteral(await embedQuery(question));

  // <=> is pgvector's cosine distance. Exact search (no approximate index): the
  // projectId B-tree index narrows the rows to one project, then every row there is compared.
  return prisma.$queryRaw<RetrievedEntry[]>`
    SELECT "id", "chunkText", "createdAt",
           "embedding" <=> ${queryVector}::vector AS "distance"
    FROM "AuditLog"
    WHERE "projectId" = ${projectId}
      AND "embedding" IS NOT NULL
    ORDER BY "distance"
    LIMIT ${k}
  `;
}
