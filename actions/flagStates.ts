"use server";

import { getCurrentUser } from "@/lib/auth";
import prisma from "@/lib/db";
import { RuleGroup } from "@/lib/evaluation/rules";
import { Prisma } from "@/generated/prisma/client";
import { broadcastFlagChange } from "@/lib/sse";
import { uploadAuditLogSnapshot } from "@/lib/s3";
import { cleanReason } from "@/lib/auditReason";
import { indexAuditEntry } from "@/lib/rag/indexAuditEntry";
import { after } from "next/server";

async function assertMembership(userId: string, projectId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_projectId: { userId, projectId } },
  });

  if (!membership) {
    throw new Error("FORBIDDEN");
  }

  return membership;
}

function hasChanges(
  before: { enabled: boolean; rolloutPercent: number; rules: unknown },
  updates: { enabled?: boolean; rolloutPercent?: number; rules?: RuleGroup | null }
) {
  if (updates.enabled !== undefined && updates.enabled !== before.enabled) return true;
  if (updates.rolloutPercent !== undefined && updates.rolloutPercent !== before.rolloutPercent) return true;
  if (updates.rules !== undefined && rulesKey(updates.rules) !== rulesKey(before.rules)) return true;
  return false;
}

// Compares rules by content: "no rules" ([] or null) are equal, and JSON key order is ignored
// (Postgres jsonb may store keys in a different order than they were sent).
function rulesKey(rules: unknown): string {
  if (rules == null || (Array.isArray(rules) && rules.length === 0)) return "none";
  return stableStringify(rules);
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function getOrCreateFlagState(flagId: string, environmentId: string) {
  const user = await getCurrentUser();

  const flag = await prisma.flag.findUnique({ where: { id: flagId } });
  if (!flag) {
    throw new Error("NOT_FOUND");
  }

  await assertMembership(user.id, flag.projectId);

  const existing = await prisma.flagState.findUnique({
    where: { flagId_environmentId: { flagId, environmentId } },
  });

  if (existing) {
    return existing;
  }

  const flagState = await prisma.flagState.create({
    data: { flagId, environmentId },
  });

  return flagState;
}

export async function updateFlagState(
  flagId: string,
  environmentId: string,
  updates: {
    enabled?: boolean;
    rolloutPercent?: number;
    rules?: RuleGroup | null;
  },
  reason?: string
) {
  const user = await getCurrentUser();

  const flag = await prisma.flag.findUnique({ where: { id: flagId } });
  if (!flag) {
    throw new Error("NOT_FOUND");
  }

  await assertMembership(user.id, flag.projectId);

  const before = await prisma.flagState.findUnique({
    where: { flagId_environmentId: { flagId, environmentId } },
  });

  // Nothing actually changed → no update, no audit entry (keeps the log free of noise).
  if (before && !hasChanges(before, updates)) {
    return before;
  }

  const flagState = await prisma.flagState.update({
    where: { flagId_environmentId: { flagId, environmentId } },
    data: {
      ...updates,
      rules: updates.rules === null ? Prisma.JsonNull : (updates.rules as Prisma.InputJsonValue | undefined),
    },
  });

  const auditEntry = await prisma.auditLog.create({
    data: {
      action: "FLAG_STATE_UPDATED",
      targetType: flag.key,
      targetId: flagState.id,
      before: before ? JSON.parse(JSON.stringify(before)) : Prisma.JsonNull,
      after: JSON.parse(JSON.stringify(flagState)),
      reason: cleanReason(reason),
      projectId: flag.projectId,
      userId: user.id,
    },
  });

  await uploadAuditLogSnapshot(auditEntry);

  // RAG indexing (embed on write). Runs after the response is sent, so saving a flag stays fast.
  // If the AI model is down, the entry is still saved without a vector; the backfill script fixes it later.
  after(async () => {
    try {
      await indexAuditEntry(auditEntry.id);
    } catch (err) {
      console.error(`Failed to index audit entry ${auditEntry.id} for RAG:`, err);
    }
  });

  broadcastFlagChange(environmentId, flag.key);

  return flagState;
}