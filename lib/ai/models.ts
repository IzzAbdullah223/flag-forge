import { createOpenAICompatible } from "@ai-sdk/openai-compatible";


const provider = createOpenAICompatible({
  name: process.env.AI_PROVIDER_NAME ?? "ollama",
  baseURL: process.env.AI_BASE_URL ?? "http://localhost:11434/v1",
  apiKey: process.env.AI_API_KEY, // Ollama ignores it
});


export const chatModel = provider.chatModel(process.env.AI_CHAT_MODEL ?? "qwen3-4b");


export const embeddingModel = provider.embeddingModel(
  process.env.AI_EMBEDDING_MODEL ?? "qwen3-embedding:0.6b"
);
export const EMBEDDING_DIMENSIONS = 1024;
