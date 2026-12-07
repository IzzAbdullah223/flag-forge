// Test the whole RAG pipeline without the UI: shows what was RETRIEVED and what was ANSWERED,
// so you can tell "wrong entries found" (fix retrieval) from "right entries, bad answer" (fix prompt).
// Run: npx tsx --env-file=.env scripts/ask-test.ts <project-slug> "<question>"
import prisma from "../lib/db";
import { answerAuditQuestion } from "../lib/rag/answerAuditQuestion";

async function main() {
  const [slug, question] = process.argv.slice(2);
  if (!slug || !question) {
    console.log('Usage: npx tsx --env-file=.env scripts/ask-test.ts <project-slug> "<question>"');
    return;
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) throw new Error(`No project with slug "${slug}"`);

  const { answer, sources, retrieved } = await answerAuditQuestion(project.id, question);

  console.log(`Project: ${project.name}\nQuestion: ${question}\n`);
  console.log("RETRIEVED (what the model was given):");
  retrieved.forEach((r, i) => console.log(`  [${i + 1}] ${r.distance.toFixed(3)}  ${r.chunkText}`));
  console.log(`\nANSWER:\n  ${answer}\n`);
  console.log(`CITED: ${sources.length ? sources.map((s) => `[${s.label}]`).join(" ") : "(none)"}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
