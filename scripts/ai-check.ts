// Quick check that both AI models work. Run: npx tsx scripts/ai-check.ts
import { cosineSimilarity, generateText } from "ai";
import { chatModel } from "../lib/ai/models";
import { embedDocument, embedQuery } from "../lib/ai/embeddings";

const entries = [
  "Ahmed turned off checkout-v2 in production. Reason: payment errors spiking.",
  "Sara increased new-recommendation-engine rollout to 50% in staging. Reason: positive feedback from beta users.",
  "Ahmed enabled dark-mode in production. Reason: design review approved.",
];
const question = "Why did we disable checkout? Was it a bug?";

async function main() {
  console.log("1) Embedding model\n");
  const vectors = await Promise.all(entries.map(embedDocument));
  const q = await embedQuery(question);
  console.log(`Each vector has ${q.length} numbers. First 5 of the question's: [${q.slice(0, 5).map((n) => n.toFixed(3)).join(", ")}, ...]\n`);

  console.log(`Question: "${question}"\nRanked by similarity (higher = closer in meaning):`);
  entries
    .map((text, i) => ({ text, score: cosineSimilarity(q, vectors[i]) }))
    .sort((a, b) => b.score - a.score)
    .forEach((r) => console.log(`  ${r.score.toFixed(3)}  ${r.text}`));

  console.log("\n2) Chat model\n");
  const { text } = await generateText({
    model: chatModel,
    temperature: 0,
    prompt: "In one sentence: what is a feature flag?",
  });
  console.log(text);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
