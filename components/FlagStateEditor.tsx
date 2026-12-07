"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { updateFlagState } from "@/actions/flagStates";
import { GroupOperator, RuleGroup } from "@/lib/evaluation/rules";
import { MAX_REASON_LENGTH } from "@/lib/auditReason";
import FlagStateControls from "@/components/FlagStateControls";
import RulesEditor, { ConditionRow, rowsToRules, rulesToRows } from "@/components/RulesEditor";

// Everything for one flag in one environment, saved with ONE button and ONE reason.
// One save = one audit entry = one RAG chunk describing the whole change.
type FlagStateEditorProps = {
  flagId: string;
  environmentId: string;
  initialEnabled: boolean;
  initialRolloutPercent: number;
  initialRules: RuleGroup | null;
};

export default function FlagStateEditor({
  flagId,
  environmentId,
  initialEnabled,
  initialRolloutPercent,
  initialRules,
}: FlagStateEditorProps) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [rollout, setRollout] = useState(initialRolloutPercent);
  const [groupOperator, setGroupOperator] = useState<GroupOperator>(initialRules?.operator ?? "AND");
  const [conditions, setConditions] = useState<ConditionRow[]>(rulesToRows(initialRules));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      await updateFlagState(
        flagId,
        environmentId,
        { enabled, rolloutPercent: rollout, rules: rowsToRules(groupOperator, conditions) },
        reason
      );
      setReason("");
      setMessage({ text: "Saved" });
      router.refresh();
    } catch {
      setMessage({ text: "Failed to save", error: true });
    } finally {
      setSaving(false);
      setTimeout(() => setMessage(null), 2500);
    }
  }

  return (
    <>
      <div className="px-6 py-6 border-b border-[var(--border)]">
        <FlagStateControls
          enabled={enabled}
          rollout={rollout}
          onEnabledChange={setEnabled}
          onRolloutChange={setRollout}
        />
      </div>

      <div className="px-6 py-6 border-b border-[var(--border)]">
        <RulesEditor
          groupOperator={groupOperator}
          conditions={conditions}
          onGroupOperatorChange={setGroupOperator}
          onConditionsChange={setConditions}
        />
      </div>

      <div className="px-6 py-5 flex items-center gap-3">
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={MAX_REASON_LENGTH}
          placeholder="Reason for this change (optional), e.g. payment errors spiking, turning off"
          className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-md px-3 py-2 text-sm placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--signal-green)]"
        />
        {message && (
          <span
            className={`flex items-center gap-1 text-sm whitespace-nowrap ${
              message.error ? "text-[#F06464]" : "text-[var(--signal-green)]"
            }`}
          >
            {!message.error && <Check size={14} />}
            {message.text}
          </span>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="text-sm px-5 py-2 rounded-md bg-[var(--signal-green)] text-black font-medium hover:opacity-90 transition-opacity whitespace-nowrap disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </>
  );
}
