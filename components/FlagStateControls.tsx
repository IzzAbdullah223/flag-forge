"use client";

import { Zap, PowerOff } from "lucide-react";

// On/off toggle + rollout slider. State lives in FlagStateEditor (one Save per environment).
type FlagStateControlsProps = {
  enabled: boolean;
  rollout: number;
  onEnabledChange: (enabled: boolean) => void;
  onRolloutChange: (rollout: number) => void;
};

export default function FlagStateControls({
  enabled,
  rollout,
  onEnabledChange,
  onRolloutChange,
}: FlagStateControlsProps) {
  return (
    <div className="flex flex-col gap-5">
      <button
        type="button"
        onClick={() => onEnabledChange(!enabled)}
        className="flex items-center gap-2 self-start px-4 py-2 rounded-full text-sm font-medium transition-all"
        style={{
          background: enabled ? "rgba(62, 207, 142, 0.12)" : "rgba(240, 100, 100, 0.1)",
          color: enabled ? "var(--signal-green)" : "#F06464",
          boxShadow: enabled
            ? "0 0 12px rgba(62, 207, 142, 0.45), 0 0 2px rgba(62, 207, 142, 0.6)"
            : "0 0 12px rgba(240, 100, 100, 0.3), 0 0 2px rgba(240, 100, 100, 0.5)",
        }}
      >
        {enabled ? <Zap size={14} fill="currentColor" /> : <PowerOff size={14} />}
        {enabled ? "Enabled" : "Disabled"}
      </button>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-[var(--text-muted)]">Rollout</span>
          <span className="font-mono-key text-sm">{rollout}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={rollout}
          onChange={(e) => onRolloutChange(Number(e.target.value))}
          className="w-full accent-[var(--signal-amber)]"
        />
      </div>
    </div>
  );
}
