import { generateText } from "ai";
import { chatModel } from "@/lib/ai/models";
import { searchAuditLog, RetrievedEntry } from "./searchAuditLog";

export const I_DONT_KNOW = "I don't know based on the audit log.";
const TOP_K = 5;

// Questions about the present state or counts are structured-data questions (SQL's job, not RAG's).
const STATE_OR_COUNT_QUESTION = /\b(currently|right now|now|at the moment|still|how many|how often|count|number of)\b/i;
const STATE_OR_COUNT_NOTE =
  "Note: this is based only on the most relevant log entries. Check the flag page for its current state.";

// Search ranks by meaning, not by date, so it can miss the newest entries.
const TIME_QUESTION =
  /\b(recent|recently|lately|latest|newest|today|yesterday|(last|past|this) (few|day|week|month|year)s?)\b/i;
const TIME_NOTE =
  "Note: search finds the most relevant entries, not the newest. See Recent Activity for the latest changes.";

// Short and strict: small local models invent things when the rules are vague.
const SYSTEM_PROMPT = `You answer questions about a software team's feature flag audit log.

Rules:
- Use ONLY the audit log entries provided. Never use outside knowledge or guess.
- The entries are numbered like [1], [2]. After each fact, cite the entry it comes from, e.g. [2].
- An entry's "Reason" is WHY the person made the change, never a result of it.
  Example entry: "turned it off. Reason: errors spiking".
  Right: "It was turned off because errors were spiking [1]." Wrong: "Errors spiked because it was turned off."
- If an entry matches the change asked about but says "No reason given", still answer: say what changed and that no reason was recorded.
  Example: "dark-mode was turned off in production on 2026-01-05 by Sam, but no reason was recorded [1]."
- You only see the few most relevant entries, not the full history. If asked what a flag's state is NOW or HOW MANY times something happened, do not answer yes/no or give a number: describe the relevant entries instead.
- Only if NO entry is about what was asked, reply exactly: ${I_DONT_KNOW}
- Answer in 1-3 short sentences.`;

export type CitedEntry = RetrievedEntry & { label: number }; // label = the [n] used in the answer

export type AuditAnswer = {
  answer: string;
  sources: CitedEntry[]; // only the entries the answer cites
  retrieved: RetrievedEntry[]; // everything search returned (for debugging)
};

// RAG generation. SECURITY: the caller must check the user is a member of projectId first.
export async function answerAuditQuestion(projectId: string, question: string): Promise<AuditAnswer> {
  // 1) Retrieve: top-k entries of THIS project, by meaning.
  //    Keep the best match first: sorting by date was tried and made the eval worse (small models miss it).
  const retrieved = await searchAuditLog(projectId, question, TOP_K);
  if (retrieved.length === 0) {
    return { answer: withNotes(I_DONT_KNOW, question), sources: [], retrieved };
  }

  // 2) Augment: put the entries' TEXT (not vectors) in the prompt, numbered so the model can cite them.
  const context = retrieved.map((entry, i) => `[${i + 1}] ${entry.chunkText}`).join("\n");

  // 3) Generate: temperature 0 = most predictable, least creative.
  const { text } = await generateText({
    model: chatModel,
    instructions: SYSTEM_PROMPT,
    prompt: `Audit log entries:\n${context}\n\nQuestion: ${question}`,
    temperature: 0,
    maxOutputTokens: 300,
  });

  const answer = text.trim().replace(/[\u2018\u2019]/g, "'"); // curly ’ → ' so the refusal check matches
  if (answer.includes(I_DONT_KNOW)) {
    return { answer: withNotes(I_DONT_KNOW, question), sources: [], retrieved };
  }

  // Map the [n] labels in the answer back to the real entries (ignoring any number we didn't give it).
  const cited = new Set(
    [...answer.matchAll(/\[(\d+)\]/g)]
      .map((m) => Number(m[1]))
      .filter((n) => n >= 1 && n <= retrieved.length)
  );
  // No valid source = nothing backs the answer up, so don't show it.
  if (cited.size === 0) {
    console.warn("RAG answer had no valid citation, refusing instead:", answer);
    return { answer: withNotes(I_DONT_KNOW, question), sources: [], retrieved };
  }

  const sources = [...cited]
    .sort((a, b) => a - b)
    .map((n) => ({ ...retrieved[n - 1], label: n }));

  return { answer: withNotes(answer, question), sources, retrieved };
}

// RAG only sees the top-k entries, so it can't reliably say what's true NOW, count things, or find the newest.
// Added in code (not by the model) so it appears exactly when needed.
function withNotes(answer: string, question: string): string {
  const notes: string[] = [];
  if (STATE_OR_COUNT_QUESTION.test(question)) notes.push(STATE_OR_COUNT_NOTE);
  if (TIME_QUESTION.test(question)) notes.push(TIME_NOTE);
  return [answer, ...notes].join("\n\n");
}
