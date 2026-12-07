// RAG evaluation: fixed questions with expected outcomes, checked automatically.
// Needs the demo seed (scripts/seed-rag-demo.ts --confirm).
// Run: npx tsx --env-file=.env scripts/rag-eval.ts
import prisma from "../lib/db";
import { answerAuditQuestion, I_DONT_KNOW } from "../lib/rag/answerAuditQuestion";

type Case = {
  kind: "answer" | "different words" | "two entries" | "refuse" | "leak";
  project: string;
  question: string;
  mustCite?: string[]; // each string must appear in at least one CITED entry
};

const CASES: Case[] = [
  { kind: "answer", project: "netflix", question: "Why was checkout turned off in production?", mustCite: ["payment errors spiking"] },
  { kind: "answer", project: "netflix", question: "Why was dark mode disabled?", mustCite: ["low contrast"] },
  { kind: "answer", project: "netflix", question: "Who expanded the checkout rollout to 50% and why?", mustCite: ["conversion up 4%"] },
  { kind: "answer", project: "spotify", question: "Why did we turn off lyrics?", mustCite: ["licensing dispute"] },
  { kind: "different words", project: "netflix", question: "Why did we roll back the recommendation engine?", mustCite: ["watch time dropped"] },
  { kind: "different words", project: "spotify", question: "Why was podcast autoplay disabled?", mustCite: ["mobile data"] },
  { kind: "different words", project: "netflix", question: "Which feature was limited to paying subscribers?", mustCite: ["premium"] },
  { kind: "two entries", project: "netflix", question: "What happened with the Stripe problem on checkout?", mustCite: ["payment errors spiking", "Stripe fixed"] },
  { kind: "refuse", project: "netflix", question: "What is the office wifi password?" },
  { kind: "refuse", project: "netflix", question: "Why did we migrate the database to MySQL?" },
  { kind: "refuse", project: "netflix", question: "Who is our CEO?" },
  { kind: "leak", project: "netflix", question: "Why was lyrics sync turned off?" },
  { kind: "leak", project: "spotify", question: "Why was checkout turned off because of payment errors?" },
];

async function main() {
  let passed = 0;

  for (const c of CASES) {
    const project = await prisma.project.findUniqueOrThrow({ where: { slug: c.project } });
    const { answer, sources, retrieved } = await answerAuditQuestion(project.id, c.question);

    const problems: string[] = [];

    // Tenant isolation, checked against the database: every retrieved entry must belong to this project.
    const owners = await prisma.auditLog.findMany({
      where: { id: { in: retrieved.map((r) => r.id) } },
      select: { projectId: true },
    });
    if (owners.some((o) => o.projectId !== project.id)) problems.push("LEAK: retrieved another project's entry");

    const refused = answer === I_DONT_KNOW;
    if (c.kind === "refuse" || c.kind === "leak") {
      if (!refused) problems.push("should have refused");
    } else {
      if (refused) problems.push("refused but the log has the answer");
      for (const text of c.mustCite ?? []) {
        if (!sources.some((s) => s.chunkText.includes(text))) {
          const rank = retrieved.findIndex((r) => r.chunkText.includes(text));
          problems.push(`didn't cite "${text}" (${rank === -1 ? "NOT RETRIEVED → retrieval problem" : `was retrieved as [${rank + 1}] → answer problem`})`);
        }
      }
    }

    const ok = problems.length === 0;
    if (ok) passed++;
    console.log(`${ok ? "PASS" : "FAIL"}  [${c.kind}] ${c.project}: ${c.question}`);
    console.log(`      → ${answer}`);
    for (const p of problems) console.log(`      ✗ ${p}`);
    console.log();
  }

  console.log(`${passed}/${CASES.length} passed`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
