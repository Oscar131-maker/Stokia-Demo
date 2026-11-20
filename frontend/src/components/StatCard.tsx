import type { ReactNode } from "react";
import clsx from "clsx";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  hintTone?: "success" | "warning" | "danger" | "muted";
  accent?: "default" | "accent" | "warning" | "danger";
  /** Fondo navy solido con texto blanco (tarjeta destacada). */
  filled?: boolean;
  icon?: ReactNode;
}

const iconTileStyles: Record<NonNullable<StatCardProps["accent"]>, string> = {
  default: "bg-primary-soft text-primary",
  accent: "bg-accent text-primary",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

const hintToneStyles: Record<NonNullable<StatCardProps["hintTone"]>, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  muted: "text-muted",
};

export function StatCard({ label, value, hint, hintTone = "muted", accent = "default", filled = false, icon }: StatCardProps) {
  return (
    <div
      className={clsx(
        "flex items-center gap-4 rounded-2xl border p-5 shadow-sm transition-shadow hover:shadow-md",
        filled ? "border-primary bg-primary" : "border-hairline bg-surface",
      )}
    >
      {icon && (
        <div
          className={clsx(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl",
            filled ? "bg-accent text-primary" : iconTileStyles[accent],
          )}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <p className={clsx("truncate text-xs font-medium", filled ? "text-white/60" : "text-muted")}>{label}</p>
        <p className={clsx("mt-0.5 font-display text-2xl font-bold tracking-tight", filled ? "text-white" : "text-ink")}>
          {value}
        </p>
        {hint && (
          <p className={clsx("mt-0.5 text-xs font-medium", filled ? "text-accent" : hintToneStyles[hintTone])}>
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
