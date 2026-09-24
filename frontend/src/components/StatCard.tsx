import type { ReactNode } from "react";
import clsx from "clsx";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  accent?: "default" | "accent" | "warning" | "danger";
  icon?: ReactNode;
}

const accentStyles: Record<NonNullable<StatCardProps["accent"]>, string> = {
  default: "border-hairline",
  accent: "border-accent/40 ring-1 ring-accent/10",
  warning: "border-warning/40 ring-1 ring-warning/10",
  danger: "border-danger/40 ring-1 ring-danger/10",
};

export function StatCard({ label, value, hint, accent = "default", icon }: StatCardProps) {
  return (
    <div
      className={clsx(
        "flex flex-col gap-2 rounded-lg border-2 bg-surface p-5 shadow-[2px_2px_0_0_rgba(28,27,25,0.06)]",
        accentStyles[accent],
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted">{label}</span>
        {icon}
      </div>
      <span className="font-display text-3xl font-semibold text-ink">{value}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}
