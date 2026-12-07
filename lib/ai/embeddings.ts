import { embed } from "ai";
import { embeddingModel, EMBEDDING_DIMENSIONS } from "./models";

const QUERY_TASK =
  "Given a question about feature flag changes, retrieve the audit log entries that answer it";


export async function embedDocument(text: string): Promise<number[]> {
  return embedText(text);
}


export async function embedQuery(question: string): Promise<number[]> {
  return embedText(`Instruct: ${QUERY_TASK}\nQuery:${question}`);
}

async function embedText(value: string): Promise<number[]> {
  const { embedding } = await embed({ model: embeddingModel, value });

  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Embedding has ${embedding.length} dimensions, expected ${EMBEDDING_DIMENSIONS}. Check AI_EMBEDDING_MODEL.`
    );
  }
  return embedding;
}
