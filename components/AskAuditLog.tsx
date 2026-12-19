"use client";

import { useState } from "react";
import { Sparkles, Send } from "lucide-react";

// "Ask the audit log": RAG question box for one project.
// Calls POST /api/projects/<slug>/ask, which checks membership, searches only this project's
// entries, and answers from them with citations like [1].

type Source = { label: number; id: string; text: string; createdAt: string };
type AskResult = { answer: string; sources: Source[] };

const EXAMPLES = ["Why was a flag turned off in production?", "Why was a rollout reduced?"];

type AskAuditLogProps = {
  projectSlug: string;
  unsearchableCount: number; // entries with no usable vector: search can't find them
};

export default function AskAuditLog({ projectSlug, unsearchableCount }: AskAuditLogProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState("");

  async function ask(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 3 || loading) return;
    setQuestion(trimmed);
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Sparkles size={16} className="text-[var(--text-muted)]" />
        <h2 className="text-sm font-medium uppercase tracking-wide text-[var(--text-muted)]">
          Ask the Audit Log
        </h2>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          placeholder="e.g. Why was checkout turned off?"
          className="flex-1 min-w-0 bg-[var(--panel)] border border-[var(--border)] rounded-md px-3 py-2 text-sm placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--signal-green)]"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 3}
          aria-label="Ask"
          className="px-3 rounded-md bg-[var(--signal-green)] text-black hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          <Send size={15} />
        </button>
      </form>

      {!result && !loading && !error && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => ask(ex)}
              className="text-xs px-2 py-1 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--signal-green)] transition-colors text-left"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {unsearchableCount > 0 && (
        <p className="text-xs text-[var(--signal-amber)] mt-2">
          {unsearchableCount === 1
            ? "1 change isn't searchable yet."
            : `${unsearchableCount} changes aren't searchable yet.`}
        </p>
      )}

      {loading && <p className="text-sm text-[var(--text-muted)] mt-3 animate-pulse">Searching the audit log…</p>}

      {error && <p className="text-sm text-[#F06464] mt-3">{error}</p>}

      {result && (
        <div className="mt-3 border border-[var(--border)] bg-[var(--panel)] rounded-lg p-4 text-sm">
          <p className="leading-relaxed whitespace-pre-line">
            <AnswerText text={result.answer} />
          </p>

          {result.sources.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[var(--border)] space-y-2.5">
              <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">Sources</p>
              {result.sources.map((s) => (
                <div key={s.id} className="flex gap-2 text-xs">
                  <CitationBadge n={s.label} />
                  <p className="text-[var(--text-muted)] leading-relaxed">{s.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Turns "... spiking [1]." into text with a small [1] badge.
function AnswerText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[\d+\])/g).map((part, i) => {
        const m = part.match(/^\[(\d+)\]$/);
        return m ? <CitationBadge key={i} n={Number(m[1])} /> : <span key={i}>{part}</span>;
      })}
    </>
  );
}

function CitationBadge({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center justify-center shrink-0 h-4 min-w-4 px-1 mx-0.5 rounded text-[10px] font-mono-key font-medium bg-[rgba(62,207,142,0.15)] text-[var(--signal-green)] align-text-top">
      {n}
    </span>
  );
}
