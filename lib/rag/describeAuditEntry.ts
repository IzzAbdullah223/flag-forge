import type { Condition, RuleGroup } from "@/lib/evaluation/rules";

// RAG "chunking": one audit entry → one readable sentence.
// This sentence is embedded (for search) AND shown to the chat model (to answer),
// so it must contain everything a question could be about: who, which flag, where,
// what changed, why, and when.

type FlagStateSnapshot = {
  enabled?: boolean;
  rolloutPercent?: number;
  rules?: unknown;
};

export type AuditEntryForChunk = {
  createdAt: Date;
  flagKey: string; // stored in AuditLog.targetType
  environmentName: string | null;
  userName: string;
  before: unknown;
  after: unknown;
  reason: string | null;
};

export function describeAuditEntry(entry: AuditEntryForChunk): string {
  const before = (entry.before ?? {}) as FlagStateSnapshot;
  const after = (entry.after ?? {}) as FlagStateSnapshot;
  const date = entry.createdAt.toISOString().slice(0, 10);
  const where = entry.environmentName ? `in ${entry.environmentName}` : "in an unknown environment";

  const changes: string[] = [];
  if (after.enabled !== undefined && after.enabled !== before.enabled) {
    changes.push(after.enabled ? "turned it on" : "turned it off");
  }
  if (after.rolloutPercent !== undefined && after.rolloutPercent !== before.rolloutPercent) {
    changes.push(`rollout ${before.rolloutPercent ?? 0}% → ${after.rolloutPercent}%`);
  }
  const rulesBefore = describeRules(before.rules);
  const rulesAfter = describeRules(after.rules);
  if (rulesAfter !== rulesBefore) {
    changes.push(rulesAfter ? `targeting rules set to: ${rulesAfter}` : "removed all targeting rules");
  }

  const what = changes.length ? changes.join("; ") : "updated its settings";
  const why = entry.reason ? `Reason: ${entry.reason}` : "No reason given.";

  return `On ${date}, ${entry.userName} changed flag "${entry.flagKey}" ${where}: ${what}. ${why}`;
}

// { operator: "AND", conditions: [...] } → `country equals "US" AND plan in [pro, team]`. No rules → "".
function describeRules(rules: unknown): string {
  if (!rules || Array.isArray(rules)) return "";
  const group = rules as RuleGroup;
  if (!Array.isArray(group.conditions) || group.conditions.length === 0) return "";

  return group.conditions
    .map((node) =>
      "conditions" in node ? `(${describeRules(node)})` : describeCondition(node as Condition)
    )
    .join(` ${group.operator} `);
}

const OP_WORDS: Record<Condition["op"], string> = {
  equals: "equals",
  notEquals: "does not equal",
  in: "in",
  notIn: "not in",
};

function describeCondition(c: Condition): string {
  const value = Array.isArray(c.value) ? `[${c.value.join(", ")}]` : `"${c.value}"`;
  return `${c.attribute} ${OP_WORDS[c.op] ?? c.op} ${value}`;
}
