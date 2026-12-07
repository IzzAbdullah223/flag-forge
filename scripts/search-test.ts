// Test retrieval ONLY (no chat model): which entries does a question pull, and how close are they?
// Run: npx tsx --env-file=.env scripts/search-test.ts <project-slug> "<question>" [k]
import prisma from "../lib/db";
import { searchAuditLog } from "../lib/rag/searchAuditLog";

async function main() {
  const [slug, question, k = "5"] = process.argv.slice(2);
  if (!slug || !question) {
    console.log('Usage: npx tsx --env-file=.env scripts/search-test.ts <project-slug> "<question>" [k]');
    return;
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) throw new Error(`No project with slug "${slug}"`);

  const results = await searchAuditLog(project.id, question, Number(k));

  console.log(`Project: ${project.name}   Question: "${question}"   k=${k}\n`);
  console.log("distance  entry");
  for (const r of results) {
    console.log(`${r.distance.toFixed(3)}     ${r.chunkText}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
